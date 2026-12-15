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
  buildThreadTitle,
  trimHistory,
} from "@/lib/ai/chat-prompts";
import { AiError, callText } from "@/lib/ai/claude";
import { checkLimits, parseLimits } from "@/lib/ai/limits";
import { readUsage, releaseUsage, reserveUsage } from "@/lib/ai/usage";
import { requireUserStrict } from "@/lib/auth";
import { appendQuery } from "@/lib/url";

export type ChatResult =
  | { ok: true; reply: string; threadId: string }
  | { ok: false; error: string };

export async function deleteChat(formData: FormData) {
  const user = await requireUserStrict();

  const id = z.string().uuid().safeParse(formData.get("threadId"));
  if (!id.success) redirect("/analysis");

  const [row] = await db
    .select({ analysis: marketAnalyses })
    .from(chatThreads)
    .innerJoin(marketAnalyses, eq(chatThreads.analysisId, marketAnalyses.id))
    .where(and(eq(chatThreads.id, id.data), eq(chatThreads.userId, user.id)));
  if (!row) redirect("/analysis");

  // Los mensajes se borran solos (cascade). Solo se borra si la conversación es del usuario.
  await db
    .delete(chatThreads)
    .where(and(eq(chatThreads.id, id.data), eq(chatThreads.userId, user.id)));

  revalidatePath("/analysis");
  redirect(
    appendQuery("/analysis", {
      symbol: row.analysis.symbol,
      interval: row.analysis.interval,
      analysis: row.analysis.id,
    })
  );
}

const messageSchema = z.object({
  analysisId: z.string().uuid(),
  text: z
    .string()
    .trim()
    .min(1, "Escribe un mensaje")
    .max(MAX_MESSAGE_CHARS, `El mensaje es demasiado largo (máximo ${MAX_MESSAGE_CHARS} caracteres)`),
});

// Envía un mensaje sobre un análisis, guarda la pregunta y la respuesta, y devuelve la respuesta.
// La conversación se crea con el primer mensaje; no quedan conversaciones vacías.
export async function sendChatMessage(analysisId: string, text: string): Promise<ChatResult> {
  const user = await requireUserStrict();

  const parsed = messageSchema.safeParse({ analysisId, text });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Mensaje no válido" };
  }

  const limits = parseLimits(process.env);
  if (!limits.enabled) {
    return { ok: false, error: "Las funciones de IA están desactivadas temporalmente." };
  }

  const [analysis] = await db
    .select()
    .from(marketAnalyses)
    .where(eq(marketAnalyses.id, parsed.data.analysisId));
  if (!analysis) return { ok: false, error: "Ese análisis ya no existe." };

  // Seguridad: solo se retoma una conversación propia, nunca la de otro usuario.
  const [existing] = await db
    .select()
    .from(chatThreads)
    .where(and(eq(chatThreads.userId, user.id), eq(chatThreads.analysisId, analysis.id)))
    .limit(1);

  const history = existing
    ? await db
        .select({ role: chatMessages.role, content: chatMessages.content })
        .from(chatMessages)
        .where(eq(chatMessages.threadId, existing.id))
        .orderBy(asc(chatMessages.createdAt))
    : [];

  if (history.length >= MAX_THREAD_MESSAGES) {
    return {
      ok: false,
      error: "Esta conversación llegó a su límite de mensajes. Borra la conversación para empezar otra.",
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

  const system = buildChatSystem(
    buildChatContext({
      symbol: analysis.symbol,
      interval: analysis.interval,
      createdAt: analysis.createdAt,
      lastCandleAt: analysis.lastCandleAt,
      lastPrice: analysis.lastPrice,
      atr: analysis.atr,
      stale: analysis.stale,
      result: analysis.result as StoredAnalysis,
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

  // Con la primera respuesta lograda se crea la conversación.
  let threadId = existing?.id;
  if (!threadId) {
    const [created] = await db
      .insert(chatThreads)
      .values({
        userId: user.id,
        analysisId: analysis.id,
        title: buildThreadTitle(analysis.symbol, analysis.interval, analysis.createdAt),
      })
      .onConflictDoNothing({ target: [chatThreads.userId, chatThreads.analysisId] })
      .returning({ id: chatThreads.id });

    if (created) {
      threadId = created.id;
    } else {
      // Otra solicitud la creó justo antes: se usa esa.
      const [again] = await db
        .select({ id: chatThreads.id })
        .from(chatThreads)
        .where(and(eq(chatThreads.userId, user.id), eq(chatThreads.analysisId, analysis.id)))
        .limit(1);
      threadId = again?.id;
    }
  }
  if (!threadId) return { ok: false, error: "No se pudo guardar la conversación." };

  await db.insert(chatMessages).values([
    { threadId, role: "user", content: parsed.data.text, createdAt: askedAt },
    {
      threadId,
      role: "assistant",
      content: reply.text,
      model: reply.model,
      createdAt: new Date(Math.max(Date.now(), askedAt.getTime() + 1)),
    },
  ]);
  await db.update(chatThreads).set({ updatedAt: new Date() }).where(eq(chatThreads.id, threadId));

  revalidatePath("/analysis");
  return { ok: true, reply: reply.text, threadId };
}
