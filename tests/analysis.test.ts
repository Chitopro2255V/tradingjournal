import { describe, it, expect } from "vitest";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { buildAnalysisPrompt, isReusable, sanitizeAnalysis } from "../src/lib/ai/analysis-payload";
import { ANALYSIS_SYSTEM_PROMPT } from "../src/lib/ai/analysis-prompts";
import { AnalysisSchema, type AnalysisOutput } from "../src/lib/ai/analysis-schema";
import { summarizeTechnicals } from "../src/lib/market/technicals";
import type { Candle } from "../src/lib/market/types";

function gen(n: number): Candle[] {
  const out: Candle[] = [];
  let prev = 1.08;
  for (let i = 0; i < n; i++) {
    const close = 1.08 + 0.01 * Math.sin(i / 5) + i * 0.00005;
    const open = prev;
    out.push({
      time: new Date(Date.UTC(2026, 11, 1, i)),
      open,
      high: Math.max(open, close) + 0.0008,
      low: Math.min(open, close) - 0.0007,
      close,
    });
    prev = close;
  }
  return out;
}

const candles = gen(300);
const technicals = summarizeTechnicals(candles);
const now = new Date("2026-12-13T12:00:00Z");

describe("buildAnalysisPrompt", () => {
  const prompt = buildAnalysisPrompt({ symbol: "EURUSD", interval: "1h", candles, technicals, stale: false, now });

  it("identifica instrumento y temporalidad", () => {
    expect(prompt).toContain("EUR/USD");
    expect(prompt).toContain("1 hora");
  });

  it("incluye las 60 últimas velas y no más", () => {
    const body = prompt.split("<velas>")[1].split("</velas>")[0].trim().split("\n");
    expect(body).toHaveLength(60);
    expect(prompt).toContain("ÚLTIMAS 60 VELAS");
  });

  it("formatea los precios con los decimales del par", () => {
    expect(prompt).toMatch(/Último cierre: \d\.\d{5}\n/);
    const gold = buildAnalysisPrompt({
      symbol: "XAUUSD",
      interval: "4h",
      candles: candles.map((c) => ({ ...c, open: c.open * 2000, high: c.high * 2000, low: c.low * 2000, close: c.close * 2000 })),
      technicals: summarizeTechnicals(
        candles.map((c) => ({ ...c, open: c.open * 2000, high: c.high * 2000, low: c.low * 2000, close: c.close * 2000 }))
      ),
      stale: false,
      now,
    });
    expect(gold).toMatch(/Último cierre: \d{4}\.\d{2}\n/);
  });

  it("incluye los indicadores calculados por código", () => {
    expect(prompt).toContain("EMA 20:");
    expect(prompt).toContain("RSI 14:");
    expect(prompt).toContain("ATR 14:");
    expect(prompt).toContain("Pivotes máximos recientes:");
  });

  it("marca el mercado como activo o cerrado", () => {
    expect(prompt).toContain("Estado del mercado: activo");
    const stale = buildAnalysisPrompt({ symbol: "EURUSD", interval: "1h", candles, technicals, stale: true, now });
    expect(stale).toContain("probablemente cerrado");
  });

  it("no contiene nada del usuario ni claves", () => {
    expect(prompt).not.toMatch(/sk-ant|apikey|@/i);
  });
});

const last = technicals.lastClose;
const atrV = technicals.atr14 as number;

const output = (over: Partial<AnalysisOutput> = {}): AnalysisOutput => ({
  summary: "  Contexto lateral con sesgo alcista débil.  ",
  bias: "alcista",
  clarity: "media",
  key_levels: [
    { type: "soporte", price: last - atrV * 3, note: "Último pivote mínimo" },
    { type: "resistencia", price: last + atrV * 3, note: "Último pivote máximo" },
  ],
  scenarios: [
    { name: "Continuación", direction: "alcista", condition: "Cierre sobre la resistencia", invalidation_price: last - atrV * 2, target_price: last + atrV * 5, note: "Sin confirmación aún" },
    { name: "Giro", direction: "bajista", condition: "Cierre bajo el soporte", invalidation_price: last + atrV * 2, target_price: last - atrV * 5, note: "Contrario al sesgo" },
  ],
  risk_notes: ["Volatilidad moderada"],
  caveats: ["El análisis técnico no garantiza resultados"],
  ...over,
});

describe("sanitizeAnalysis", () => {
  const ctx = { lastClose: last, atr: atrV, stale: false };

  it("conserva una respuesta coherente y recorta espacios", () => {
    const s = sanitizeAnalysis(output(), ctx);
    expect(s.summary).toBe("Contexto lateral con sesgo alcista débil.");
    expect(s.keyLevels).toHaveLength(2);
    expect(s.scenarios[0].invalidationPrice).toBeCloseTo(last - atrV * 2, 10);
    expect(s.caveats).toHaveLength(1);
  });

  it("descarta niveles inventados lejos del precio y avisa", () => {
    const s = sanitizeAnalysis(
      output({ key_levels: [{ type: "soporte", price: last * 3, note: "Inventado" }, { type: "resistencia", price: last + atrV, note: "ok" }] }),
      ctx
    );
    expect(s.keyLevels).toHaveLength(1);
    expect(s.keyLevels[0].note).toBe("ok");
    expect(s.caveats.at(-1)).toContain("Se descartaron 1");
  });

  it("anula precios de escenarios fuera de rango sin borrar el escenario", () => {
    const s = sanitizeAnalysis(
      output({ scenarios: [{ name: "X", direction: "alcista", condition: "c", invalidation_price: 9999, target_price: last + atrV, note: "n" }] }),
      ctx
    );
    expect(s.scenarios).toHaveLength(1);
    expect(s.scenarios[0].invalidationPrice).toBeNull();
    expect(s.scenarios[0].targetPrice).not.toBeNull();
  });

  it("descarta precios no finitos", () => {
    const s = sanitizeAnalysis(
      output({ key_levels: [{ type: "soporte", price: Number.NaN, note: "n" }] }),
      ctx
    );
    expect(s.keyLevels).toHaveLength(0);
  });

  it("avisa primero cuando el mercado está cerrado", () => {
    const s = sanitizeAnalysis(output(), { ...ctx, stale: true });
    expect(s.stale).toBe(true);
    expect(s.caveats[0]).toContain("mercado parece cerrado");
  });

  it("limita la cantidad de elementos y el largo de los textos", () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ type: "soporte" as const, price: last - atrV * (i % 5), note: "n".repeat(2000) }));
    const s = sanitizeAnalysis(output({ key_levels: many, risk_notes: Array(12).fill("r"), caveats: Array(12).fill("c") }), ctx);
    expect(s.keyLevels.length).toBeLessThanOrEqual(6);
    expect(s.keyLevels[0].note.length).toBeLessThanOrEqual(600);
    expect(s.riskNotes.length).toBeLessThanOrEqual(5);
    expect(s.caveats.length).toBeLessThanOrEqual(5);
  });

  it("sin ATR usa una distancia máxima del 10% del precio", () => {
    const s = sanitizeAnalysis(
      output({ key_levels: [{ type: "soporte", price: last * 1.05, note: "cerca" }, { type: "resistencia", price: last * 1.2, note: "lejos" }] }),
      { lastClose: last, atr: null, stale: false }
    );
    expect(s.keyLevels.map((l) => l.note)).toEqual(["cerca"]);
  });
});

describe("isReusable", () => {
  const t0 = new Date("2026-12-14T10:00:00Z");
  it("reutiliza dentro de la ventana de cada temporalidad", () => {
    expect(isReusable(t0, "1h", new Date(t0.getTime() + 19 * 60_000))).toBe(true);
    expect(isReusable(t0, "1h", new Date(t0.getTime() + 21 * 60_000))).toBe(false);
    expect(isReusable(t0, "4h", new Date(t0.getTime() + 59 * 60_000))).toBe(true);
    expect(isReusable(t0, "1day", new Date(t0.getTime() + 179 * 60_000))).toBe(true);
    expect(isReusable(t0, "1day", new Date(t0.getTime() + 181 * 60_000))).toBe(false);
  });
  it("no reutiliza un análisis con fecha futura", () => {
    expect(isReusable(new Date(t0.getTime() + 60_000), "1h", t0)).toBe(false);
  });
});

describe("esquema y prompt del sistema", () => {
  it("el esquema se convierte a salida estructurada y valida respuestas", () => {
    expect(zodOutputFormat(AnalysisSchema)).toBeTruthy();
    expect(AnalysisSchema.safeParse(output()).success).toBe(true);
    expect(AnalysisSchema.safeParse({ ...output(), bias: "comprar" }).success).toBe(false);
  });

  it("el prompt prohíbe órdenes y predicciones", () => {
    expect(ANALYSIS_SYSTEM_PROMPT).toContain("compra ahora");
    expect(ANALYSIS_SYSTEM_PROMPT).toContain("No predices el precio");
    expect(ANALYSIS_SYSTEM_PROMPT).toContain("asesor financiero");
  });
});
