import { describe, it, expect } from "vitest";
import { computeMetrics, groupBy, sessionOf } from "../src/lib/metrics";
import { rMultiple } from "../src/lib/metrics/rMultiple";
import { netPnl } from "../src/lib/metrics/pnl";
import type { MetricTrade } from "../src/lib/metrics";

// Mismas 7 operaciones del reporte de ejemplo de MT5.
function trade(p: Partial<MetricTrade> & { id: string }): MetricTrade {
  return {
    symbol: "EURUSD",
    side: "BUY",
    openedAt: new Date("2026-11-17T09:00:00Z"),
    closedAt: new Date("2026-11-17T15:00:00Z"),
    entryPrice: "1.00000",
    exitPrice: "1.00000",
    stopLoss: null,
    profit: "0.00",
    commission: "0.00",
    swap: "0.00",
    emotion: null,
    followedPlan: null,
    ...p,
  };
}

const sample: MetricTrade[] = [
  trade({ id: "1", side: "SELL", openedAt: new Date("2026-11-17T09:12:03Z"), closedAt: new Date("2026-11-17T15:40:10Z"), entryPrice: "1.15200", stopLoss: "1.15700", exitPrice: "1.14700", profit: "5.00", emotion: "CALM", followedPlan: true }),
  trade({ id: "2", side: "SELL", openedAt: new Date("2026-11-19T10:05:44Z"), closedAt: new Date("2026-11-19T13:22:09Z"), entryPrice: "1.14980", stopLoss: "1.15180", exitPrice: "1.15180", profit: "-2.00", swap: "-0.12", emotion: "ANXIOUS", followedPlan: false }),
  trade({ id: "3", symbol: "XAUUSD", side: "BUY", openedAt: new Date("2026-11-20T08:30:00Z"), closedAt: new Date("2026-11-20T16:45:31Z"), entryPrice: "2654.32", stopLoss: "2649.00", exitPrice: "2649.00", profit: "-5.32", emotion: "FOMO", followedPlan: false }),
  trade({ id: "4", symbol: "XAUUSD", side: "SELL", openedAt: new Date("2026-11-24T21:15:12Z"), closedAt: new Date("2026-11-25T02:10:55Z"), entryPrice: "2701.50", stopLoss: null, exitPrice: "2695.10", profit: "12.80", commission: "-0.14", swap: "-0.45", emotion: "CALM", followedPlan: true }),
  trade({ id: "5", side: "BUY", openedAt: new Date("2026-12-01T11:00:20Z"), closedAt: new Date("2026-12-01T18:12:00Z"), entryPrice: "1.08120", stopLoss: "1.07900", exitPrice: "1.08700", profit: "29.00", commission: "-0.35", emotion: "CALM", followedPlan: true }),
  trade({ id: "6", side: "BUY", openedAt: new Date("2026-12-03T14:22:41Z"), closedAt: new Date("2026-12-03T19:03:15Z"), entryPrice: "1.08550", stopLoss: "1.08350", exitPrice: "1.08350", profit: "-2.00", swap: "-0.05", emotion: null, followedPlan: null }),
  trade({ id: "7", symbol: "XAUUSD", side: "SELL", openedAt: new Date("2026-12-08T09:45:09Z"), closedAt: new Date("2026-12-08T20:30:44Z"), entryPrice: "2688.10", stopLoss: "2700.00", exitPrice: "2670.00", profit: "18.10", swap: "-0.22", emotion: "CALM", followedPlan: true }),
];

describe("resultado neto", () => {
  it("suma beneficio, comisión y swap", () => {
    expect(netPnl(sample[3])).toBe(12.21);
    expect(netPnl(sample[4])).toBe(28.65);
  });

  it("no tiene resultado si no hay beneficio registrado", () => {
    expect(netPnl(trade({ id: "x", profit: null }))).toBeNull();
  });

  it("suma centavos sin errores de coma flotante", () => {
    const t = trade({ id: "y", profit: "0.10", commission: "0.20", swap: "0.00" });
    expect(netPnl(t)).toBe(0.3);
  });
});

describe("resumen", () => {
  const { summary } = computeMetrics(sample);

  it("cuenta ganadoras, perdedoras y win rate", () => {
    expect(summary.count).toBe(7);
    expect(summary.wins).toBe(4);
    expect(summary.losses).toBe(3);
    expect(summary.breakeven).toBe(0);
    expect(summary.winRate).toBeCloseTo(4 / 7, 10);
  });

  it("calcula el neto total y la expectativa por operación", () => {
    expect(summary.netTotal).toBe(54.25);
    expect(summary.expectancy).toBe(7.75);
  });

  it("calcula profit factor, ganancia y pérdida media", () => {
    expect(summary.grossProfit).toBe(63.74);
    expect(summary.grossLoss).toBe(9.49);
    expect(summary.profitFactor).toBeCloseTo(63.74 / 9.49, 10);
    expect(summary.avgWin).toBeCloseTo(15.935, 10);
    expect(summary.avgLoss).toBeCloseTo(9.49 / 3, 10);
    expect(summary.payoffRatio).toBeCloseTo(15.935 / (9.49 / 3), 10);
  });

  it("encuentra la mejor, la peor y la racha perdedora", () => {
    expect(summary.bestTrade).toBe(28.65);
    expect(summary.worstTrade).toBe(-5.32);
    expect(summary.maxConsecutiveLosses).toBe(2);
  });

  it("sin operaciones devuelve ceros y nulos, sin NaN", () => {
    const empty = computeMetrics([]);
    expect(empty.summary.count).toBe(0);
    expect(empty.summary.winRate).toBeNull();
    expect(empty.summary.profitFactor).toBeNull();
    expect(empty.maxDrawdown).toBe(0);
  });

  it("profit factor es nulo si no hubo pérdidas", () => {
    const onlyWins = [trade({ id: "a", profit: "5.00" }), trade({ id: "b", profit: "3.00" })];
    expect(computeMetrics(onlyWins).summary.profitFactor).toBeNull();
  });

  it("ignora operaciones abiertas", () => {
    const withOpen = [...sample, trade({ id: "open", closedAt: null, profit: null })];
    expect(computeMetrics(withOpen).summary.count).toBe(7);
  });
});

describe("múltiplo R", () => {
  it("compra y venta con stop: ganadora y perdedora", () => {
    expect(rMultiple(sample[0])).toBeCloseTo(1, 10); // venta, +1R
    expect(rMultiple(sample[1])).toBeCloseTo(-1, 10); // venta, perdió el stop
    expect(rMultiple(sample[4])).toBeCloseTo(0.0058 / 0.0022, 8); // compra, +2.64R
    expect(rMultiple(sample[6])).toBeCloseTo(18.1 / 11.9, 8); // venta de oro
  });

  it("sin stop no hay R", () => {
    expect(rMultiple(sample[3])).toBeNull();
  });

  it("si el stop quedó del lado de la ganancia no hay riesgo medible", () => {
    const trailed = trade({ id: "t", side: "BUY", entryPrice: "1.10000", stopLoss: "1.10500", exitPrice: "1.10500" });
    expect(rMultiple(trailed)).toBeNull();
  });

  it("promedia solo las operaciones con stop", () => {
    const { r } = computeMetrics(sample);
    expect(r.count).toBe(6);
    expect(r.average).toBeCloseTo((1 - 1 - 1 + 0.0058 / 0.0022 - 1 + 18.1 / 11.9) / 6, 8);
  });
});

describe("curva de resultado y drawdown", () => {
  const m = computeMetrics(sample);

  it("acumula por hora de cierre", () => {
    expect(m.curve.map((p) => p.equity)).toEqual([5, 2.88, -2.44, 9.77, 38.42, 36.37, 54.25]);
  });

  it("el drawdown máximo es la mayor caída desde un máximo", () => {
    expect(m.maxDrawdown).toBe(7.44); // de +5.00 a -2.44
  });

  it("el drawdown actual mide la distancia al último máximo", () => {
    expect(m.currentDrawdown).toBe(0); // la última operación es nuevo máximo
  });

  it("si desde el inicio solo pierdes, el máximo inicial es 0", () => {
    const losing = [
      trade({ id: "l1", profit: "-3.00", closedAt: new Date("2026-11-01T10:00:00Z") }),
      trade({ id: "l2", profit: "-2.00", closedAt: new Date("2026-11-02T10:00:00Z") }),
    ];
    expect(computeMetrics(losing).maxDrawdown).toBe(5);
  });
});

describe("desglose", () => {
  it("por par: suma de grupos igual al neto total", () => {
    const groups = groupBy(sample, (t) => t.symbol);
    const eur = groups.find((g) => g.key === "EURUSD")!;
    const xau = groups.find((g) => g.key === "XAUUSD")!;
    expect(eur).toMatchObject({ count: 4, net: 29.48 });
    expect(xau).toMatchObject({ count: 3, net: 24.77 });
    expect(eur.net + xau.net).toBeCloseTo(54.25, 10);
  });

  it("por seguir el plan: mide el costo de saltárselo", () => {
    const groups = groupBy(sample, (t) =>
      t.followedPlan === null ? "Sin evaluar" : t.followedPlan ? "Sí" : "No"
    );
    expect(groups.find((g) => g.key === "Sí")).toMatchObject({ count: 4, net: 63.74 });
    expect(groups.find((g) => g.key === "No")).toMatchObject({ count: 2, net: -7.44 });
  });

  it("ordena de mayor a menor resultado", () => {
    const groups = groupBy(sample, (t) => t.symbol);
    expect(groups[0].key).toBe("EURUSD");
  });
});

describe("sesión", () => {
  it("clasifica por la hora UTC de apertura", () => {
    expect(sessionOf(new Date("2026-11-17T03:00:00Z"))).toBe("Asia");
    expect(sessionOf(new Date("2026-11-17T09:12:03Z"))).toBe("Londres");
    expect(sessionOf(new Date("2026-12-03T14:22:41Z"))).toBe("Nueva York");
    expect(sessionOf(new Date("2026-11-24T21:15:12Z"))).toBe("Fuera de sesión");
  });
});
