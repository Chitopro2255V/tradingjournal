// Prueba las acciones REALES del chat contra un PostgreSQL de verdad (PGlite), con las
// migraciones del proyecto. Solo se simulan Claude y el proveedor de datos de mercado.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import type { Candle } from "@/lib/market/types";

const state = vi.hoisted(() => ({ userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }));

vi.mock("@/db", async () => {
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const schema = await import("@/db/schema");
  const client = new PGlite();
  return { db: drizzle(client, { schema }) };
});
vi.mock("@/lib/auth", () => ({
  requireUserStrict: async () => ({ id: state.userId, email: "t@t.com" }),
  requireUser: async () => ({ id: state.userId, email: "t@t.com" }),
}));
vi.mock("@/lib/ai/claude", async (original) => ({
  ...(await original<typeof import("@/lib/ai/claude")>()),
  callText: vi.fn(),
}));
vi.mock("@/lib/market/twelvedata", async (original) => ({
  ...(await original<typeof import("@/lib/market/twelvedata")>()),
  fetchCandles: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
}));

import { db } from "@/db";
import { aiUsage, chatMessages, chatThreads, marketAnalyses } from "@/db/schema";
import { deleteChat, sendChatMessage } from "@/app/(app)/analysis/chat/actions";
import { AiError, callText } from "@/lib/ai/claude";
import { countUserToday } from "@/lib/ai/usage";
import { fetchCandles } from "@/lib/market/twelvedata";

const OTHER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const callTextMock = vi.mocked(callText);
const fetchMock = vi.mocked(fetchCandles);

// 300 velas horarias que terminan en la hora actual (mercado "abierto").
function liveCandles(): Candle[] {
  const hour = 3_600_000;
  const end = Math.floor(Date.now() / hour) * hour;
  let prev = 1.08;
  return Array.from({ length: 300 }, (_, i) => {
    const close = 1.08 + 0.01 * Math.sin(i / 5) + i * 0.00005;
    const open = prev;
    prev = close;
    return {
      time: new Date(end - (299 - i) * hour),
      open,
      high: Math.max(open, close) + 0.0008,
      low: Math.min(open, close) - 0.0007,
      close,
    };
  });
}

const send = (text: string, extra: Partial<{ threadId: string | null; symbol: string; interval: string }> = {}) =>
  sendChatMessage({ threadId: null, symbol: "EURUSD", interval: "1h", text, ...extra });

beforeAll(async () => {
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  // @ts-expect-error el db simulado es de PGlite
  await migrate(db, { migrationsFolder: "./src/db/migrations" });
});

beforeEach(async () => {
  state.userId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  await db.delete(chatThreads);
  await db.delete(aiUsage);
  await db.delete(marketAnalyses);
  callTextMock.mockReset();
  fetchMock.mockReset();
  callTextMock.mockResolvedValue({ text: "El precio está lateral.", model: "claude-haiku-5-5", truncated: false });
  fetchMock.mockResolvedValue(liveCandles());
  process.env.AI_CHAT_COOLDOWN_SECONDS = "0";
  delete process.env.AI_REVIEWS_ENABLED;
  delete process.env.AI_LIMIT_CHAT_DAILY;
});

const threadsOf = (userId: string) => db.select().from(chatThreads).where(eq(chatThreads.userId, userId));

describe("sendChatMessage contra una base de datos real", () => {
  it("la primera pregunta crea la conversación con su gráfico y guarda ambos mensajes en orden", async () => {
    const result = await send("¿Cómo va el precio?");

    expect(result).toMatchObject({ ok: true, reply: "El precio está lateral.", live: true, truncated: false, title: "¿Cómo va el precio?" });
    const [thread] = await threadsOf(state.userId);
    expect(thread).toMatchObject({ symbol: "EURUSD", interval: "1h", title: "¿Cómo va el precio?" });

    const messages = await db.select().from(chatMessages).where(eq(chatMessages.threadId, thread.id)).orderBy(chatMessages.createdAt);
    expect(messages.map((m) => m.role)).toEqual(["user", "assistant"]);
    expect(messages[0].createdAt.getTime()).toBeLessThan(messages[1].createdAt.getTime());
    expect(messages[1].model).toBe("claude-haiku-5-5");
  });

  it("la IA recibe los datos en vivo del par y la temporalidad del gráfico", async () => {
    await send("hola", { symbol: "XAUUSD", interval: "4h" });

    expect(fetchMock).toHaveBeenCalledWith("XAUUSD", "4h", { ttlSeconds: 60 });
    const system = callTextMock.mock.calls[0][0].system;
    expect(system).toContain("DATOS ACTUALES DEL MERCADO");
    expect(system).toContain("XAU/USD");
    expect(system).toMatch(/Último precio: \d+\.\d{2} /);
    expect(system).toContain("todavía no hay un análisis");
  });

  it("si existe un análisis, la IA lo recibe y lo compara con el mercado actual", async () => {
    const candles = liveCandles();
    const last = candles.at(-1)!;
    await db.insert(marketAnalyses).values({
      userId: OTHER,
      symbol: "EURUSD",
      interval: "1h",
      lastCandleAt: candles.at(-6)!.time,
      lastPrice: candles.at(-6)!.close.toFixed(5),
      atr: "0.00120",
      bias: "alcista",
      result: {
        summary: "Sesgo alcista débil.", bias: "alcista", clarity: "media", keyLevels: [],
        scenarios: [{ name: "Continuación", direction: "alcista", condition: "cierre sobre 1.09", invalidationPrice: 1.0, targetPrice: 1.3, note: "" }],
        riskNotes: [], caveats: [], stale: false,
      },
      model: "claude-sonnet-5-5",
    });

    await send("¿Se cumplió el análisis?");
    const system = callTextMock.mock.calls[0][0].system;
    expect(system).toContain("ANÁLISIS DE REFERENCIA");
    expect(system).toContain("Sesgo alcista débil.");
    expect(system).toContain("COMPARACIÓN CON EL ANÁLISIS DE REFERENCIA");
    expect(system).toContain("1) Continuación (alcista): anulación 1.00000: no tocada; zona de interés 1.30000: no alcanzada");
    expect(system).toContain(`Precio actual: ${last.close.toFixed(5)}`);
  });

  it("continuar una conversación reutiliza la misma y manda el historial a la IA", async () => {
    const first = await send("primera");
    if (!first.ok) throw new Error("falló");
    await send("segunda", { threadId: first.threadId });

    expect(await threadsOf(state.userId)).toHaveLength(1);
    const turns = callTextMock.mock.calls[1][0].messages;
    expect(turns.map((t) => [t.role, t.content])).toEqual([
      ["user", "primera"],
      ["assistant", "El precio está lateral."],
      ["user", "segunda"],
    ]);
  });

  it("un usuario no puede escribir en la conversación de otro", async () => {
    const first = await send("mío");
    if (!first.ok) throw new Error("falló");

    state.userId = OTHER;
    const result = await send("intruso", { threadId: first.threadId });
    expect(result).toEqual({ ok: false, error: "Esa conversación no existe." });
    expect(callTextMock).toHaveBeenCalledTimes(1);
    expect(await db.select().from(chatMessages)).toHaveLength(2);
  });

  it("rechaza pares y temporalidades fuera del catálogo antes de gastar nada", async () => {
    const result = await send("hola", { symbol: "BTCUSD" });
    expect(result.ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(callTextMock).not.toHaveBeenCalled();
    expect(await db.select().from(aiUsage)).toHaveLength(0);
  });
});

describe("respuestas largas", () => {
  it("pide esfuerzo bajo y un margen amplio, porque el razonamiento cuenta dentro del límite", async () => {
    await send("hola");
    expect(callTextMock.mock.calls[0][0]).toMatchObject({ maxTokens: 3000, effort: "low" });
  });

  it("si la respuesta se cortó, se guarda completa tal como llegó y se avisa para poder continuar", async () => {
    callTextMock.mockResolvedValue({ text: "El precio está sobre la EMA 20 (1", model: "claude-haiku-5-5", truncated: true });
    const result = await send("hola");
    expect(result).toMatchObject({ ok: true, truncated: true, reply: "El precio está sobre la EMA 20 (1" });
    const [stored] = await db.select().from(chatMessages).where(eq(chatMessages.role, "assistant"));
    expect(stored.content).toBe("El precio está sobre la EMA 20 (1");
  });

  it("continuar usa la respuesta cortada como parte del historial", async () => {
    callTextMock.mockResolvedValueOnce({ text: "corto (1", model: "claude-haiku-5-5", truncated: true });
    const first = await send("hola");
    if (!first.ok) throw new Error("falló");
    await send("Continúa desde donde te quedaste.", { threadId: first.threadId });
    expect(callTextMock.mock.calls[1][0].messages.map((m) => m.content)).toEqual([
      "hola",
      "corto (1",
      "Continúa desde donde te quedaste.",
    ]);
  });

  it("si la IA no devuelve texto (el razonamiento se comió el límite) no se guarda nada y el intento cuenta", async () => {
    callTextMock.mockRejectedValue(new AiError("La IA se quedó sin espacio para responder. Inténtalo de nuevo.", true));
    const result = await send("Pues si");
    expect(result).toEqual({ ok: false, error: "La IA se quedó sin espacio para responder. Inténtalo de nuevo." });
    expect(await countUserToday(state.userId, "chat")).toBe(1);
    expect(await db.select().from(chatMessages)).toHaveLength(0);
  });
});

describe("límites y errores", () => {
  it("al superar el límite diario rechaza, no llama a la IA y no deja el intento contado", async () => {
    process.env.AI_LIMIT_CHAT_DAILY = "2";
    expect((await send("uno")).ok).toBe(true);
    expect((await send("dos")).ok).toBe(true);

    const third = await send("tres");
    expect(third).toMatchObject({ ok: false });
    if (!third.ok) expect(third.error).toContain("mensajes de chat");

    expect(callTextMock).toHaveBeenCalledTimes(2);
    expect(await countUserToday(state.userId, "chat")).toBe(2);
  });

  it("la espera entre mensajes frena el envío seguido", async () => {
    process.env.AI_CHAT_COOLDOWN_SECONDS = "30";
    expect((await send("uno")).ok).toBe(true);
    const second = await send("dos");
    expect(second).toMatchObject({ ok: false });
    if (!second.ok) expect(second.error).toContain("Espera");
  });

  it("el límite diario es por usuario", async () => {
    process.env.AI_LIMIT_CHAT_DAILY = "1";
    expect((await send("uno")).ok).toBe(true);
    expect((await send("dos")).ok).toBe(false);
    state.userId = OTHER;
    expect((await send("otro usuario")).ok).toBe(true);
  });

  it("con la IA desactivada no consulta ni gasta nada", async () => {
    process.env.AI_REVIEWS_ENABLED = "false";
    const result = await send("hola");
    expect(result.ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await db.select().from(aiUsage)).toHaveLength(0);
  });

  it("si falla el proveedor de datos, el chat responde igual y avisa que no hubo datos en vivo", async () => {
    fetchMock.mockRejectedValue(new Error("sin red"));
    const result = await send("hola");
    expect(result).toMatchObject({ ok: true, live: false });
    expect(callTextMock.mock.calls[0][0].system).toContain("no se pudieron descargar");
  });

  it("si Claude falla antes de cobrar, devuelve el cupo y no deja una conversación vacía", async () => {
    callTextMock.mockRejectedValue(new AiError("El servicio de Claude no respondió bien."));
    const result = await send("hola");
    expect(result).toEqual({ ok: false, error: "El servicio de Claude no respondió bien." });
    expect(await countUserToday(state.userId, "chat")).toBe(0);
    expect(await threadsOf(state.userId)).toHaveLength(0);
    expect(await db.select().from(chatMessages)).toHaveLength(0);
  });

  it("si Claude falla DESPUÉS de procesar (pudo costar dinero), el intento sigue contando", async () => {
    callTextMock.mockRejectedValue(new AiError("La respuesta llegó incompleta.", true));
    const result = await send("hola");
    expect(result.ok).toBe(false);
    expect(await countUserToday(state.userId, "chat")).toBe(1);
    expect(await threadsOf(state.userId)).toHaveLength(0);
  });

  it("una conversación llena (40 mensajes) no acepta más", async () => {
    const [thread] = await db.insert(chatThreads).values({ userId: state.userId, symbol: "EURUSD", interval: "1h", title: "llena" }).returning();
    const base = Date.now() - 100_000;
    await db.insert(chatMessages).values(
      Array.from({ length: 40 }, (_, i) => ({
        threadId: thread.id,
        role: i % 2 === 0 ? "user" : "assistant",
        content: `m${i}`,
        createdAt: new Date(base + i * 1000),
      }))
    );
    const result = await send("uno más", { threadId: thread.id });
    expect(result).toMatchObject({ ok: false });
    expect(callTextMock).not.toHaveBeenCalled();
  });

  it("una conversación existente usa su propio gráfico, aunque el cliente mande otro", async () => {
    const first = await send("oro", { symbol: "XAUUSD", interval: "4h" });
    if (!first.ok) throw new Error("falló");
    fetchMock.mockClear();
    await send("sigue", { threadId: first.threadId, symbol: "EURUSD", interval: "1h" });
    expect(fetchMock).toHaveBeenCalledWith("XAUUSD", "4h", { ttlSeconds: 60 });
  });
});

describe("deleteChat", () => {
  const form = (id: string) => {
    const f = new FormData();
    f.set("threadId", id);
    return f;
  };

  it("borra la conversación y sus mensajes, y vuelve a su gráfico", async () => {
    const first = await send("hola", { symbol: "XAUUSD", interval: "4h" });
    if (!first.ok) throw new Error("falló");

    await expect(deleteChat(form(first.threadId))).rejects.toThrow(
      "NEXT_REDIRECT /analysis?symbol=XAUUSD&interval=4h&chat=new"
    );
    expect(await threadsOf(state.userId)).toHaveLength(0);
    expect(await db.select().from(chatMessages)).toHaveLength(0);
  });

  it("no puede borrar la conversación de otro usuario", async () => {
    const first = await send("mía");
    if (!first.ok) throw new Error("falló");

    state.userId = OTHER;
    await expect(deleteChat(form(first.threadId))).rejects.toThrow("NEXT_REDIRECT /analysis");
    state.userId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    expect(await db.select().from(chatThreads).where(and(eq(chatThreads.id, first.threadId)))).toHaveLength(1);
  });
});
