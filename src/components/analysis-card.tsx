import type { marketAnalyses } from "@/db/schema";
import type { StoredAnalysis } from "@/lib/ai/analysis-schema";
import { formatDateTime } from "@/lib/format";
import { INTERVALS, SYMBOLS, type IntervalId, type SymbolId } from "@/lib/market/types";
import { badge, card, primaryButton } from "@/lib/ui";
import { IconChat } from "./icons";

export type AnalysisRow = typeof marketAnalyses.$inferSelect;

const biasBadge = { alcista: badge.gain, bajista: badge.loss, neutral: badge.muted } as const;
const dirBadge = { alcista: badge.gain, bajista: badge.loss, lateral: badge.muted } as const;

export function AnalysisCard({
  row,
  open = false,
  index = 0,
  startChat,
}: {
  row: AnalysisRow;
  open?: boolean;
  index?: number;
  startChat?: (formData: FormData) => Promise<void>;
}) {
  const a = row.result as StoredAnalysis;
  const symbol = SYMBOLS[row.symbol as SymbolId];
  const interval = INTERVALS[row.interval as IntervalId];
  const price = (n: number) => n.toFixed(symbol?.decimals ?? 5);

  return (
    <details
      open={open}
      className={`${card} fade-up p-4 sm:p-5`}
      style={{ "--i": index } as React.CSSProperties}
    >
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 text-sm font-semibold">
        <span className="font-display text-base">{symbol?.label ?? row.symbol}</span>
        <span className="text-muted">{interval?.label ?? row.interval}</span>
        <span className={biasBadge[a.bias]}>{a.bias}</span>
        <span className={badge.muted}>claridad {a.clarity}</span>
        {a.stale && <span className={badge.warn}>mercado cerrado</span>}
        <span className="ml-auto text-xs font-normal text-muted">{formatDateTime(row.createdAt)}</span>
      </summary>

      <div className="mt-5 space-y-6 text-sm leading-relaxed">
        <p className="text-base">{a.summary}</p>

        {a.keyLevels.length > 0 && (
          <section>
            <h3 className="font-display font-semibold">Niveles clave</h3>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
              {a.keyLevels.map((l, i) => (
                <li key={i} className="rounded-xl border border-line bg-surface-2/50 p-3">
                  <div className="flex items-center justify-between">
                    <span className={l.type === "soporte" ? badge.gain : badge.loss}>{l.type}</span>
                    <span className="font-display font-bold tabular-nums">{price(l.price)}</span>
                  </div>
                  <p className="mt-1.5 text-muted">{l.note}</p>
                </li>
              ))}
            </ul>
          </section>
        )}

        {a.scenarios.length > 0 && (
          <section>
            <h3 className="font-display font-semibold">Escenarios posibles</h3>
            <ul className="mt-2 space-y-3">
              {a.scenarios.map((s, i) => (
                <li key={i} className="rounded-xl border border-line p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{s.name}</span>
                    <span className={dirBadge[s.direction]}>{s.direction}</span>
                  </div>
                  <p className="mt-2">
                    <span className="font-medium">Se confirmaría si: </span>
                    {s.condition}
                  </p>
                  <p className="mt-1 text-muted">
                    {s.invalidationPrice !== null && (
                      <>
                        Se anula en{" "}
                        <span className="font-semibold tabular-nums text-fg">
                          {price(s.invalidationPrice)}
                        </span>
                        .{" "}
                      </>
                    )}
                    {s.targetPrice !== null && (
                      <>
                        Zona de interés{" "}
                        <span className="font-semibold tabular-nums text-fg">
                          {price(s.targetPrice)}
                        </span>
                        .{" "}
                      </>
                    )}
                    {s.note}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}

        {a.riskNotes.length > 0 && (
          <section>
            <h3 className="font-display font-semibold text-warn">Riesgos a tener en cuenta</h3>
            <ul className="mt-2 list-disc space-y-1 pl-5 marker:text-warn">
              {a.riskNotes.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          </section>
        )}

        {a.caveats.length > 0 && (
          <section className="rounded-xl bg-surface-2 p-4 text-muted">
            <h3 className="font-semibold text-fg">Límites de este análisis</h3>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              {a.caveats.map((c, i) => (
                <li key={i}>{c}</li>
              ))}
            </ul>
          </section>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-xl text-xs text-muted">
            Datos hasta {formatDateTime(row.lastCandleAt)}. Generado con {row.model}. Análisis
            automático con fines educativos: no es asesoría financiera y puede equivocarse.
          </p>
          {startChat && (
            <form action={startChat}>
              <input type="hidden" name="analysisId" value={row.id} />
              <button type="submit" className={primaryButton}>
                <IconChat className="size-4" />
                Conversar sobre este análisis
              </button>
            </form>
          )}
        </div>
      </div>
    </details>
  );
}
