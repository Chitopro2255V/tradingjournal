import type { Technicals } from "../market/technicals";
import { INTERVALS, SYMBOLS, type Candle, type IntervalId, type SymbolId } from "../market/types";
import type { StoredAnalysis } from "./analysis-schema";

const CANDLES_SHOWN = 30;

const utc = (d: Date) => d.toISOString().slice(0, 16).replace("T", " ");

// Velas desde un momento dado (inclusive).
export function candlesSince(candles: Candle[], since: Date): Candle[] {
  return candles.filter((c) => c.time.getTime() >= since.getTime());
}

// ¿El precio llegó a un nivel? Depende de a qué lado del precio de referencia estaba el nivel.
export function levelTouched(level: number, referencePrice: number, high: number, low: number): boolean {
  if (level < referencePrice) return low <= level;
  if (level > referencePrice) return high >= level;
  return true;
}

export type Touch = { price: number | null; hit: boolean | null };
export type ScenarioCheck = { name: string; direction: string; invalidation: Touch; target: Touch };

// Qué pasó con los niveles de cada escenario desde que se generó el análisis.
// Lo calcula el código con las velas reales; la IA no tiene que adivinarlo.
export function scenarioChecks(
  analysis: StoredAnalysis,
  referencePrice: number,
  candlesAfter: Candle[]
): ScenarioCheck[] {
  const high = candlesAfter.length ? Math.max(...candlesAfter.map((c) => c.high)) : null;
  const low = candlesAfter.length ? Math.min(...candlesAfter.map((c) => c.low)) : null;

  const touch = (price: number | null): Touch => ({
    price,
    hit: price === null || high === null || low === null ? null : levelTouched(price, referencePrice, high, low),
  });

  return analysis.scenarios.map((s) => ({
    name: s.name,
    direction: s.direction,
    invalidation: touch(s.invalidationPrice),
    target: touch(s.targetPrice),
  }));
}

export type AnalysisRef = {
  createdAt: Date;
  lastCandleAt: Date;
  lastPrice: string;
  atr: string | null;
  result: StoredAnalysis;
};

// Texto con el estado actual del mercado para el par y la temporalidad que el usuario ve.
export function buildLiveContext(input: {
  symbol: SymbolId;
  interval: IntervalId;
  candles: Candle[];
  technicals: Technicals;
  stale: boolean;
  now: Date;
  analysis: AnalysisRef | null;
}): string {
  const { symbol, interval, candles, technicals: t, stale, now, analysis } = input;
  const d: number = SYMBOLS[symbol].decimals;
  const p = (n: number) => n.toFixed(d);
  const signed = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(d)}`;
  const opt = (n: number | null, digits = d) => (n === null ? "s/d" : n.toFixed(digits));

  const hoursSinceLast = (now.getTime() - t.lastTime.getTime()) / 3_600_000;
  const market = stale
    ? `probablemente cerrado (el último dato es de hace ${hoursSinceLast.toFixed(1)} horas)`
    : "activo";

  const swings = (list: Technicals["swingHighs"]) =>
    list.length === 0 ? "  ninguno confirmado" : list.map((s) => `  ${p(s.price)} (${utc(s.time)} UTC)`).join("\n");

  const lines = candles
    .slice(-CANDLES_SHOWN)
    .map((c) => `${utc(c.time)} | O ${p(c.open)} H ${p(c.high)} L ${p(c.low)} C ${p(c.close)}`);

  let text = `DATOS ACTUALES DEL MERCADO (descargados al enviar este mensaje, ${utc(now)} UTC)
Instrumento: ${SYMBOLS[symbol].label}. Temporalidad: ${INTERVALS[interval].label}. Horas en UTC. La última vela puede estar en formación.
Estado del mercado: ${market}.
Último precio: ${p(t.lastClose)} (vela de las ${utc(t.lastTime)} UTC)
- EMA 20: ${opt(t.ema20)} (precio ${t.closeVsEma20 ?? "s/d"}); EMA 50: ${opt(t.ema50)} (precio ${t.closeVsEma50 ?? "s/d"}); EMA 200: ${opt(t.ema200)} (precio ${t.closeVsEma200 ?? "s/d"})
- RSI 14: ${opt(t.rsi14, 1)}; ATR 14: ${opt(t.atr14)} (${opt(t.atrPct, 3)}% del precio)
- Variación en las últimas 24 velas: ${opt(t.change24Pct, 3)}%
- Máximo de las últimas 50 velas: ${p(t.rangeHigh50)}; mínimo: ${p(t.rangeLow50)}
- Pivotes máximos recientes:
${swings(t.swingHighs)}
- Pivotes mínimos recientes:
${swings(t.swingLows)}
Últimas ${Math.min(CANDLES_SHOWN, candles.length)} velas:
<velas>
${lines.join("\n")}
</velas>`;

  if (analysis) {
    const reference = Number(analysis.lastPrice);
    const atr = analysis.atr === null ? null : Number(analysis.atr);
    const after = candlesSince(candles, analysis.lastCandleAt);
    const hoursAgo = (now.getTime() - analysis.createdAt.getTime()) / 3_600_000;
    const change = t.lastClose - reference;

    text += `\n\nCOMPARACIÓN CON EL ANÁLISIS DE REFERENCIA (generado el ${utc(analysis.createdAt)} UTC, hace ${hoursAgo.toFixed(1)} horas)
Precio de referencia: ${p(reference)}. Precio actual: ${p(t.lastClose)}. Cambio: ${signed(change)}${
      atr !== null && atr > 0 ? ` (${(Math.abs(change) / atr).toFixed(1)} veces el ATR)` : ""
    }.`;

    if (after.length === 0) {
      text += "\nNo hay velas posteriores al análisis en los datos descargados.";
    } else {
      const high = Math.max(...after.map((c) => c.high));
      const low = Math.min(...after.map((c) => c.low));
      text += `\nDesde la vela de las ${utc(analysis.lastCandleAt)} UTC (incluida): máximo ${p(high)}, mínimo ${p(low)}.`;
    }

    const checks = scenarioChecks(analysis.result, reference, after);
    if (checks.length > 0) {
      text += "\nQué pasó con los niveles de cada escenario:";
      checks.forEach((c, i) => {
        const inv =
          c.invalidation.price === null
            ? "sin nivel de anulación"
            : `anulación ${p(c.invalidation.price)}: ${c.invalidation.hit === null ? "sin datos" : c.invalidation.hit ? "tocada" : "no tocada"}`;
        const tgt =
          c.target.price === null
            ? "sin zona de interés"
            : `zona de interés ${p(c.target.price)}: ${c.target.hit === null ? "sin datos" : c.target.hit ? "alcanzada" : "no alcanzada"}`;
        text += `\n${i + 1}) ${c.name} (${c.direction}): ${inv}; ${tgt}`;
      });
    }
  }

  return text;
}
