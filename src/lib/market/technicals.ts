import { atr, ema, rsi, swingPoints, type Swing } from "./indicators";
import type { Candle } from "./types";

export type Side = "arriba" | "abajo";

export type Technicals = {
  lastClose: number;
  lastTime: Date;
  ema20: number | null;
  ema50: number | null;
  ema200: number | null;
  closeVsEma20: Side | null;
  closeVsEma50: Side | null;
  closeVsEma200: Side | null;
  ema20VsEma50: Side | null;
  ema50SlopePct: number | null; // variación % de la EMA50 en las últimas 10 velas
  rsi14: number | null;
  atr14: number | null;
  atrPct: number | null; // ATR como % del precio
  change24Pct: number | null; // variación % en las últimas 24 velas
  rangeHigh50: number;
  rangeLow50: number;
  swingHighs: Swing[]; // los 4 más recientes
  swingLows: Swing[];
};

const last = <T>(xs: T[]): T => xs[xs.length - 1];
const side = (a: number | null, b: number | null): Side | null =>
  a === null || b === null ? null : a > b ? "arriba" : "abajo";

export const MIN_CANDLES = 60;

// Datos calculados por código. La IA los usa como hechos y no los recalcula.
export function summarizeTechnicals(candles: Candle[]): Technicals {
  if (candles.length < MIN_CANDLES) {
    throw new Error(`Se necesitan al menos ${MIN_CANDLES} velas (hay ${candles.length}).`);
  }

  const closes = candles.map((c) => c.close);
  const e20 = ema(closes, 20);
  const e50 = ema(closes, 50);
  const e200 = ema(closes, 200);
  const rsiSeries = rsi(closes, 14);
  const atrSeries = atr(candles, 14);

  const lastClose = last(closes);
  const ema20 = last(e20);
  const ema50 = last(e50);
  const ema200 = last(e200);
  const atr14 = last(atrSeries);

  const ema50Before = e50[e50.length - 11] ?? null;
  const ema50SlopePct =
    ema50 !== null && ema50Before !== null && ema50Before !== 0
      ? ((ema50 - ema50Before) / ema50Before) * 100
      : null;

  const close24Before = closes[closes.length - 25];
  const change24Pct =
    close24Before !== undefined && close24Before !== 0
      ? ((lastClose - close24Before) / close24Before) * 100
      : null;

  const recent = candles.slice(-50);
  const swings = swingPoints(candles, 3, 3);

  return {
    lastClose,
    lastTime: last(candles).time,
    ema20,
    ema50,
    ema200,
    closeVsEma20: side(lastClose, ema20),
    closeVsEma50: side(lastClose, ema50),
    closeVsEma200: side(lastClose, ema200),
    ema20VsEma50: side(ema20, ema50),
    ema50SlopePct,
    rsi14: last(rsiSeries),
    atr14,
    atrPct: atr14 !== null ? (atr14 / lastClose) * 100 : null,
    change24Pct,
    rangeHigh50: Math.max(...recent.map((c) => c.high)),
    rangeLow50: Math.min(...recent.map((c) => c.low)),
    swingHighs: swings.filter((s) => s.kind === "high").slice(-4),
    swingLows: swings.filter((s) => s.kind === "low").slice(-4),
  };
}
