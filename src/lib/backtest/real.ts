import type { SymbolId } from "@/lib/market/types";
import { closedTrades } from "@/lib/metrics/pnl";
import type { MetricTrade } from "@/lib/metrics/types";

export type RealComparison = {
  trades: MetricTrade[]; // cerradas y del mismo par que la simulación
  from: Date | null; // primera apertura
  to: Date | null; // último cierre
  otherSymbols: number; // cerradas del setup en otros pares, que no se comparan
};

// Los brokers añaden sufijos al par ("EURUSD.m", "XAUUSDc"), y siguen siendo el mismo.
const isSamePair = (symbol: string, pair: SymbolId) => symbol.toUpperCase().startsWith(pair);

export function compareWithReal(trades: MetricTrade[], pair: SymbolId): RealComparison {
  const closed = closedTrades(trades);
  const same = closed.filter((t) => isSamePair(t.symbol, pair));
  const times = same.map((t) => t.openedAt.getTime());
  return {
    trades: same,
    from: same.length ? new Date(Math.min(...times)) : null,
    to: same.length ? same[same.length - 1].closedAt : null,
    otherSymbols: closed.length - same.length,
  };
}
