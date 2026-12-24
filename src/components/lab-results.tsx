import type { BacktestTrade, ExitReason, Segment } from "@/lib/backtest";
import { formatDate, formatDateTime, formatMoney, formatNumber } from "@/lib/format";
import { computeMetrics } from "@/lib/metrics";
import { netPnl } from "@/lib/metrics/pnl";
import { badge, card, h2Class, mutedText, noticeWarn } from "@/lib/ui";
import { EquityChart } from "./equity-chart";
import {
  countRow,
  MetricsTable,
  ratioRows,
  toneOf,
  type MetricsColumn,
  type MetricsRow,
} from "./metrics-table";

// Con menos operaciones que estas, el resultado puede ser casualidad (igual que en el panel).
const MIN_TRADES = 30;
const MAX_ROWS = 100;

const exitLabel: Record<ExitReason, string> = {
  stop: "Stop",
  stopGap: "Stop con hueco",
  take: "Take profit",
};

const th = "px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted";
const num = "px-4 py-3 text-right tabular-nums";

type Part = MetricsColumn & { segment: Segment };

function toPart(title: string, share: string, segment: Segment): Part {
  return {
    title: `${title} (${share})`,
    from: segment.from,
    to: segment.to,
    metrics: computeMetrics(segment.trades),
    segment,
  };
}

const rows: MetricsRow<Part>[] = [
  { label: "Velas analizadas", hint: "Sin fines de semana", cell: (p) => String(p.segment.candles) },
  countRow,
  {
    label: "Resultado neto (USD)",
    hint: "Con spread y comisión",
    cell: (p) => formatMoney(p.metrics.summary.netTotal),
    tone: (p) => toneOf(p.metrics.summary.netTotal),
  },
  ...ratioRows,
  {
    label: "Caída máxima (USD)",
    hint: "Solo operaciones cerradas",
    cell: (p) => formatNumber(p.metrics.maxDrawdown),
  },
];

function TradesTable({ trades }: { trades: BacktestTrade[] }) {
  const recent = trades.slice(-MAX_ROWS).reverse();
  return (
    <>
      {trades.length > MAX_ROWS && (
        <p className="px-4 pb-3 text-xs text-muted">
          Se muestran las {MAX_ROWS} más recientes de {trades.length}. Las medidas usan todas.
        </p>
      )}
      <div className="overflow-x-auto border-t border-line">
        <table className="w-full text-left text-sm">
          <thead className="bg-surface-2/60">
            <tr>
              <th className={th}>Apertura</th>
              <th className={th}>Cierre</th>
              <th className={th}>Lado</th>
              <th className={`${th} text-right`}>Entrada</th>
              <th className={`${th} text-right`}>Salida</th>
              <th className={th}>Motivo</th>
              <th className={`${th} text-right`}>Neto</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {recent.map((t) => {
              const net = netPnl(t);
              return (
                <tr key={t.id}>
                  <td className="whitespace-nowrap px-4 py-3 text-muted">{formatDateTime(t.openedAt)}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-muted">{formatDateTime(t.closedAt)}</td>
                  <td className="px-4 py-3">
                    <span className={t.side === "BUY" ? badge.info : badge.warn}>
                      {t.side === "BUY" ? "Compra" : "Venta"}
                    </span>
                  </td>
                  <td className={num}>{t.entryPrice}</td>
                  <td className={num}>{t.exitPrice ?? "—"}</td>
                  <td className="whitespace-nowrap px-4 py-3">
                    {t.exitReason ? exitLabel[t.exitReason] : "Sigue abierta"}
                  </td>
                  <td className={`${num} font-semibold ${toneOf(net)}`}>{formatMoney(net)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

function PartDetail({ part }: { part: Part }) {
  const { title, segment, metrics } = part;
  const chart = [
    { label: "Inicio", equity: 0 },
    ...metrics.curve.map((p) => ({ label: formatDate(p.closedAt), equity: p.equity })),
  ];

  return (
    <section className={`${card} min-w-0 overflow-hidden`}>
      <h3 className="px-4 pt-4 font-display text-base font-semibold sm:px-5">{title}</h3>
      {metrics.summary.count === 0 ? (
        <p className={`${mutedText} px-4 py-6 sm:px-5`}>
          La estrategia no cerró ninguna operación en este tramo.
        </p>
      ) : (
        <div className="p-4 sm:p-5">
          <EquityChart data={chart} positive={metrics.summary.netTotal >= 0} />
        </div>
      )}
      {segment.trades.length > 0 && (
        <details className="border-t border-line">
          <summary className="cursor-pointer px-4 py-3 text-sm font-medium hover:bg-surface-2/60">
            Ver operaciones ({segment.trades.length})
          </summary>
          <TradesTable trades={segment.trades} />
        </details>
      )}
    </section>
  );
}

export function LabResults({ train, test }: { train: Segment; test: Segment }) {
  const parts = [toPart("Ajuste", "70 %", train), toPart("Comprobación", "30 %", test)];
  const few = parts.some((p) => p.metrics.summary.count < MIN_TRADES);

  return (
    <section aria-labelledby="resultados" className="mt-10">
      <h2 id="resultados" className={h2Class}>
        Resultados
      </h2>
      <p className={`${mutedText} mt-1 max-w-2xl`}>
        Usa el tramo de ajuste para elegir los parámetros y el de comprobación solo al final. Si
        cambias la estrategia hasta que la comprobación salga bien, deja de ser una comprobación.
      </p>
      {few && (
        <p className={`${noticeWarn} mt-4`}>
          Algún tramo tiene menos de {MIN_TRADES} operaciones cerradas: su resultado puede ser
          casualidad.
        </p>
      )}
      <MetricsTable columns={parts} rows={rows} />
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        {parts.map((p) => (
          <PartDetail key={p.title} part={p} />
        ))}
      </div>
    </section>
  );
}
