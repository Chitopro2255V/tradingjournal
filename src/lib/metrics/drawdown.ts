import { fromCents, toCents } from "./money";
import { closedTrades, netCents } from "./pnl";
import type { MetricTrade } from "./types";

export type EquityPoint = { tradeId: string; closedAt: Date; equity: number };

// Resultado acumulado operación por operación (por hora de cierre), partiendo de 0.
export function equityCurve(trades: MetricTrade[]): EquityPoint[] {
  let cumulative = 0;
  return closedTrades(trades).map((t) => {
    cumulative += netCents(t) as number;
    return { tradeId: t.id, closedAt: t.closedAt as Date, equity: fromCents(cumulative) };
  });
}

// Mayor caída desde un máximo hasta el mínimo posterior, en dinero.
// El punto de partida (0) cuenta como máximo inicial. No hay porcentaje porque el
// informe no trae el saldo inicial de la cuenta.
export function maxDrawdown(curve: EquityPoint[]): number {
  let peak = 0;
  let worst = 0;
  for (const point of curve) {
    const equity = toCents(String(point.equity));
    peak = Math.max(peak, equity);
    worst = Math.max(worst, peak - equity);
  }
  return fromCents(worst);
}

// Cuánto estás por debajo de tu último máximo ahora mismo.
export function currentDrawdown(curve: EquityPoint[]): number {
  if (curve.length === 0) return 0;
  let peak = 0;
  for (const point of curve) peak = Math.max(peak, toCents(String(point.equity)));
  const last = toCents(String(curve[curve.length - 1].equity));
  return fromCents(peak - last);
}
