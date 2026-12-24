import { formatDate, formatNumber, formatPercent } from "@/lib/format";
import type { computeMetrics } from "@/lib/metrics";
import { card } from "@/lib/ui";

export type MetricsColumn = {
  title: string;
  from: Date;
  to: Date;
  metrics: ReturnType<typeof computeMetrics>;
};

export type MetricsRow<C extends MetricsColumn = MetricsColumn> = {
  label: string;
  hint?: string;
  cell: (column: C) => string;
  tone?: (column: C) => string;
};

export const toneOf = (value: number | null) =>
  value === null || value === 0 ? "" : value > 0 ? "text-gain" : "text-loss";

export const countRow: MetricsRow = {
  label: "Operaciones cerradas",
  cell: (c) => String(c.metrics.summary.count),
};

// No dependen del dinero ni de los lotes: sirven para comparar cuentas distintas.
export const ratioRows: MetricsRow[] = [
  { label: "Aciertos", cell: (c) => formatPercent(c.metrics.summary.winRate) },
  {
    label: "Factor de ganancia",
    hint: "Ganancias ÷ pérdidas; menos de 1 pierde dinero",
    cell: (c) => formatNumber(c.metrics.summary.profitFactor),
  },
  {
    label: "R promedio",
    hint: "Sin contar la comisión",
    cell: (c) => (c.metrics.r.average === null ? "—" : `${formatNumber(c.metrics.r.average)} R`),
  },
];

const th = "px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted";

export function MetricsTable<C extends MetricsColumn>({
  columns,
  rows,
}: {
  columns: C[];
  rows: MetricsRow<C>[];
}) {
  return (
    <div className={`${card} mt-4 overflow-x-auto`}>
      <table className="w-full text-left text-sm">
        <thead className="border-b border-line bg-surface-2/60">
          <tr>
            <th scope="col" className={th}>
              Medida
            </th>
            {columns.map((c) => (
              <th key={c.title} scope="col" className={`${th} text-right`}>
                {c.title}
                <span className="mt-0.5 block font-normal normal-case tracking-normal">
                  {formatDate(c.from)} a {formatDate(c.to)}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((row) => (
            <tr key={row.label}>
              <th scope="row" className="px-4 py-3 font-medium">
                {row.label}
                {row.hint && <span className="block text-xs font-normal text-muted">{row.hint}</span>}
              </th>
              {columns.map((c) => (
                <td
                  key={c.title}
                  className={`px-4 py-3 text-right font-semibold tabular-nums ${row.tone?.(c) ?? ""}`}
                >
                  {row.cell(c)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
