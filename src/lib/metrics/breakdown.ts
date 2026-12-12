import { fromCents } from "./money";
import { closedTrades, netCents } from "./pnl";
import type { MetricTrade } from "./types";

export type Group = {
  key: string;
  count: number;
  wins: number;
  winRate: number; // 0 a 1
  net: number;
  avgNet: number;
};

// Agrupa las operaciones cerradas con la clave que devuelva keyOf.
// Ordena de mayor a menor resultado.
export function groupBy(
  trades: MetricTrade[],
  keyOf: (t: MetricTrade) => string
): Group[] {
  const buckets = new Map<string, number[]>();

  for (const t of closedTrades(trades)) {
    const key = keyOf(t);
    const list = buckets.get(key) ?? [];
    list.push(netCents(t) as number);
    buckets.set(key, list);
  }

  return [...buckets.entries()]
    .map(([key, nets]) => {
      const total = nets.reduce((acc, n) => acc + n, 0);
      const wins = nets.filter((n) => n > 0).length;
      return {
        key,
        count: nets.length,
        wins,
        winRate: wins / nets.length,
        net: fromCents(total),
        avgNet: fromCents(total / nets.length),
      };
    })
    .sort((a, b) => b.net - a.net);
}

// Sesión según la hora UTC de apertura (simplificada: Londres y Nueva York se
// solapan de 13 a 16 UTC, ese tramo se asigna a Nueva York).
export function sessionOf(date: Date): string {
  const hour = date.getUTCHours();
  if (hour < 7) return "Asia";
  if (hour < 13) return "Londres";
  if (hour < 21) return "Nueva York";
  return "Fuera de sesión";
}
