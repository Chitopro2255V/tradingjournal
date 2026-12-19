import { describe, it, expect } from "vitest";
import { buildLiveContext, candlesSince, levelTouched, scenarioChecks, type AnalysisRef } from "../src/lib/ai/live-context";
import type { StoredAnalysis } from "../src/lib/ai/analysis-schema";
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
const lastTime = candles.at(-1)!.time;
const now = new Date(lastTime.getTime() + 20 * 60_000); // 20 minutos después de la última vela

describe("levelTouched", () => {
  it("un nivel por debajo del precio se toca cuando el mínimo llega a él", () => {
    expect(levelTouched(1.07, 1.08, 1.09, 1.065)).toBe(true);
    expect(levelTouched(1.07, 1.08, 1.09, 1.072)).toBe(false);
  });
  it("un nivel por encima del precio se toca cuando el máximo llega a él", () => {
    expect(levelTouched(1.09, 1.08, 1.0905, 1.07)).toBe(true);
    expect(levelTouched(1.09, 1.08, 1.0895, 1.07)).toBe(false);
  });
  it("tocar justo el nivel cuenta", () => {
    expect(levelTouched(1.07, 1.08, 1.09, 1.07)).toBe(true);
    expect(levelTouched(1.09, 1.08, 1.09, 1.07)).toBe(true);
  });
});

describe("candlesSince", () => {
  it("incluye la vela del momento indicado", () => {
    const since = candles[290].time;
    const after = candlesSince(candles, since);
    expect(after).toHaveLength(10);
    expect(after[0].time.getTime()).toBe(since.getTime());
  });
});

const stored: StoredAnalysis = {
  summary: "s",
  bias: "alcista",
  clarity: "media",
  keyLevels: [],
  scenarios: [
    { name: "Continuación", direction: "alcista", condition: "c", invalidationPrice: 1.04, targetPrice: 1.2, note: "" },
    { name: "Giro", direction: "bajista", condition: "c", invalidationPrice: 1.15, targetPrice: 1.0, note: "" },
    { name: "Rango", direction: "lateral", condition: "c", invalidationPrice: null, targetPrice: null, note: "" },
  ],
  riskNotes: [],
  caveats: [],
  stale: false,
};

describe("scenarioChecks", () => {
  const after = candles.slice(-5);
  const ref = after[0].close;
  const checks = scenarioChecks(stored, ref, after);

  it("marca como no tocados los niveles lejanos", () => {
    expect(checks[0].invalidation).toEqual({ price: 1.04, hit: false });
    expect(checks[0].target).toEqual({ price: 1.2, hit: false });
  });

  it("marca como tocado un nivel que el precio sí alcanzó", () => {
    const hit = scenarioChecks(
      { ...stored, scenarios: [{ ...stored.scenarios[0], invalidationPrice: ref - 0.00001 }] },
      ref,
      after
    );
    // el mínimo de las velas posteriores está por debajo del precio de referencia menos 0.00001
    expect(hit[0].invalidation.hit).toBe(true);
  });

  it("los escenarios sin niveles quedan sin evaluar", () => {
    expect(checks[2].invalidation).toEqual({ price: null, hit: null });
    expect(checks[2].target).toEqual({ price: null, hit: null });
  });

  it("sin velas posteriores no afirma nada", () => {
    const none = scenarioChecks(stored, ref, []);
    expect(none[0].invalidation.hit).toBeNull();
    expect(none[0].target.hit).toBeNull();
  });
});

const analysis: AnalysisRef = {
  createdAt: new Date(lastTime.getTime() - 5 * 3_600_000),
  lastCandleAt: candles[294].time,
  lastPrice: String(candles[294].close.toFixed(5)),
  atr: "0.00120",
  result: stored,
};

describe("buildLiveContext", () => {
  const live = buildLiveContext({ symbol: "EURUSD", interval: "1h", candles, technicals, stale: false, now, analysis: null });

  it("identifica el gráfico y cuándo se descargaron los datos", () => {
    expect(live).toContain("DATOS ACTUALES DEL MERCADO");
    expect(live).toContain("EUR/USD");
    expect(live).toContain("1 hora");
    expect(live).toContain("descargados al enviar este mensaje");
  });

  it("da el último precio con los decimales del par", () => {
    expect(live).toMatch(/Último precio: \d\.\d{5} /);
  });

  it("incluye las últimas 30 velas, no más", () => {
    const body = live.split("<velas>")[1].split("</velas>")[0].trim().split("\n");
    expect(body).toHaveLength(30);
    expect(live).toContain("Últimas 30 velas");
  });

  it("incluye los indicadores calculados", () => {
    for (const label of ["EMA 20", "RSI 14", "ATR 14", "Pivotes máximos recientes"]) expect(live).toContain(label);
  });

  it("sin análisis no inventa una comparación", () => {
    expect(live).not.toContain("COMPARACIÓN");
  });

  it("marca el mercado cerrado con las horas desde el último dato", () => {
    const stale = buildLiveContext({
      symbol: "EURUSD", interval: "1h", candles, technicals, stale: true,
      now: new Date(lastTime.getTime() + 30 * 3_600_000), analysis: null,
    });
    expect(stale).toContain("probablemente cerrado");
    expect(stale).toContain("30.0 horas");
  });

  it("usa 2 decimales para el oro", () => {
    const gold = candles.map((c) => ({ ...c, open: c.open * 2000, high: c.high * 2000, low: c.low * 2000, close: c.close * 2000 }));
    const text = buildLiveContext({ symbol: "XAUUSD", interval: "4h", candles: gold, technicals: summarizeTechnicals(gold), stale: false, now, analysis: null });
    expect(text).toMatch(/Último precio: \d{4}\.\d{2} /);
  });

  describe("con un análisis de referencia", () => {
    const withRef = buildLiveContext({ symbol: "EURUSD", interval: "1h", candles, technicals, stale: false, now, analysis });

    it("compara el precio de referencia con el actual", () => {
      expect(withRef).toContain("COMPARACIÓN CON EL ANÁLISIS DE REFERENCIA");
      // el análisis es 5 h anterior a la última vela y los datos se bajaron 20 min después: 5 h 20 min = 5.3 h
      expect(withRef).toContain("hace 5.3 horas");
      expect(withRef).toMatch(/Cambio: [+-]\d\.\d{5}/);
      expect(withRef).toContain("veces el ATR");
    });

    it("da el rango desde el análisis y avisa de que incluye la vela inicial", () => {
      expect(withRef).toContain("(incluida)");
      expect(withRef).toMatch(/máximo \d\.\d{5}, mínimo \d\.\d{5}/);
    });

    it("dice qué pasó con cada escenario", () => {
      expect(withRef).toContain("1) Continuación (alcista): anulación 1.04000: no tocada; zona de interés 1.20000: no alcanzada");
      expect(withRef).toContain("3) Rango (lateral): sin nivel de anulación; sin zona de interés");
    });

    it("si el análisis es más nuevo que los datos, lo dice", () => {
      const future = buildLiveContext({
        symbol: "EURUSD", interval: "1h", candles, technicals, stale: false, now,
        analysis: { ...analysis, lastCandleAt: new Date(lastTime.getTime() + 3_600_000) },
      });
      expect(future).toContain("No hay velas posteriores");
    });
  });
});
