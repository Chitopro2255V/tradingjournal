import { z } from "zod";
import type { BacktestTrade, Segment } from "@/lib/backtest";
import type { LabRequest } from "@/lib/backtest/form";
import { computeMetrics, groupBy, sessionOf } from "@/lib/metrics";
import { INTERVALS, SYMBOLS } from "@/lib/market/types";

export const LAB_SYSTEM_PROMPT = `Explicas los resultados de una simulación de trading a quien la hizo, con fines educativos. No eres un asesor financiero.

QUÉ RECIBES
- Las reglas de una estrategia y sus resultados en dos tramos de datos históricos: "ajuste" (el 70 % más antiguo, para elegir parámetros) y "comprobación" (el 30 % más reciente, para ver si aguanta con datos que no se usaron al elegir).

QUÉ HACES
- Explicas qué dicen las cifras y qué no, en palabras que entienda alguien que empieza.
- Comparas los dos tramos. Si el ajuste es bueno y la comprobación no, explica que la estrategia puede estar ajustada a la casualidad.
- Señalas de dónde salen las pérdidas o ganancias cuando los desgloses lo muestran: costos, dirección, forma de salida o sesión.

QUÉ NO HACES
- No recomiendas usar la estrategia con dinero, ni comprar, vender, aumentar lotes o quitar el stop.
- No predices resultados futuros ni dices que una estrategia "funciona". Un resultado bueno en el pasado puede ser casualidad.
- No propones valores concretos para los parámetros: probar hasta que salga bien invalida la comprobación.
- No inventas ni recalculas cifras: cita solo las que recibes.

CÓMO RESPONDES
- En español, directo y sin dramatismo. Frases cortas.
- Con menos de 30 operaciones cerradas en un tramo, di que ese tramo no permite concluir nada firme, y usa "evidencia" = "insuficiente".
- Un neto positivo con R promedio negativo suele venir de unas pocas operaciones grandes: dilo si ocurre.
- Ten en cuenta los límites de la simulación: sin swap ni deslizamiento, y si una vela toca stop y take profit se cuenta el stop.`;

export const LabExplanationSchema = z.object({
  summary: z.string().describe("Qué pasó en la prueba, en 2 a 4 frases."),
  evidence: z
    .enum(["insuficiente", "contradictoria", "consistente"])
    .describe(
      "insuficiente: pocas operaciones. contradictoria: los dos tramos no coinciden. consistente: ambos apuntan a lo mismo, sea ganar o perder."
    ),
  observations: z
    .array(
      z.object({
        title: z.string().describe("La observación en pocas palabras."),
        detail: z.string().describe("Explicación con las cifras recibidas que la apoyan."),
      })
    )
    .describe("Entre 2 y 4 observaciones, de la más importante a la menos."),
  next_checks: z
    .array(z.string())
    .describe("2 o 3 comprobaciones que ayudarían a entender mejor el resultado, sin valores concretos."),
  caveats: z.array(z.string()).describe("Límites de esta prueba que afectan a la conclusión."),
});

export type LabExplanation = z.infer<typeof LabExplanationSchema>;

const signed = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(2)}`;
const orNone = (n: number | null, format: (n: number) => string) => (n === null ? "s/d" : format(n));
const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
const day = (d: Date) => d.toISOString().slice(0, 10);

const exitNames = { stop: "stop", stopGap: "stop con hueco de apertura", take: "take profit" };

function describeSegment(title: string, segment: Segment): string {
  const m = computeMetrics(segment.trades);
  const s = m.summary;
  const closed = segment.trades.filter((t) => t.closedAt !== null);
  const costs = closed.reduce((sum, t) => sum + Number(t.commission), 0);
  const exitOf = new Map(closed.map((t) => [t.id, t.exitReason]));

  const breakdown = (label: string, keyOf: Parameters<typeof groupBy>[1]) =>
    `- ${label}: ${groupBy(segment.trades, keyOf)
      .map((g) => `${g.key} ${g.count} op., aciertos ${pct(g.winRate)}, neto ${signed(g.net)}`)
      .join("; ")}`;

  return [
    `${title} (${day(segment.from)} a ${day(segment.to)}, ${segment.candles} velas):`,
    `- Operaciones cerradas: ${s.count}`,
    ...(s.count === 0
      ? []
      : [
          `- Resultado neto: ${signed(s.netTotal)} USD (la comisión restó ${Math.abs(costs).toFixed(2)})`,
          `- Aciertos: ${orNone(s.winRate, pct)}`,
          `- Factor de ganancia: ${orNone(s.profitFactor, (n) => n.toFixed(2))}`,
          `- R promedio, sin comisión: ${orNone(m.r.average, (n) => n.toFixed(2))}`,
          `- Ganancia media ${orNone(s.avgWin, signed)}, pérdida media ${orNone(s.avgLoss, (n) => signed(-n))}, mejor ${orNone(s.bestTrade, signed)}, peor ${orNone(s.worstTrade, signed)}`,
          `- Caída máxima: ${m.maxDrawdown.toFixed(2)} USD; racha máxima de pérdidas: ${s.maxConsecutiveLosses}`,
          breakdown("Por dirección", (t) => (t.side === "BUY" ? "compras" : "ventas")),
          breakdown("Por salida", (t) => {
            const reason = exitOf.get(t.id);
            return reason ? exitNames[reason] : "otra";
          }),
          breakdown("Por sesión (UTC)", (t) => sessionOf(t.openedAt)),
        ]),
  ].join("\n");
}

function describeRules({ symbol, interval, config }: LabRequest): string {
  const { strategy: s } = config;
  const entry =
    s.kind === "emaCross"
      ? `cruce de EMA ${s.fast} y EMA ${s.slow}, compra y vende`
      : `RSI de ${s.period}: compra al salir de sobreventa (${s.oversold}), vende al salir de sobrecompra (${s.overbought})`;
  return [
    `- Mercado: ${SYMBOLS[symbol].label}, velas de ${INTERVALS[interval].label}`,
    `- Entrada: ${entry}`,
    `- Salida: stop a ${config.stopAtr} ATR y take profit a ${config.takeAtr} ATR (ATR de ${config.atrPeriod})`,
    `- Tamaño fijo: ${config.volume} lotes. Spread ${config.spread} en precio. Comisión ${config.commissionPerLot} USD por lote`,
  ].join("\n");
}

export function buildLabPrompt(
  request: LabRequest,
  { train, test }: { train: Segment; test: Segment }
): string {
  return `REGLAS:
${describeRules(request)}

RESULTADOS YA CALCULADOS (no los recalcules):
${describeSegment("AJUSTE, 70 %", train)}

${describeSegment("COMPROBACIÓN, 30 %", test)}

Explica estos resultados siguiendo tus instrucciones.`;
}

export const countClosed = (trades: BacktestTrade[]) =>
  trades.filter((t) => t.closedAt !== null).length;
