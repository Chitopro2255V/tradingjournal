"use server";

import { and, asc, desc, eq } from "drizzle-orm";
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
import { buildLiveContext } from "@/lib/ai/live-context";
import { readUsage, releaseUsage, reserveUsage } from "@/lib/ai/usage";
import { requireUserStrict } from "@/lib/auth";
import { summarizeTechnicals } from "@/lib/market/technicals";
import { fetchCandles, isStale } from "@/lib/market/twelvedata";
import { appendQuery } from "@/lib/url";

export type ChatResult =
  | { ok: true; reply: string; threadId: string; title: string; live: boolean; truncated: boolean }
  | { ok: false; error: string };

export async function deleteChat(formData: FormData) {
  const user = await requireUserStrict();

  const id = z.string().uuid().safeParse(formData.get("threadId"));
  if (!id.success) redirect("/analysis");

  // Solo se borra si la conversación es del usuario; sus mensajes se borran solos (cascade).
  const [thread] = await db
    .select()
    .from(chatThreads)
    .where(and(eq(chatThreads.id, id.data), eq(chatThreads.userId, user.id)));
  if (!thread) redirect("/analysis");

  await db.delete(chatThreads).where(eq(chatThreads.id, thread.id));

  revalidatePath("/analysis");
  redirect(
    appendQuery("/analysis", { symbol: thread.symbol, interval: thread.interval, chat: "new" })
  );
}

const inputSchema = z.object({
  threadId: z.string().uuid().nullable(),
  symbol: z.enum(["EURUSD", "XAUUSD"]),
  interval: z.enum(["1h", "4h", "1day"]),
  text: z
    .string()
    .trim()
    .min(1, "Escribe un mensaje")
    .max(MAX_MESSAGE_CHARS, `El mensaje es demasiado largo (máximo ${MAX_MESSAGE_CHARS} caracteres)`),
});

// Envía un mensaje sobre el gráfico que el usuario está viendo. En cada mensaje la IA recibe
// los datos del mercado descargados en ese momento. La conversación se crea con el primer
// mensaje respondido, así que no quedan conversaciones vacías.
export async function sendChatMessage(input: {
  threadId: string | null;
  symbol: string;
  interval: string;
  text: string;
}): Promise<ChatResult> {
  const user = await requireUserStrict();

  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Mensaje no válido" };
  }

  const limits = parseLimits(process.env);
  if (!limits.enabled) {
    return { ok: false, error: "Las funciones de IA están desactivadas temporalmente." };
  }

  // Seguridad: solo se retoma una conversación propia, nunca la de otro usuario.
  let thread: typeof chatThreads.$inferSelect | undefined;
  if (parsed.data.threadId) {
    [thread] = await db
      .select()
      .from(chatThreads)
      .where(and(eq(chatThreads.id, parsed.data.threadId), eq(chatThreads.userId, user.id)));
    if (!thread) return { ok: false, error: "Esa conversación no existe." };
  }

  // El gráfico de una conversación existente lo manda la propia conversación.
  const symbol = thread ? z.enum(["EURUSD", "XAUUSD"]).catch(parsed.data.symbol).parse(thread.symbol) : parsed.data.symbol;
  const interval = thread ? z.enum(["1h", "4h", "1day"]).catch(parsed.data.interval).parse(thread.interval) : parsed.data.interval;

  const history = thread
    ? await db
        .select({ role: chatMessages.role, content: chatMessages.content })
        .from(chatMessages)
        .where(eq(chatMessages.threadId, thread.id))
        .orderBy(asc(chatMessages.createdAt))
    : [];

  if (history.length >= MAX_THREAD_MESSAGES) {
    return {
      ok: false,
      error: "Esta conversación llegó a su límite de mensajes. Abre una nueva.",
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

  // Análisis más reciente de este gráfico (si existe): sirve de referencia.
  const [latest] = await db
    .select()
    .from(marketAnalyses)
    .where(and(eq(marketAnalyses.symbol, symbol), eq(marketAnalyses.interval, interval)))
    .orderBy(desc(marketAnalyses.createdAt))
    .limit(1);

  // Datos del mercado en vivo. Si el proveedor falla, el chat sigue sin ellos y se avisa.
  let live: string | null = null;
  try {
    const candles = await fetchCandles(symbol, interval, { ttlSeconds: 60 });
    const technicals = summarizeTechnicals(candles);
    const now = new Date();
    live = buildLiveContext({
      symbol,
      interval,
      candles,
      technicals,
      stale: isStale(technicals.lastTime, interval, now),
      now,
      analysis: latest
        ? {
            createdAt: latest.createdAt,
            lastCandleAt: latest.lastCandleAt,
            lastPrice: latest.lastPrice,
            atr: latest.atr,
            result: latest.result as StoredAnalysis,
          }
        : null,
    });
  } catch {
    live = null;
  }

  const system = buildChatSystem({
    live,
    analysis: latest
      ? buildChatContext({
          symbol: latest.symbol,
          interval: latest.interval,
          createdAt: latest.createdAt,
          lastCandleAt: latest.lastCandleAt,
          lastPrice: latest.lastPrice,
          atr: latest.atr,
          stale: latest.stale,
          result: latest.result as StoredAnalysis,
        })
      : null,
  });

  const askedAt = new Date();
  const turns = trimHistory([
    ...history.map((m) => ({
      role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
      content: m.content,
    })),
    { role: "user" as const, content: parsed.data.text },
  ]);

  let reply: Awaited<ReturnType<typeof callText>>;
  try {
    // Los modelos 5.5 razonan antes de responder y ese razonamiento cuenta dentro de maxTokens:
    // con un límite justo se quedaban sin espacio para escribir. Esfuerzo bajo y margen amplio.
    reply = await callText({ system, messages: turns, maxTokens: 3000, effort: "low" });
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
  if (!thread) {
    const [created] = await db
      .insert(chatThreads)
      .values({
        userId: user.id,
        symbol,
        interval,
        title: buildThreadTitle(parsed.data.text),
      })
      .returning();
    thread = created;
  }

  await db.insert(chatMessages).values([
    { threadId: thread.id, role: "user", content: parsed.data.text, createdAt: askedAt },
    {
      threadId: thread.id,
      role: "assistant",
      content: reply.text,
      model: reply.model,
      createdAt: new Date(Math.max(Date.now(), askedAt.getTime() + 1)),
    },
  ]);
  await db.update(chatThreads).set({ updatedAt: new Date() }).where(eq(chatThreads.id, thread.id));

  revalidatePath("/analysis");
  return {
    ok: true,
    reply: reply.text,
    threadId: thread.id,
    title: thread.title,
    live: live !== null,
    truncated: reply.truncated,
  };
}
