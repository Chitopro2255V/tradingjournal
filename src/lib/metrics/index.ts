import { averageR } from "./rMultiple";
import { currentDrawdown, equityCurve, maxDrawdown } from "./drawdown";
import { summarize } from "./pnl";
import type { MetricTrade } from "./types";

export type { MetricTrade } from "./types";
export { groupBy, sessionOf } from "./breakdown";

// Todas las métricas del dashboard de una vez.
export function computeMetrics(trades: MetricTrade[]) {
  const curve = equityCurve(trades);
  return {
    summary: summarize(trades),
    r: averageR(trades),
    curve,
    maxDrawdown: maxDrawdown(curve),
    currentDrawdown: currentDrawdown(curve),
  };
}
