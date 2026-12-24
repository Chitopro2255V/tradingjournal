import type { Candle } from "@/lib/market/types";
import { runBacktest, simulate } from "./engine";
import { computeSignals } from "./signals";
import type { BacktestConfig, BacktestTrade } from "./types";

// Parte inicial de los datos, para ajustar la estrategia. El resto sirve para comprobarla.
export const TRAIN_SHARE = 0.7;

export type Segment = { from: Date; to: Date; candles: number; trades: BacktestTrade[] };

// Prueba la misma estrategia en los dos tramos, cada uno por separado y desde cero.
export function splitBacktest(
  candles: Candle[],
  config: BacktestConfig
): { train: Segment; test: Segment } {
  const cut = Math.floor(candles.length * TRAIN_SHARE);
  if (cut < 1) throw new RangeError("No hay velas suficientes para dividir los datos.");

  // El tramo de comprobación calcula sus indicadores con toda la historia anterior (es
  // pasado, no futuro), pero solo opera desde el corte. Sin eso perdería sus primeras
  // señales mientras los indicadores se calientan.
  const testSignals = computeSignals(candles, config.strategy).map((signal, i) =>
    i >= cut - 1 ? signal : null
  );

  const segment = (from: number, to: number, trades: BacktestTrade[]): Segment => ({
    from: candles[from].time,
    to: candles[to - 1].time,
    candles: to - from,
    trades,
  });

  return {
    train: segment(0, cut, runBacktest(candles.slice(0, cut), config)),
    test: segment(cut, candles.length, simulate(candles, testSignals, config)),
  };
}
