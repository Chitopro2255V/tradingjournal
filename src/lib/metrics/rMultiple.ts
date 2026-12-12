import type { MetricTrade } from "./types";

// Múltiplo R = lo que ganaste o perdiste / lo que arriesgabas (distancia entrada-stop).
// +1R = ganaste lo arriesgado; -1R = perdiste el stop completo.
//
// Ojo: el informe de MT5 trae el stop FINAL. Si moviste el stop durante la
// operación, el R calculado no es el del plan original. Si el stop quedó del
// lado de la ganancia (trailing / breakeven) no hay riesgo medible y devuelve null.
export function rMultiple(t: MetricTrade): number | null {
  if (t.stopLoss === null || t.exitPrice === null) return null;

  const entry = Number(t.entryPrice);
  const exit = Number(t.exitPrice);
  const stop = Number(t.stopLoss);
  const dir = t.side === "BUY" ? 1 : -1;

  const risk = (entry - stop) * dir;
  if (!(risk > 0)) return null;

  return ((exit - entry) * dir) / risk;
}

export function averageR(trades: MetricTrade[]): { average: number | null; count: number } {
  const values = trades
    .map(rMultiple)
    .filter((r): r is number => r !== null);

  if (values.length === 0) return { average: null, count: 0 };
  const total = values.reduce((acc, r) => acc + r, 0);
  return { average: total / values.length, count: values.length };
}
