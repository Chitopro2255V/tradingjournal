// Forma mínima de una operación para calcular métricas.
// Las filas de la tabla `trades` de Drizzle la cumplen tal cual.
export type MetricTrade = {
  id: string;
  symbol: string;
  side: "BUY" | "SELL";
  openedAt: Date;
  closedAt: Date | null;
  entryPrice: string;
  exitPrice: string | null;
  stopLoss: string | null;
  profit: string | null;
  commission: string;
  swap: string;
  emotion: string | null;
  followedPlan: boolean | null;
};
