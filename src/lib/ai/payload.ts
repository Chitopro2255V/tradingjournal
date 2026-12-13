import { computeMetrics, groupBy, sessionOf } from "../metrics";
import type { MetricTrade } from "../metrics";
import { closedTrades, netPnl } from "../metrics/pnl";
import { rMultiple } from "../metrics/rMultiple";
import { emotionOptions } from "../trade-options";

export const MAX_TRADES = 100; // operaciones que se listan en el mensaje
const MAX_TEXT = 400; // caracteres por motivo o nota

export type ReviewTrade = MetricTrade & {
  volume: string;
  reason: string | null;
  notes: string | null;
};

export type ReviewInput = {
  account: { type: "DEMO" | "REAL"; platform: string; currency: string };
  periodLabel: string;
  trades: ReviewTrade[];
  plan: { version: number; content: string } | null;
};

export type BuiltReview = {
  prompt: string;
  // refToTradeId[0] es la operación #1, refToTradeId[1] la #2, etc.
  refToTradeId: string[];
  included: number;
  total: number;
};

const emotionLabel: Record<string, string> = Object.fromEntries(
  emotionOptions.map((o) => [o.value, o.label])
);

const signed = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(2)}`;
const pct = (n: number | null) => (n === null ? "s/d" : `${(n * 100).toFixed(1)}%`);

function duration(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
}

// Texto del usuario: se recorta y se entrecomilla para que quede claro que es un dato.
function quote(text: string | null): string {
  const clean = (text ?? "").replace(/\s+/g, " ").trim();
  return clean === "" ? "—" : JSON.stringify(clean.slice(0, MAX_TEXT));
}

export function buildReviewInput(input: ReviewInput): BuiltReview {
  // Se envía lo mínimo: sin nombres de cuenta ni identificadores reales.
  const closed = closedTrades(input.trades) as ReviewTrade[];
  const listed = closed.slice(-MAX_TRADES);
  const metrics = computeMetrics(closed);
  const s = metrics.summary;

  const groupLines = (title: string, keyOf: (t: MetricTrade) => string) => {
    const groups = groupBy(closed, keyOf);
    if (groups.length === 0) return "";
    const lines = groups.map(
      (g) =>
        `  ${g.key}: ${g.count} op., win rate ${pct(g.winRate)}, neto ${signed(g.net)}`
    );
    return `${title}\n${lines.join("\n")}`;
  };

  const metricsBlock = [
    `- Operaciones cerradas: ${s.count} (${s.wins} ganadas, ${s.losses} perdidas, ${s.breakeven} en cero)`,
    `- Resultado neto: ${signed(s.netTotal)} ${input.account.currency}`,
    `- Win rate: ${pct(s.winRate)}`,
    `- Profit factor: ${s.profitFactor === null ? "s/d" : s.profitFactor.toFixed(2)}`,
    `- Expectativa por operación: ${s.expectancy === null ? "s/d" : signed(s.expectancy)}`,
    `- R promedio: ${metrics.r.average === null ? "s/d" : metrics.r.average.toFixed(2)} (sobre ${metrics.r.count} operaciones con stop; usa el stop final del informe)`,
    `- Drawdown máximo: ${metrics.maxDrawdown.toFixed(2)}`,
    `- Racha máxima de pérdidas: ${s.maxConsecutiveLosses}`,
  ].join("\n");

  const breakdownBlock = [
    groupLines("Por par:", (t) => t.symbol),
    groupLines("Por sesión de apertura (hora UTC):", (t) => sessionOf(t.openedAt)),
    groupLines("Por emoción declarada:", (t) =>
      t.emotion ? emotionLabel[t.emotion] ?? t.emotion : "Sin indicar"
    ),
    groupLines("Por si siguió su plan:", (t) =>
      t.followedPlan === null ? "Sin evaluar" : t.followedPlan ? "Sí" : "No"
    ),
  ]
    .filter(Boolean)
    .join("\n\n");

  const refToTradeId = listed.map((t) => t.id);
  const tradeLines = listed.map((t, i) => {
    const net = netPnl(t);
    const r = rMultiple(t);
    const when = t.openedAt.toISOString().slice(0, 16).replace("T", " ");
    const held = t.closedAt ? duration(t.closedAt.getTime() - t.openedAt.getTime()) : "s/d";
    return [
      `#${i + 1}`,
      `${when} UTC`,
      t.symbol,
      t.side === "BUY" ? "compra" : "venta",
      `${t.volume} lotes`,
      `duración ${held}`,
      `neto ${net === null ? "s/d" : signed(net)}`,
      `R ${r === null ? "s/d" : r.toFixed(2)}`,
      `emoción: ${t.emotion ? emotionLabel[t.emotion] ?? t.emotion : "sin indicar"}`,
      `plan: ${t.followedPlan === null ? "sin evaluar" : t.followedPlan ? "sí" : "no"}`,
      `motivo: ${quote(t.reason)}`,
      `notas: ${quote(t.notes)}`,
    ].join(" | ");
  });

  const planBlock = input.plan
    ? `<plan_del_usuario version="${input.plan.version}">\n${input.plan.content.slice(0, 10_000)}\n</plan_del_usuario>`
    : "El usuario no ha escrito un plan de trading.";

  const cap =
    closed.length > listed.length
      ? `\nSe listan solo las ${listed.length} operaciones más recientes de ${closed.length}; las métricas cubren las ${closed.length}.`
      : "";

  const prompt = `Cuenta: ${input.account.type === "DEMO" ? "demo" : "real"}, ${input.account.platform}, moneda ${input.account.currency}.
Periodo analizado: ${input.periodLabel}.${cap}

MÉTRICAS YA CALCULADAS (no las recalcules):
${metricsBlock}

DESGLOSES:
${breakdownBlock}

PLAN DE TRADING:
${planBlock}

OPERACIONES (de la más antigua a la más reciente):
<operaciones>
${tradeLines.join("\n")}
</operaciones>

Haz la revisión siguiendo tus instrucciones.`;

  return { prompt, refToTradeId, included: listed.length, total: closed.length };
}

// Convierte los números #n que devolvió el modelo en ids reales.
// Descarta referencias inventadas y duplicadas.
export function resolveRefs(
  refs: number[],
  refToTradeId: string[]
): { ref: number; id: string }[] {
  const seen = new Set<number>();
  const out: { ref: number; id: string }[] = [];
  for (const ref of refs) {
    if (!Number.isInteger(ref) || ref < 1 || ref > refToTradeId.length) continue;
    if (seen.has(ref)) continue;
    seen.add(ref);
    out.push({ ref, id: refToTradeId[ref - 1] });
  }
  return out;
}
