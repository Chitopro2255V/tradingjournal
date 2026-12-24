import type { SymbolId } from "@/lib/market/types";

// Unidades por lote. Supuesto habitual, a confirmar con el broker.
// Ambos pares cotizan en USD, así que el resultado sale directamente en USD.
export const CONTRACT_SIZE: Record<SymbolId, number> = {
  EURUSD: 100_000, // euros
  XAUUSD: 100, // onzas
};
