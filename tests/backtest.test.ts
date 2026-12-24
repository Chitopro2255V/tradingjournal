import { describe, it, expect } from "vitest";
import { runBacktest, type BacktestConfig } from "../src/lib/backtest";
import { simulate } from "../src/lib/backtest/engine";
import { computeSignals } from "../src/lib/backtest/signals";
import type { ExecutionConfig, Signal, Strategy } from "../src/lib/backtest/types";
import type { Candle } from "../src/lib/market/types";
import { computeMetrics } from "../src/lib/metrics";

const at = (i: number) => new Date(Date.UTC(2026, 0, 1, i));

// Velas escritas a mano: [apertura, máximo, mínimo, cierre].
function candlesOf(rows: [number, number, number, number][]): Candle[] {
  return rows.map(([open, high, low, close], i) => ({ time: at(i), open, high, low, close }));
}
const fromCloses = (closes: number[]) => candlesOf(closes.map((c) => [c, c, c, c]));

// Vela de la señal: rango de 0.0010, así que ATR(1) = 0.0010.
const SIGNAL_BAR: [number, number, number, number] = [1.1, 1.1005, 1.0995, 1.1];

// Con entrada en 1.1000: compra con stop 1.0990 y take 1.1020; venta con 1.1010 y 1.0980.
const base: ExecutionConfig = {
  symbol: "EURUSD",
  volume: 1,
  atrPeriod: 1,
  stopAtr: 1,
  takeAtr: 2,
  spread: 0,
  commissionPerLot: 0,
};

// Da una señal en la primera vela y simula las siguientes.
function play(
  signal: Signal,
  rows: [number, number, number, number][],
  config: Partial<ExecutionConfig> = {}
) {
  const candles = candlesOf([SIGNAL_BAR, ...rows]);
  const signals: Signal[] = candles.map((_, i) => (i === 0 ? signal : null));
  return simulate(candles, signals, { ...base, ...config });
}

// Recorrido determinista con ondas de distinto periodo, para probar estrategias completas.
function wave(n: number): Candle[] {
  const price = (i: number) => 1.1 + 0.01 * Math.sin(i / 9) + 0.004 * Math.sin(i / 2.3);
  return Array.from({ length: n }, (_, i) => {
    const open = price(i);
    const close = price(i + 1);
    return {
      time: at(i),
      open,
      high: Math.max(open, close) + 0.0006,
      low: Math.min(open, close) - 0.0006,
      close,
    };
  });
}

const strategies: Strategy[] = [
  { kind: "emaCross", fast: 5, slow: 15 },
  { kind: "rsiLevels", period: 7, oversold: 30, overbought: 70 },
];
const full = (strategy: Strategy): BacktestConfig => ({
  ...base,
  strategy,
  atrPeriod: 14,
  spread: 0.0001,
  commissionPerLot: 7,
});

describe("señales", () => {
  it("cruce de EMAs: avisa solo en la vela del cruce", () => {
    const candles = fromCloses([10, 9, 8, 7, 12, 13, 14, 6, 5]);
    // Con periodo 1 la EMA rápida es el propio cierre.
    expect(computeSignals(candles, { kind: "emaCross", fast: 1, slow: 3 })).toEqual([
      null, null, null, null, "BUY", null, null, "SELL", null,
    ]);
  });

  it("cruce de EMAs: tocarse sin cruzar no es señal", () => {
    // EMA(2) y EMA(1): la tercera vela las iguala y la cuarta sigue del mismo lado.
    const candles = fromCloses([1, 3, 2, 5]);
    expect(computeSignals(candles, { kind: "emaCross", fast: 1, slow: 2 })).toEqual([
      null, null, null, null,
    ]);
  });

  it("RSI: compra al salir de sobreventa y vende al salir de sobrecompra", () => {
    // RSI(2): null, null, 0, 0, 75, 90, 30
    const candles = fromCloses([10, 9, 8, 7, 8.5, 10, 7]);
    const signals = computeSignals(candles, {
      kind: "rsiLevels", period: 2, oversold: 30, overbought: 80,
    });
    expect(signals).toEqual([null, null, null, null, "BUY", null, "SELL"]);
  });

  it("rechaza parámetros imposibles", () => {
    const candles = wave(50);
    expect(() => computeSignals(candles, { kind: "emaCross", fast: 20, slow: 10 })).toThrow(RangeError);
    expect(() => computeSignals(candles, { kind: "emaCross", fast: 2.5, slow: 10 })).toThrow(RangeError);
    expect(() =>
      computeSignals(candles, { kind: "rsiLevels", period: 14, oversold: 70, overbought: 30 })
    ).toThrow(RangeError);
  });
});

describe("ejecución", () => {
  it("entra en la apertura de la vela siguiente, no al cierre de la señal", () => {
    const [t] = play("BUY", [[1.1003, 1.1004, 1.1002, 1.1003]]);
    expect(t).toMatchObject({
      openedAt: at(1), entryPrice: "1.10030", stopLoss: "1.09930", takeProfit: "1.10230",
    });
  });

  it("compra que llega al take profit", () => {
    const [t] = play("BUY", [
      [1.1, 1.1005, 1.0995, 1.1],
      [1.1, 1.1025, 1.0995, 1.102],
    ]);
    expect(t).toMatchObject({
      side: "BUY", exitReason: "take", exitPrice: "1.10200", profit: "200.00", closedAt: at(2),
    });
  });

  it("venta que llega al take profit", () => {
    const [t] = play("SELL", [[1.1, 1.1005, 1.0975, 1.098]]);
    expect(t).toMatchObject({ side: "SELL", exitReason: "take", exitPrice: "1.09800", profit: "200.00" });
  });

  it("si una vela toca stop y take profit, cuenta el stop", () => {
    const bar: [number, number, number, number] = [1.1, 1.103, 1.097, 1.1];
    expect(play("BUY", [bar])[0]).toMatchObject({ exitReason: "stop", profit: "-100.00" });
    expect(play("SELL", [bar])[0]).toMatchObject({ exitReason: "stop", profit: "-100.00" });
  });

  it("si abre más allá del stop, sale a la apertura y pierde más de lo previsto", () => {
    const quiet: [number, number, number, number] = [1.1, 1.1005, 1.0995, 1.1];
    expect(play("BUY", [quiet, [1.097, 1.103, 1.096, 1.1]])[0]).toMatchObject({
      exitReason: "stopGap", exitPrice: "1.09700", profit: "-300.00",
    });
    expect(play("SELL", [quiet, [1.103, 1.104, 1.097, 1.1]])[0]).toMatchObject({
      exitReason: "stopGap", exitPrice: "1.10300", profit: "-300.00",
    });
  });

  it("si abre más allá del take profit, no regala un precio mejor", () => {
    const quiet: [number, number, number, number] = [1.1, 1.1005, 1.0995, 1.1];
    expect(play("BUY", [quiet, [1.105, 1.106, 1.104, 1.105]])[0]).toMatchObject({
      exitReason: "take", exitPrice: "1.10200",
    });
  });

  it("una sola posición: ignora señales mientras hay una abierta", () => {
    const quiet: [number, number, number, number] = [1.1, 1.1005, 1.0995, 1.1];
    const candles = candlesOf([SIGNAL_BAR, quiet, quiet, [1.1, 1.103, 1.0995, 1.102], quiet, quiet]);
    const trades = simulate(candles, ["BUY", "SELL", "BUY", "SELL", null, null], base);
    // La venta de la vela 1 y la compra de la 2 se ignoran; la de la 3 llega tras el cierre.
    expect(trades.map((t) => [t.side, t.openedAt])).toEqual([["BUY", at(1)], ["SELL", at(4)]]);
  });

  it("una posición sin cerrar se devuelve abierta y no entra en las métricas", () => {
    const trades = play("BUY", [[1.1, 1.1005, 1.0995, 1.1]]);
    expect(trades[0]).toMatchObject({ closedAt: null, exitPrice: null, profit: null, exitReason: null });
    expect(computeMetrics(trades).summary.count).toBe(0);
  });

  it("no opera con señal en la última vela ni sin volatilidad", () => {
    expect(play("BUY", [])).toEqual([]);
    expect(simulate(fromCloses([1.1, 1.1, 1.1]), ["BUY", null, null], base)).toEqual([]);
  });
});

describe("costos", () => {
  it("la compra paga el spread al entrar", () => {
    // Entra al ask 1.1002: stop 1.0992 y take 1.1022, medidos en bid.
    const [t] = play("BUY", [[1.1, 1.1025, 1.0995, 1.102]], { spread: 0.0002 });
    expect(t).toMatchObject({ entryPrice: "1.10020", exitPrice: "1.10220", exitReason: "take" });
    // La misma vela sin llegar a 1.1022 no cierra: el spread aleja el objetivo.
    const [open] = play("BUY", [[1.1, 1.1021, 1.0995, 1.102]], { spread: 0.0002 });
    expect(open.exitReason).toBeNull();
  });

  it("la venta paga el spread al salir: el ask toca el stop antes que la vela", () => {
    const bar: [number, number, number, number] = [1.1, 1.1008, 1.0995, 1.1];
    expect(play("SELL", [bar])[0].exitReason).toBeNull();
    expect(play("SELL", [bar], { spread: 0.0002 })[0]).toMatchObject({
      exitReason: "stop", exitPrice: "1.10100",
    });
  });

  it("la comisión sale en negativo, proporcional a los lotes, y resta del neto", () => {
    const [t] = play("BUY", [[1.1, 1.1025, 1.0995, 1.102]], { volume: 0.1, commissionPerLot: 7 });
    expect(t).toMatchObject({ profit: "20.00", commission: "-0.70" });
    expect(computeMetrics([t]).summary.netTotal).toBe(19.3);
  });

  it("usa el tamaño de contrato y los decimales del oro", () => {
    const candles = candlesOf([[2650, 2655, 2645, 2650], [2650, 2671, 2649, 2670]]);
    const [t] = simulate(candles, ["BUY", null], { ...base, symbol: "XAUUSD" });
    // 20 dólares por onza x 100 onzas
    expect(t).toMatchObject({ entryPrice: "2650.00", exitPrice: "2670.00", profit: "2000.00" });
  });

  it("rechaza costos negativos, tamaños nulos y velas desordenadas", () => {
    const bar: [number, number, number, number] = [1.1, 1.1005, 1.0995, 1.1];
    expect(() => play("BUY", [bar], { spread: -0.0001 })).toThrow(RangeError);
    expect(() => play("BUY", [bar], { commissionPerLot: NaN })).toThrow(RangeError);
    expect(() => play("BUY", [bar], { volume: 0 })).toThrow(RangeError);
    expect(() => simulate(wave(10).reverse(), Array(10).fill(null), base)).toThrow(RangeError);
  });
});

describe.each(strategies)("backtest completo: $kind", (strategy) => {
  const candles = wave(400);
  const config = full(strategy);
  const trades = runBacktest(candles, config);

  it("genera compras y ventas, sin solaparse", () => {
    expect(new Set(trades.map((t) => t.side))).toEqual(new Set(["BUY", "SELL"]));
    for (let i = 1; i < trades.length; i++) {
      const previousClose = trades[i - 1].closedAt as Date;
      expect(trades[i].openedAt.getTime()).toBeGreaterThan(previousClose.getTime());
    }
  });

  it("no usa datos futuros: cortar la historia no cambia lo ya ocurrido", () => {
    for (let n = 20; n < candles.length; n += 7) {
      const cut = candles[n - 1].time.getTime();
      const partial = runBacktest(candles.slice(0, n), config);
      const known = trades.filter((t) => t.openedAt.getTime() <= cut);

      expect(partial.length).toBe(known.length);
      partial.forEach((t, i) => {
        const closedByCut = known[i].closedAt !== null && known[i].closedAt!.getTime() <= cut;
        if (closedByCut) expect(t).toEqual(known[i]);
        else expect(t).toMatchObject({ entryPrice: known[i].entryPrice, closedAt: null });
      });
    }
  });

  it("computeMetrics acepta el resultado y cuadra con la suma de las operaciones", () => {
    const { summary, curve, r } = computeMetrics(trades);
    const closed = trades.filter((t) => t.closedAt !== null);
    const net = closed.reduce((sum, t) => sum + Number(t.profit) + Number(t.commission), 0);
    expect(summary.count).toBe(closed.length);
    expect(curve).toHaveLength(closed.length);
    expect(r.count).toBe(closed.length);
    expect(summary.netTotal).toBeCloseTo(net, 6);
  });

  it("mismos datos, mismo resultado, y más costos nunca mejoran la misma operación", () => {
    expect(runBacktest(candles, config)).toEqual(trades);
    const free = runBacktest(candles, { ...config, commissionPerLot: 0 });
    expect(computeMetrics(free).summary.netTotal).toBeGreaterThan(
      computeMetrics(trades).summary.netTotal
    );
  });
});
