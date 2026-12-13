import type { Candle } from "./types";

// Todos devuelven un arreglo del mismo largo que la entrada; las posiciones sin
// datos suficientes valen null. Son funciones puras: mismos datos, mismo resultado.

// Media móvil exponencial, sembrada con la media simple de las primeras `period` velas.
export function ema(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = Array(values.length).fill(null);
  if (period < 1 || values.length < period) return out;

  const k = 2 / (period + 1);
  let prev = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[period - 1] = prev;
  for (let i = period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

function rsiFrom(avgGain: number, avgLoss: number): number {
  if (avgLoss === 0) return avgGain === 0 ? 50 : 100;
  return 100 - 100 / (1 + avgGain / avgLoss);
}

// RSI con suavizado de Wilder.
export function rsi(closes: number[], period = 14): (number | null)[] {
  const out: (number | null)[] = Array(closes.length).fill(null);
  if (period < 1 || closes.length <= period) return out;

  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const change = closes[i] - closes[i - 1];
    gain += Math.max(change, 0);
    loss += Math.max(-change, 0);
  }
  let avgGain = gain / period;
  let avgLoss = loss / period;
  out[period] = rsiFrom(avgGain, avgLoss);

  for (let i = period + 1; i < closes.length; i++) {
    const change = closes[i] - closes[i - 1];
    avgGain = (avgGain * (period - 1) + Math.max(change, 0)) / period;
    avgLoss = (avgLoss * (period - 1) + Math.max(-change, 0)) / period;
    out[i] = rsiFrom(avgGain, avgLoss);
  }
  return out;
}

// ATR (rango verdadero medio) con suavizado de Wilder: cuánto se mueve el precio por vela.
export function atr(candles: Candle[], period = 14): (number | null)[] {
  const out: (number | null)[] = Array(candles.length).fill(null);
  if (period < 1 || candles.length < period) return out;

  const tr = candles.map((c, i) => {
    if (i === 0) return c.high - c.low;
    const prevClose = candles[i - 1].close;
    return Math.max(c.high - c.low, Math.abs(c.high - prevClose), Math.abs(c.low - prevClose));
  });

  let prev = tr.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[period - 1] = prev;
  for (let i = period; i < candles.length; i++) {
    prev = (prev * (period - 1) + tr[i]) / period;
    out[i] = prev;
  }
  return out;
}

export type Swing = { index: number; time: Date; price: number; kind: "high" | "low" };

// Pivotes: un máximo (o mínimo) que supera a las `left` velas anteriores y a las
// `right` siguientes. Los últimos `right` huecos no se pueden confirmar todavía.
export function swingPoints(candles: Candle[], left = 3, right = 3): Swing[] {
  const swings: Swing[] = [];
  for (let i = left; i < candles.length - right; i++) {
    const { high, low, time } = candles[i];
    let isHigh = true;
    let isLow = true;

    for (let j = i - left; j < i; j++) {
      if (!(high > candles[j].high)) isHigh = false;
      if (!(low < candles[j].low)) isLow = false;
    }
    for (let j = i + 1; j <= i + right; j++) {
      if (!(high >= candles[j].high)) isHigh = false;
      if (!(low <= candles[j].low)) isLow = false;
    }

    if (isHigh) swings.push({ index: i, time, price: high, kind: "high" });
    if (isLow) swings.push({ index: i, time, price: low, kind: "low" });
  }
  return swings;
}
