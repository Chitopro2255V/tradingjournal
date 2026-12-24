import type { SymbolId } from "@/lib/market/types";
import type { MetricTrade } from "@/lib/metrics/types";

export type Side = MetricTrade["side"];

// Señal al CIERRE de cada vela; null = no hacer nada.
export type Signal = Side | null;

// Catálogo cerrado de estrategias.
export type Strategy =
  // Compra cuando la EMA rápida cruza por encima de la lenta; vende en el cruce contrario.
  | { kind: "emaCross"; fast: number; slow: number }
  // Compra cuando el RSI vuelve a subir desde sobreventa; vende cuando vuelve a bajar desde sobrecompra.
  | { kind: "rsiLevels"; period: number; oversold: number; overbought: number };

export type ExecutionConfig = {
  symbol: SymbolId;
  volume: number; // lotes, fijo en todas las operaciones
  atrPeriod: number;
  stopAtr: number; // distancia del stop, en múltiplos de ATR
  takeAtr: number; // distancia del take profit, en múltiplos de ATR
  spread: number; // en precio, no en pips: 0.0001 en EURUSD, 0.3 en XAUUSD
  commissionPerLot: number; // USD por lote, ida y vuelta, en positivo
};

export type BacktestConfig = ExecutionConfig & { strategy: Strategy };

export type ExitReason = "stop" | "stopGap" | "take";

// Cumple MetricTrade, así que computeMetrics lo acepta tal cual.
export type BacktestTrade = MetricTrade & {
  volume: string;
  takeProfit: string;
  exitReason: ExitReason | null; // null = seguía abierta al terminar los datos
};
