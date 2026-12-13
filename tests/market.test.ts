import { describe, it, expect } from "vitest";
import { atr, ema, rsi, swingPoints } from "../src/lib/market/indicators";
import { MIN_CANDLES, summarizeTechnicals } from "../src/lib/market/technicals";
import { isStale, parseTimeSeries, MarketDataError } from "../src/lib/market/twelvedata";
import type { Candle } from "../src/lib/market/types";

// Mismo generador determinista que se usó en Python para calcular los valores de referencia.
function gen(n: number): Candle[] {
  const out: Candle[] = [];
  let prev = 100;
  for (let i = 0; i < n; i++) {
    const close = 100 + 5 * Math.sin(i / 5) + i * 0.05;
    const open = prev;
    out.push({
      time: new Date(Date.UTC(2026, 0, 1, i)),
      open,
      high: Math.max(open, close) + 0.8 + 0.1 * Math.cos(i),
      low: Math.min(open, close) - 0.7 - 0.1 * Math.sin(i),
      close,
    });
    prev = close;
  }
  return out;
}

const candles = gen(300);
const closes = candles.map((c) => c.close);
const lastOf = (xs: (number | null)[]) => xs[xs.length - 1] as number;

describe("indicadores contra una implementación independiente (Python)", () => {
  it("EMA 20, 50 y 200", () => {
    expect(lastOf(ema(closes, 20))).toBeCloseTo(116.2289136670909, 8);
    expect(lastOf(ema(closes, 50))).toBeCloseTo(114.62730234394078, 8);
    expect(lastOf(ema(closes, 200))).toBeCloseTo(110.23185621093823, 8);
  });

  it("la EMA se siembra con la media simple de las primeras velas", () => {
    const e = ema(closes, 20);
    expect(e[18]).toBeNull();
    expect(e[19]).toBeCloseTo(102.62976005840581, 8);
  });

  it("RSI 14 de Wilder", () => {
    const r = rsi(closes, 14);
    expect(r[13]).toBeNull();
    expect(r[14]).toBeCloseTo(64.10164166158377, 8);
    expect(lastOf(r)).toBeCloseTo(41.95940949241376, 8);
  });

  it("ATR 14 de Wilder", () => {
    const a = atr(candles, 14);
    expect(a[12]).toBeNull();
    expect(a[13]).toBeCloseTo(2.0522525906306126, 8);
    expect(lastOf(a)).toBeCloseTo(2.151237004327236, 8);
  });

  it("pivotes: misma cantidad y mismos puntos que la referencia", () => {
    const s = swingPoints(candles, 3, 3);
    expect(s).toHaveLength(19);
    expect(s[0]).toMatchObject({ kind: "high", index: 8 });
    expect(s[0].price).toBeCloseTo(106.1833180118, 8);
    expect(s[1]).toMatchObject({ kind: "low", index: 25 });
    expect(s[s.length - 1]).toMatchObject({ kind: "high", index: 290 });
    expect(s[s.length - 1].price).toBeCloseTo(120.3206061331, 8);
  });

  it("sin datos suficientes devuelven null, no números inventados", () => {
    expect(ema([1, 2, 3], 20).every((v) => v === null)).toBe(true);
    expect(rsi([1, 2, 3], 14).every((v) => v === null)).toBe(true);
    expect(atr(candles.slice(0, 5), 14).every((v) => v === null)).toBe(true);
  });

  it("RSI: solo subidas da 100, y sin cambios da 50", () => {
    expect(lastOf(rsi(Array.from({ length: 30 }, (_, i) => 100 + i), 14))).toBe(100);
    expect(lastOf(rsi(Array(30).fill(100), 14))).toBe(50);
  });
});

describe("resumen técnico", () => {
  const t = summarizeTechnicals(candles);

  it("relaciona el cierre con cada media", () => {
    // El último cierre (≈114.41) está bajo EMA20 y EMA50, y sobre la EMA200.
    expect(t.closeVsEma20).toBe("abajo");
    expect(t.closeVsEma50).toBe("abajo");
    expect(t.closeVsEma200).toBe("arriba");
    expect(t.ema20VsEma50).toBe("arriba");
  });

  it("incluye RSI, ATR y su porcentaje", () => {
    expect(t.rsi14).toBeCloseTo(41.95940949241376, 8);
    expect(t.atr14).toBeCloseTo(2.151237004327236, 8);
    expect(t.atrPct).toBeCloseTo((2.151237004327236 / t.lastClose) * 100, 8);
  });

  it("devuelve los 4 pivotes más recientes de cada tipo, en orden", () => {
    expect(t.swingHighs.length).toBeLessThanOrEqual(4);
    expect(t.swingHighs.at(-1)?.index).toBe(290);
    const idx = t.swingLows.map((s) => s.index);
    expect([...idx].sort((a, b) => a - b)).toEqual(idx);
  });

  it("el rango de 50 velas contiene el último cierre", () => {
    expect(t.rangeHigh50).toBeGreaterThanOrEqual(t.lastClose);
    expect(t.rangeLow50).toBeLessThanOrEqual(t.lastClose);
  });

  it("rechaza datos insuficientes", () => {
    expect(() => summarizeTechnicals(candles.slice(0, MIN_CANDLES - 1))).toThrow();
  });

  it("con menos de 200 velas la EMA 200 queda en s/d, no inventada", () => {
    const small = summarizeTechnicals(candles.slice(0, 120));
    expect(small.ema200).toBeNull();
    expect(small.closeVsEma200).toBeNull();
    expect(small.ema50).not.toBeNull();
  });
});

function apiValues(cs: Candle[], dateOnly = false) {
  return [...cs].reverse().map((c) => ({
    datetime: dateOnly
      ? c.time.toISOString().slice(0, 10)
      : c.time.toISOString().slice(0, 19).replace("T", " "),
    open: String(c.open),
    high: String(c.high),
    low: String(c.low),
    close: String(c.close),
  }));
}

describe("parseTimeSeries (respuesta de Twelve Data)", () => {
  it("ordena de la más vieja a la más nueva y convierte a números UTC", () => {
    const parsed = parseTimeSeries({ status: "ok", values: apiValues(candles.slice(0, 80)) });
    expect(parsed).toHaveLength(80);
    expect(parsed[0].time.getTime()).toBeLessThan(parsed[79].time.getTime());
    expect(parsed[0].time.toISOString()).toBe("2026-01-01T00:00:00.000Z");
    expect(parsed[0].close).toBeCloseTo(candles[0].close, 10);
  });

  it("acepta fechas diarias sin hora", () => {
    const daily = Array.from({ length: 70 }, (_, i) => ({
      ...candles[i],
      time: new Date(Date.UTC(2026, 0, 1 + i)),
    }));
    const parsed = parseTimeSeries({ values: apiValues(daily, true) });
    expect(parsed[0].time.toISOString()).toBe("2026-01-01T00:00:00.000Z");
  });

  it("descarta velas inválidas sin fallar por una sola", () => {
    const values = apiValues(candles.slice(0, 80));
    values[3] = { ...values[3], close: "abc" };
    values[5] = { ...values[5], high: "1", low: "2" }; // máximo menor que el mínimo
    expect(parseTimeSeries({ values })).toHaveLength(78);
  });

  it("traduce los errores del proveedor a mensajes claros", () => {
    const rate = () => parseTimeSeries({ status: "error", code: 429, message: "x" });
    expect(rate).toThrow(MarketDataError);
    expect(rate).toThrow(/límite/);
    expect(() => parseTimeSeries({ status: "error", code: 401, message: "x" })).toThrow(/clave/);
    expect(() => parseTimeSeries({ status: "error", code: 400, message: "symbol missing" })).toThrow(/symbol missing/);
  });

  it("falla con claridad si hay pocas velas o el formato es otro", () => {
    expect(() => parseTimeSeries({ values: apiValues(candles.slice(0, 10)) })).toThrow(/pocas velas/);
    expect(() => parseTimeSeries({ algo: "raro" })).toThrow(/formato/);
    expect(() => parseTimeSeries(null)).toThrow(MarketDataError);
  });
});

describe("mercado cerrado", () => {
  const friday = new Date("2026-12-11T20:00:00Z");
  it("detecta el fin de semana según la temporalidad", () => {
    const sunday = new Date("2026-12-13T12:00:00Z");
    expect(isStale(friday, "1h", sunday)).toBe(true);
    expect(isStale(friday, "4h", sunday)).toBe(true);
    expect(isStale(new Date("2026-12-11T00:00:00Z"), "1day", sunday)).toBe(true);
  });

  it("entre semana no marca como cerrado", () => {
    const tuesday = new Date("2026-12-15T10:30:00Z");
    expect(isStale(new Date("2026-12-15T10:00:00Z"), "1h", tuesday)).toBe(false);
    expect(isStale(new Date("2026-12-15T08:00:00Z"), "4h", tuesday)).toBe(false);
    expect(isStale(new Date("2026-12-15T00:00:00Z"), "1day", tuesday)).toBe(false);
  });
});
