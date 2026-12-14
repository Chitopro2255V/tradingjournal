"use server";

import { and, asc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { chatMessages, chatThreads, marketAnalyses } from "@/db/schema";
import type { StoredAnalysis } from "@/lib/ai/analysis-schema";
import {
  MAX_MESSAGE_CHARS,
  MAX_THREAD_MESSAGES,
  buildChatContext,
  buildChatSystem,
  trimHistory,
} from "@/lib/ai/chat-prompts";
import { AiError, callText } from "@/lib/ai/claude";
import { checkLimits, parseLimits } from "@/lib/ai/limits";
import { readUsage, releaseUsage, reserveUsage } from "@/lib/ai/usage";
import { requireUserStrict } from "@/lib/auth";
import { redirectWithError } from "@/lib/form";
import { INTERVALS, SYMBOLS } from "@/lib/market/types";

export type ChatResult = { ok: true; reply: string } | { ok: false; error: string };

// Abre la conversación del usuario sobre un análisis; si ya existe, la retoma.
export async function startChat(formData: FormData) {
  const user = await requireUserStrict();

  const id = z.string().uuid().safeParse(formData.get("analysisId"));
  if (!id.success) redirectWithError("/analysis", "Análisis no válido");

  const [analysis] = await db.select().from(marketAnalyses).where(eq(marketAnalyses.id, id.data));
  if (!analysis) redirectWithError("/analysis", "Ese análisis ya no existe");

  const [existing] = await db
    .select({ id: chatThreads.id })
    .from(chatThreads)
    .where(and(eq(chatThreads.userId, user.id), eq(chatThreads.analysisId, analysis.id)))
    .limit(1);
  if (existing) redirect(`/analysis/chat/${existing.id}`);

  const symbol = SYMBOLS[analysis.symbol as keyof typeof SYMBOLS]?.label ?? analysis.symbol;
  const interval = INTERVALS[analysis.interval as keyof typeof INTERVALS]?.label ?? analysis.interval;
  const when = analysis.createdAt.toISOString().slice(0, 16).replace("T", " ");

  const [created] = await db
    .insert(chatThreads)
    .values({
      userId: user.id,
      analysisId: analysis.id,
      title: `${symbol} · ${interval} · ${when} UTC`,
    })
    .returning({ id: chatThreads.id });

  redirect(`/analysis/chat/${created.id}`);
}

export async function deleteChat(formData: FormData) {
  const user = await requireUserStrict();

  const id = z.string().uuid().safeParse(formData.get("threadId"));
  if (!id.success) redirect("/analysis");

  // Los mensajes se borran solos (cascade). Solo se borra si la conversación es del usuario.
  await db
    .delete(chatThreads)
    .where(and(eq(chatThreads.id, id.data), eq(chatThreads.userId, user.id)));

  revalidatePath("/analysis");
  redirect("/analysis");
}

const messageSchema = z.object({
  threadId: z.string().uuid(),
  text: z
    .string()
    .trim()
    .min(1, "Escribe un mensaje")
    .max(MAX_MESSAGE_CHARS, `El mensaje es demasiado largo (máximo ${MAX_MESSAGE_CHARS} caracteres)`),
});

// Envía un mensaje, guarda la pregunta y la respuesta, y devuelve la respuesta.
// Devuelve el resultado en lugar de redirigir, para que el chat se actualice sin recargar.
export async function sendChatMessage(threadId: string, text: string): Promise<ChatResult> {
  const user = await requireUserStrict();

  const parsed = messageSchema.safeParse({ threadId, text });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Mensaje no válido" };
  }

  const limits = parseLimits(process.env);
  if (!limits.enabled) {
    return { ok: false, error: "Las funciones de IA están desactivadas temporalmente." };
  }

  // Seguridad: la conversación debe ser del usuario con sesión.
  const [row] = await db
    .select({ thread: chatThreads, analysis: marketAnalyses })
    .from(chatThreads)
    .innerJoin(marketAnalyses, eq(chatThreads.analysisId, marketAnalyses.id))
    .where(and(eq(chatThreads.id, parsed.data.threadId), eq(chatThreads.userId, user.id)));
  if (!row) return { ok: false, error: "Esa conversación no existe." };

  const history = await db
    .select({ role: chatMessages.role, content: chatMessages.content })
    .from(chatMessages)
    .where(eq(chatMessages.threadId, row.thread.id))
    .orderBy(asc(chatMessages.createdAt));

  if (history.length >= MAX_THREAD_MESSAGES) {
    return {
      ok: false,
      error: "Esta conversación llegó a su límite de mensajes. Abre una nueva desde el análisis.",
    };
  }

  // Control de gasto: se reserva el intento y luego se cuenta.
  const reservationId = await reserveUsage(user.id, "chat");
  const usage = await readUsage(user.id, "chat", reservationId);
  const decision = checkLimits(limits, usage, new Date(), "chat");
  if (!decision.ok) {
    await releaseUsage(reservationId);
    return { ok: false, error: decision.message };
  }

  const askedAt = new Date();
  const turns = trimHistory([
    ...history.map((m) => ({
      role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
      content: m.content,
    })),
    { role: "user" as const, content: parsed.data.text },
  ]);

  const a = row.analysis;
  const system = buildChatSystem(
    buildChatContext({
      symbol: a.symbol,
      interval: a.interval,
      createdAt: a.createdAt,
      lastCandleAt: a.lastCandleAt,
      lastPrice: a.lastPrice,
      atr: a.atr,
      stale: a.stale,
      result: a.result as StoredAnalysis,
    })
  );

  let reply: Awaited<ReturnType<typeof callText>>;
  try {
    reply = await callText({ system, messages: turns, maxTokens: 700 });
  } catch (error) {
    // Si el fallo ocurrió antes de que la API facturara, se devuelve el cupo.
    const billable = error instanceof AiError && error.billable;
    if (!billable) await releaseUsage(reservationId);
    return {
      ok: false,
      error: error instanceof AiError ? error.message : "No se pudo obtener la respuesta.",
    };
  }

  await db.insert(chatMessages).values([
    { threadId: row.thread.id, role: "user", content: parsed.data.text, createdAt: askedAt },
    {
      threadId: row.thread.id,
      role: "assistant",
      content: reply.text,
      model: reply.model,
      createdAt: new Date(Math.max(Date.now(), askedAt.getTime() + 1)),
    },
  ]);
  await db
    .update(chatThreads)
    .set({ updatedAt: new Date() })
    .where(eq(chatThreads.id, row.thread.id));

  return { ok: true, reply: reply.text };
}
