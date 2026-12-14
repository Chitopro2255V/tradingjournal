import { INTERVALS, SYMBOLS, type IntervalId, type SymbolId } from "./types";

// El gráfico lo dibuja el widget gratuito de TradingView, con sus propios datos.
// Los datos de Twelve Data se usan solo en el servidor, para calcular el análisis.
export const TV_SYMBOLS: Record<SymbolId, string> = {
  EURUSD: "FX:EURUSD",
  XAUUSD: "OANDA:XAUUSD",
};

export const TV_INTERVALS: Record<IntervalId, string> = {
  "1h": "60",
  "4h": "240",
  "1day": "D",
};

export const DEFAULT_SELECTION = { symbol: "EURUSD", interval: "1h" } as const satisfies {
  symbol: SymbolId;
  interval: IntervalId;
};

// hasOwn y no "in": "in" también acepta nombres heredados como "__proto__" o "constructor".
const isSymbol = (v: string | undefined): v is SymbolId =>
  v !== undefined && Object.hasOwn(SYMBOLS, v);
const isInterval = (v: string | undefined): v is IntervalId =>
  v !== undefined && Object.hasOwn(INTERVALS, v);

// Valida lo que llega por la URL: cualquier valor desconocido vuelve al predeterminado.
export function parseSelection(
  symbol: string | undefined,
  interval: string | undefined
): { symbol: SymbolId; interval: IntervalId } {
  return {
    symbol: isSymbol(symbol) ? symbol : DEFAULT_SELECTION.symbol,
    interval: isInterval(interval) ? interval : DEFAULT_SELECTION.interval,
  };
}
