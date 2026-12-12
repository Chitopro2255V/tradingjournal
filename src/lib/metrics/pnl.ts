import { fromCents, toCents } from "./money";
import type { MetricTrade } from "./types";

// Resultado neto en centavos = beneficio + comisión + swap.
// null si la operación no tiene beneficio registrado (por ejemplo, sigue abierta).
export function netCents(t: MetricTrade): number | null {
  if (t.profit === null) return null;
  return toCents(t.profit) + toCents(t.commission) + toCents(t.swap);
}

export function netPnl(t: MetricTrade): number | null {
  const cents = netCents(t);
  return cents === null ? null : fromCents(cents);
}

// Solo operaciones cerradas y con resultado, ordenadas por hora de cierre.
export function closedTrades(trades: MetricTrade[]): MetricTrade[] {
  return trades
    .filter((t) => t.closedAt !== null && t.profit !== null)
    .sort((a, b) => (a.closedAt as Date).getTime() - (b.closedAt as Date).getTime());
}

export type Summary = {
  count: number;
  wins: number;
  losses: number;
  breakeven: number;
  winRate: number | null; // 0 a 1
  netTotal: number;
  grossProfit: number;
  grossLoss: number; // en positivo
  profitFactor: number | null; // null si no hay pérdidas
  avgWin: number | null;
  avgLoss: number | null; // en positivo
  payoffRatio: number | null; // ganancia media / pérdida media
  expectancy: number | null; // resultado medio por operación
  bestTrade: number | null;
  worstTrade: number | null;
  maxConsecutiveLosses: number;
};

export function summarize(trades: MetricTrade[]): Summary {
  const nets = closedTrades(trades).map((t) => netCents(t) as number);
  const count = nets.length;

  if (count === 0) {
    return {
      count: 0, wins: 0, losses: 0, breakeven: 0, winRate: null,
      netTotal: 0, grossProfit: 0, grossLoss: 0, profitFactor: null,
      avgWin: null, avgLoss: null, payoffRatio: null, expectancy: null,
      bestTrade: null, worstTrade: null, maxConsecutiveLosses: 0,
    };
  }

  const sum = (xs: number[]) => xs.reduce((acc, x) => acc + x, 0);
  const winners = nets.filter((n) => n > 0);
  const losers = nets.filter((n) => n < 0);
  const grossProfit = sum(winners);
  const grossLoss = -sum(losers);

  let streak = 0;
  let maxConsecutiveLosses = 0;
  for (const n of nets) {
    streak = n < 0 ? streak + 1 : 0;
    maxConsecutiveLosses = Math.max(maxConsecutiveLosses, streak);
  }

  const avgWinCents = winners.length ? grossProfit / winners.length : null;
  const avgLossCents = losers.length ? grossLoss / losers.length : null;

  return {
    count,
    wins: winners.length,
    losses: losers.length,
    breakeven: count - winners.length - losers.length,
    winRate: winners.length / count,
    netTotal: fromCents(sum(nets)),
    grossProfit: fromCents(grossProfit),
    grossLoss: fromCents(grossLoss),
    profitFactor: grossLoss === 0 ? null : grossProfit / grossLoss,
    avgWin: avgWinCents === null ? null : fromCents(avgWinCents),
    avgLoss: avgLossCents === null ? null : fromCents(avgLossCents),
    payoffRatio:
      avgWinCents !== null && avgLossCents !== null ? avgWinCents / avgLossCents : null,
    expectancy: fromCents(sum(nets) / count),
    bestTrade: fromCents(Math.max(...nets)),
    worstTrade: fromCents(Math.min(...nets)),
    maxConsecutiveLosses,
  };
}
