import { ema, rsi } from "@/lib/market/indicators";
import type { Candle } from "@/lib/market/types";
import type { Signal, Strategy } from "./types";

function assertPeriod(name: string, value: number) {
  if (!Number.isInteger(value) || value < 1) {
    throw new RangeError(`${name} debe ser un entero mayor o igual a 1.`);
  }
}

function emaCross(closes: number[], fast: number, slow: number): Signal[] {
  assertPeriod("La EMA rápida", fast);
  assertPeriod("La EMA lenta", slow);
  if (fast >= slow) throw new RangeError("La EMA rápida debe ser menor que la lenta.");

  const fastEma = ema(closes, fast);
  const slowEma = ema(closes, slow);
  // Último lado conocido de la rápida respecto a la lenta. Si se tocan sin cruzarse
  // el lado no cambia, y por eso no hay señal.
  let side: Signal = null;

  return closes.map((_, i) => {
    const f = fastEma[i];
    const s = slowEma[i];
    if (f === null || s === null || f === s) return null;

    const now = f > s ? "BUY" : "SELL";
    const crossed = side !== null && now !== side;
    side = now;
    return crossed ? now : null;
  });
}

function rsiLevels(
  closes: number[],
  period: number,
  oversold: number,
  overbought: number
): Signal[] {
  assertPeriod("El periodo del RSI", period);
  if (!(oversold > 0 && oversold < overbought && overbought < 100)) {
    throw new RangeError("Los niveles del RSI deben cumplir 0 < sobreventa < sobrecompra < 100.");
  }

  const series = rsi(closes, period);
  return series.map((now, i) => {
    const before = i > 0 ? series[i - 1] : null;
    if (now === null || before === null) return null;
    if (before < oversold && now >= oversold) return "BUY";
    if (before > overbought && now <= overbought) return "SELL";
    return null;
  });
}

// La señal en la posición i usa solo las velas 0..i.
export function computeSignals(candles: Candle[], strategy: Strategy): Signal[] {
  const closes = candles.map((c) => c.close);
  switch (strategy.kind) {
    case "emaCross":
      return emaCross(closes, strategy.fast, strategy.slow);
    case "rsiLevels":
      return rsiLevels(closes, strategy.period, strategy.oversold, strategy.overbought);
  }
}
