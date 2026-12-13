import { INTERVALS, SYMBOLS, type Candle, type IntervalId, type SymbolId } from "../market/types";
import type { Swing } from "../market/indicators";
import type { Technicals } from "../market/technicals";
import type { AnalysisOutput, StoredAnalysis } from "./analysis-schema";

const CANDLES_IN_PROMPT = 60;
const MAX_TEXT = 600;

function utc(date: Date): string {
  return date.toISOString().slice(0, 16).replace("T", " ");
}

export function buildAnalysisPrompt(input: {
  symbol: SymbolId;
  interval: IntervalId;
  candles: Candle[];
  technicals: Technicals;
  stale: boolean;
  now: Date;
}): string {
  const { symbol, interval, candles, technicals: t, stale, now } = input;
  const d: number = SYMBOLS[symbol].decimals;
  const p = (n: number) => n.toFixed(d);
  const opt = (n: number | null, digits = d) => (n === null ? "s/d" : n.toFixed(digits));

  const hoursAgo = (now.getTime() - t.lastTime.getTime()) / 3_600_000;
  const market = stale
    ? `probablemente cerrado (el último dato es de hace ${hoursAgo.toFixed(1)} horas)`
    : "activo";

  const swings = (list: Swing[]) =>
    list.length === 0
      ? "  ninguno confirmado"
      : list.map((s) => `  ${p(s.price)} (${utc(s.time)} UTC)`).join("\n");

  const lines = candles
    .slice(-CANDLES_IN_PROMPT)
    .map((c) => `${utc(c.time)} | O ${p(c.open)} H ${p(c.high)} L ${p(c.low)} C ${p(c.close)}`);

  return `Instrumento: ${SYMBOLS[symbol].label}. Temporalidad: ${INTERVALS[interval].label}. Horas en UTC.
Última vela: ${utc(t.lastTime)} UTC (puede estar en formación).
Estado del mercado: ${market}.

DATOS CALCULADOS POR CÓDIGO (no los recalcules):
- Último cierre: ${p(t.lastClose)}
- EMA 20: ${opt(t.ema20)} (cierre ${t.closeVsEma20 ?? "s/d"})
- EMA 50: ${opt(t.ema50)} (cierre ${t.closeVsEma50 ?? "s/d"}; EMA20 ${t.ema20VsEma50 ?? "s/d"} de la EMA50)
- EMA 200: ${opt(t.ema200)} (cierre ${t.closeVsEma200 ?? "s/d"})
- Pendiente de la EMA 50 en 10 velas: ${opt(t.ema50SlopePct, 3)}%
- RSI 14: ${opt(t.rsi14, 1)}
- ATR 14: ${opt(t.atr14)} (${opt(t.atrPct, 3)}% del precio)
- Variación en las últimas 24 velas: ${opt(t.change24Pct, 3)}%
- Máximo de las últimas 50 velas: ${p(t.rangeHigh50)}; mínimo: ${p(t.rangeLow50)}
- Pivotes máximos recientes:
${swings(t.swingHighs)}
- Pivotes mínimos recientes:
${swings(t.swingLows)}

ÚLTIMAS ${Math.min(CANDLES_IN_PROMPT, candles.length)} VELAS (de la más antigua a la más reciente):
<velas>
${lines.join("\n")}
</velas>

Haz el análisis siguiendo tus instrucciones.`;
}

const clip = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, MAX_TEXT);

// Depura lo que devuelve el modelo: descarta precios fuera de rango (alucinaciones),
// recorta textos y limita la cantidad de elementos.
export function sanitizeAnalysis(
  output: AnalysisOutput,
  context: { lastClose: number; atr: number | null; stale: boolean }
): StoredAnalysis {
  const maxDistance = context.atr !== null ? context.atr * 25 : context.lastClose * 0.1;
  const inRange = (price: number) =>
    Number.isFinite(price) && Math.abs(price - context.lastClose) <= maxDistance;

  let dropped = 0;

  const keyLevels = output.key_levels
    .filter((l) => {
      const ok = inRange(l.price);
      if (!ok) dropped++;
      return ok;
    })
    .slice(0, 6)
    .map((l) => ({ type: l.type, price: l.price, note: clip(l.note) }));

  const scenarios = output.scenarios.slice(0, 3).map((s) => {
    const invalidOk = inRange(s.invalidation_price);
    const targetOk = inRange(s.target_price);
    if (!invalidOk) dropped++;
    if (!targetOk) dropped++;
    return {
      name: clip(s.name),
      direction: s.direction,
      condition: clip(s.condition),
      invalidationPrice: invalidOk ? s.invalidation_price : null,
      targetPrice: targetOk ? s.target_price : null,
      note: clip(s.note),
    };
  });

  const caveats = output.caveats.slice(0, 5).map(clip);
  if (context.stale) {
    caveats.unshift("El mercado parece cerrado: el análisis usa la última sesión disponible.");
  }
  if (dropped > 0) {
    caveats.push(
      `Se descartaron ${dropped} precio(s) que no coincidían con los datos entregados.`
    );
  }

  return {
    summary: clip(output.summary),
    bias: output.bias,
    clarity: output.clarity,
    keyLevels,
    scenarios,
    riskNotes: output.risk_notes.slice(0, 5).map(clip),
    caveats,
    stale: context.stale,
  };
}

// Un análisis ya generado se reutiliza durante un rato: cuesta una sola llamada a la IA
// aunque lo pidan muchos usuarios, y todos ven el mismo resultado.
export function isReusable(createdAt: Date, interval: IntervalId, now: Date): boolean {
  const ageMs = now.getTime() - createdAt.getTime();
  return ageMs >= 0 && ageMs < INTERVALS[interval].reuseMinutes * 60_000;
}
