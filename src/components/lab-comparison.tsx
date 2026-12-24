import type { Segment } from "@/lib/backtest";
import type { RealComparison } from "@/lib/backtest/real";
import { computeMetrics } from "@/lib/metrics";
import { h2Class, mutedText, noticeWarn } from "@/lib/ui";
import { countRow, MetricsTable, ratioRows } from "./metrics-table";

const MIN_TRADES = 30;

export function LabComparison({ real, test, pair }: { real: RealComparison; test: Segment; pair: string }) {
  const others =
    real.otherSymbols === 0
      ? ""
      : ` No se cuentan ${real.otherSymbols} ${real.otherSymbols === 1 ? "operación" : "operaciones"} de este setup en otros pares.`;

  return (
    <section aria-labelledby="comparacion" className="mt-10">
      <h2 id="comparacion" className={h2Class}>
        Frente a tus operaciones reales
      </h2>
      {real.from === null || real.to === null ? (
        <p className={`${mutedText} mt-1 max-w-2xl`}>
          No hay operaciones cerradas de este setup en {pair}.{others}
        </p>
      ) : (
        <>
          <p className={`${mutedText} mt-1 max-w-2xl`}>
            Se comparan aciertos y R, no dinero, porque los lotes y las fechas son distintos. Tu R usa
            el stop final de cada operación.{others}
          </p>
          {real.trades.length < MIN_TRADES && (
            <p className={`${noticeWarn} mt-4`}>
              Tienes menos de {MIN_TRADES} operaciones reales de este setup: la diferencia con la
              simulación puede ser casualidad.
            </p>
          )}
          <MetricsTable
            columns={[
              { title: "Tus operaciones", from: real.from, to: real.to, metrics: computeMetrics(real.trades) },
              { title: "Simulación (30 %)", from: test.from, to: test.to, metrics: computeMetrics(test.trades) },
            ]}
            rows={[
              countRow,
              ...ratioRows,
              { label: "Operaciones con R", hint: "Las que tienen stop medible", cell: (c) => String(c.metrics.r.count) },
            ]}
          />
        </>
      )}
    </section>
  );
}
