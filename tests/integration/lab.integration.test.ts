// Prueba las acciones y consultas REALES del laboratorio y de los setups contra un PostgreSQL
// de verdad (PGlite), con las migraciones del proyecto. Se simulan Claude y los precios.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import type { Candle } from "@/lib/market/types";

const ME = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const state = vi.hoisted(() => ({ userId: "" }));

vi.mock("@/db", async () => {
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const schema = await import("@/db/schema");
  return { db: drizzle(new PGlite(), { schema }) };
});
vi.mock("@/lib/auth", () => ({
  requireUserStrict: async () => ({ id: state.userId, email: "t@t.com" }),
}));
vi.mock("@/lib/ai/claude", async (original) => ({
  ...(await original<typeof import("@/lib/ai/claude")>()),
  callStructured: vi.fn(),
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

import { deleteStrategy, explainBacktest, saveStrategy } from "@/app/(app)/lab/actions";
import { listCompareOptions, listSetupTrades, listStrategies } from "@/app/(app)/lab/queries";
import { createTrade, updateTradeJournal } from "@/app/(app)/trades/actions";
import { db } from "@/db";
import { accounts, aiUsage, labStrategies, setups, trades } from "@/db/schema";
import { AiError, callStructured } from "@/lib/ai/claude";
import { parseLabForm } from "@/lib/backtest/form";
import { fetchCandles, MarketDataError } from "@/lib/market/twelvedata";

const aiMock = vi.mocked(callStructured);
const fetchMock = vi.mocked(fetchCandles);
const { values } = parseLabForm({});

const formOf = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};
// Las acciones terminan en redirect(): devuelve a dónde.
const redirectOf = async (run: Promise<unknown>) => {
  const error = await run.then(() => null, (e: Error) => e);
  expect(error?.message).toMatch(/^NEXT_REDIRECT /);
  return new URL(error!.message.replace("NEXT_REDIRECT ", ""), "http://x");
};

function waves(n: number): Candle[] {
  const price = (i: number) => 1.1 + 0.01 * Math.sin(i / 40) + 0.004 * Math.sin(i / 11);
  return Array.from({ length: n }, (_, i) => {
    const [open, close] = [price(i), price(i + 1)];
    return {
      time: new Date(Date.UTC(2026, 0, 1, i)),
      open, close,
      high: Math.max(open, close) + 0.0004,
      low: Math.min(open, close) - 0.0004,
    };
  });
}

beforeAll(async () => {
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  // @ts-expect-error el db simulado es de PGlite
  await migrate(db, { migrationsFolder: "./src/db/migrations" });
});

beforeEach(async () => {
  state.userId = ME;
  await db.delete(labStrategies);
  await db.delete(aiUsage);
  await db.delete(accounts); // borra en cascada las operaciones
  await db.delete(setups);
  vi.stubEnv("AI_COOLDOWN_SECONDS", "0");
  vi.stubEnv("AI_LIMIT_LAB_DAILY", "2");
  vi.stubEnv("AI_REVIEWS_ENABLED", "true");
  fetchMock.mockReset().mockResolvedValue(waves(2000));
  aiMock.mockReset().mockResolvedValue({ data: { summary: "ok" }, model: "claude-sonnet-5-5" } as never);
});

describe("estrategias guardadas", () => {
  const save = (name: string, extra: Record<string, string> = {}) =>
    redirectOf(saveStrategy(formOf({ ...values, ...extra, name })));

  it("guarda la prueba completa y vuelve a ella", async () => {
    const url = await save("  Mi cruce ", { fast: "12" });
    expect(url.searchParams.get("ok")).toBe("saved");
    expect(url.searchParams.get("fast")).toBe("12");

    const [saved] = await listStrategies(ME);
    expect(saved.name).toBe("Mi cruce");
    expect(parseLabForm(saved.params)).toMatchObject({
      status: "ok",
      request: { config: { strategy: { fast: 12, slow: 50 } } },
    });
  });

  it("rechaza nombres vacíos o repetidos, y pruebas inválidas", async () => {
    await save("A");
    expect((await save("A")).searchParams.get("error")).toMatch(/ese nombre/);
    expect((await save(" ")).searchParams.get("error")).toMatch(/nombre/);
    expect((await save("B", { fast: "90" })).searchParams.get("error")).toMatch(/Prueba la estrategia/);
    expect(await listStrategies(ME)).toHaveLength(1);
  });

  it("cada usuario ve y borra solo las suyas", async () => {
    await save("A");
    const [mine] = await listStrategies(ME);

    state.userId = OTHER;
    expect(await listStrategies(OTHER)).toEqual([]);
    await deleteStrategy(formOf({ id: mine.id }));
    expect(await listStrategies(ME)).toHaveLength(1);
    await save("A"); // el nombre solo debe ser único por usuario

    state.userId = ME;
    await deleteStrategy(formOf({ id: mine.id }));
    expect(await listStrategies(ME)).toEqual([]);
    expect(await listStrategies(OTHER)).toHaveLength(1);
  });

  it("la tabla tiene activada la seguridad por filas", async () => {
    const { rows } = (await db.execute(
      "select relrowsecurity as rls from pg_class where relname = 'lab_strategies'"
    )) as unknown as { rows: { rls: boolean }[] };
    expect(rows[0].rls).toBe(true);
  });
});

describe("setups y comparación", () => {
  async function account(userId: string, name = "Demo") {
    const [row] = await db
      .insert(accounts)
      .values({ userId, name, platform: "MT5", type: "DEMO" })
      .returning();
    return row.id;
  }
  const newTrade = (accountId: string, setup: string, extra: Record<string, string> = {}) =>
    redirectOf(
      createTrade(
        formOf({
          accountId, setup, symbol: "EURUSD", side: "BUY", volume: "0.1",
          openedAt: "2026-12-01T10:00:00Z", closedAt: "2026-12-01T12:00:00Z",
          entryPrice: "1.10", exitPrice: "1.11", stopLoss: "1.09", takeProfit: "", profit: "100",
          commission: "", swap: "", reason: "", notes: "", emotion: "", followedPlan: "", ...extra,
        })
      )
    );

  it("crea el setup una sola vez aunque cambien las mayúsculas", async () => {
    const id = await account(ME);
    await newTrade(id, "Ruptura");
    await newTrade(id, " ruptura ");
    await newTrade(id, "");
    expect((await db.select().from(setups)).map((s) => s.name)).toEqual(["Ruptura"]);
    expect((await db.select().from(trades)).filter((t) => t.setupId === null)).toHaveLength(1);
  });

  it("el diario asigna, cambia y quita el setup de una operación", async () => {
    await newTrade(await account(ME), "");
    const [trade] = await db.select().from(trades);
    const journal = (setup: string) =>
      redirectOf(updateTradeJournal(formOf({ id: trade.id, setup, reason: "", notes: "", emotion: "", followedPlan: "" })));
    const setupOf = async () => (await db.select().from(trades))[0].setupId;

    await journal("Ruptura");
    expect(await setupOf()).not.toBeNull();
    await journal("");
    expect(await setupOf()).toBeNull();
  });

  it("separa por cuenta y solo cuenta operaciones cerradas", async () => {
    const [a, b] = [await account(ME, "A"), await account(ME, "B")];
    await newTrade(a, "Ruptura");
    await newTrade(a, "Ruptura", { closedAt: "", exitPrice: "", profit: "" });
    await newTrade(b, "Ruptura");
    await newTrade(b, "Solo abierta", { closedAt: "", exitPrice: "", profit: "" });

    const options = await listCompareOptions(ME);
    expect(options.map((o) => o.label)).toEqual(["Ruptura: A (demo, 1 op.)", "Ruptura: B (demo, 1 op.)"]);

    const form = parseLabForm({ ...values, compare: options[0].value });
    if (form.status !== "ok" || !form.request.compare) throw new Error("la opción debería ser válida");
    const found = await listSetupTrades(ME, form.request.compare);
    expect(new Set(found.map((t) => t.accountId))).toEqual(new Set([a]));
    // Otro usuario no obtiene nada con los mismos identificadores.
    expect(await listSetupTrades(OTHER, form.request.compare)).toEqual([]);
    expect(await listCompareOptions(OTHER)).toEqual([]);
  });
});

describe("explicación con IA", () => {
  const explain = (extra: Record<string, string> = {}) =>
    explainBacktest(null, formOf({ ...values, ...extra }));
  const used = () => db.select().from(aiUsage).where(eq(aiUsage.kind, "lab"));

  it("envía a Claude cifras calculadas en el servidor y registra el uso", async () => {
    expect(await explain({ netTotal: "999999" })).toMatchObject({ ok: true, model: "claude-sonnet-5-5" });
    const { prompt, system } = aiMock.mock.calls[0][0];
    expect(prompt).toContain("cruce de EMA 20 y EMA 50");
    expect(prompt).toMatch(/AJUSTE, 70 %[\s\S]*Operaciones cerradas: [1-9][\s\S]*COMPROBACIÓN, 30 %/);
    expect(prompt).not.toMatch(/999999|NaN|undefined|null/);
    expect(system).toContain("No eres un asesor financiero");
    expect(await used()).toHaveLength(1);
  });

  it("respeta el cupo diario, sin llamar a Claude de más", async () => {
    await explain();
    await explain();
    expect(await explain()).toMatchObject({ ok: false, message: expect.stringMatching(/tus 2 explicaciones/) });
    expect(aiMock).toHaveBeenCalledTimes(2);
    expect(await used()).toHaveLength(2);
  });

  it("devuelve el cupo solo si la llamada no se cobró", async () => {
    aiMock.mockRejectedValueOnce(new AiError("caída", false));
    expect(await explain()).toEqual({ ok: false, message: "caída" });
    expect(await used()).toHaveLength(0);

    aiMock.mockRejectedValueOnce(new AiError("incompleta", true));
    expect(await explain()).toEqual({ ok: false, message: "incompleta" });
    expect(await used()).toHaveLength(1);
  });

  it("no gasta nada si la IA está apagada, faltan datos, no hay operaciones o la prueba es inválida", async () => {
    vi.stubEnv("AI_REVIEWS_ENABLED", "false");
    expect(await explain()).toMatchObject({ ok: false });
    vi.stubEnv("AI_REVIEWS_ENABLED", "true");

    fetchMock.mockRejectedValueOnce(new MarketDataError("sin datos"));
    expect(await explain()).toEqual({ ok: false, message: "sin datos" });
    fetchMock.mockResolvedValueOnce(waves(2000).map((c) => ({ ...c, open: 1, high: 1, low: 1, close: 1 })));
    expect(await explain()).toMatchObject({ ok: false, message: expect.stringMatching(/ninguna operación/) });
    expect(await explain({ fast: "" })).toMatchObject({ ok: false });

    expect(aiMock).not.toHaveBeenCalled();
    expect(await used()).toHaveLength(0);
  });
});
