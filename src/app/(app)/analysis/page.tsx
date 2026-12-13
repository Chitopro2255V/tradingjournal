import { desc } from "drizzle-orm";
import { db } from "@/db";
import { marketAnalyses } from "@/db/schema";
import { IconSparkles } from "@/components/icons";
import { SubmitButton } from "@/components/submit-button";
import type { StoredAnalysis } from "@/lib/ai/analysis-schema";
import { parseLimits, remainingToday } from "@/lib/ai/limits";
import { readUsage } from "@/lib/ai/usage";
import { requireUser } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { INTERVALS, SYMBOLS, type IntervalId, type SymbolId } from "@/lib/market/types";
import {
  badge,
  card,
  h1Class,
  h2Class,
  inputClass,
  labelClass,
  mutedText,
  noticeError,
  noticeOk,
  noticeWarn,
  pageClass,
  primaryButton,
} from "@/lib/ui";
import { requestAnalysis } from "./actions";

// Descargar datos y llamar a Claude puede tardar.
export const maxDuration = 60;

const biasBadge = { alcista: badge.gain, bajista: badge.loss, neutral: badge.muted } as const;
const dirBadge = { alcista: badge.gain, bajista: badge.loss, lateral: badge.muted } as const;

export default async function AnalysisPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const user = await requireUser();
  const { error, ok } = await searchParams;

  const limits = parseLimits(process.env);

  const [recent, usage] = await Promise.all([
    db.select().from(marketAnalyses).orderBy(desc(marketAnalyses.createdAt)).limit(8),
    readUsage(user.id, "analysis"),
  ]);

  const remaining = remainingToday(limits, usage.userDay, "analysis");

  return (
    <main className={`${pageClass} max-w-3xl`}>
      <div className="fade-up flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className={h1Class}>Análisis de mercado</h1>
          <p className={`${mutedText} mt-1 max-w-xl`}>
            Claude lee las últimas velas de EUR/USD u oro, con indicadores calculados por código,
            y describe el contexto técnico y los escenarios posibles.
          </p>
        </div>
        {limits.enabled && (
          <span className={remaining > 0 ? badge.brand : badge.warn}>
            {remaining} de {limits.analysisUserDaily} análisis hoy
          </span>
        )}
      </div>

      <p className={`${noticeWarn} mt-6`}>
        Análisis técnico automático con fines educativos. No es asesoría financiera ni una
        recomendación de comprar o vender, y no puede predecir el precio. Operar forex y oro
        conlleva un riesgo alto de pérdida.
      </p>

      <form
        action={requestAnalysis}
        className={`${card} fade-up mt-6 grid gap-4 p-5 sm:grid-cols-2 sm:p-6`}
        style={{ "--i": 1 } as React.CSSProperties}
      >
        <div>
          <label htmlFor="symbol" className={labelClass}>
            Par
          </label>
          <select id="symbol" name="symbol" defaultValue="EURUSD" className={inputClass}>
            {(Object.keys(SYMBOLS) as SymbolId[]).map((id) => (
              <option key={id} value={id}>
                {SYMBOLS[id].label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="interval" className={labelClass}>
            Temporalidad
          </label>
          <select id="interval" name="interval" defaultValue="1h" className={inputClass}>
            {(Object.keys(INTERVALS) as IntervalId[]).map((id) => (
              <option key={id} value={id}>
                {INTERVALS[id].label}
              </option>
            ))}
          </select>
        </div>

        <p className="text-xs text-muted sm:col-span-2">
          Los datos de mercado se descargan al momento. Si ya existe un análisis reciente del mismo
          par y temporalidad, se te muestra ese sin gastar tu cupo. No se envía ningún dato tuyo a
          la IA.
        </p>

        {error && (
          <p role="alert" className={`${noticeError} sm:col-span-2`}>
            {error}
          </p>
        )}
        {ok === "new" && (
          <p role="status" className={`${noticeOk} sm:col-span-2`}>
            Análisis listo. Aparece primero en la lista de abajo.
          </p>
        )}
        {ok === "reused" && (
          <p role="status" className={`${noticeOk} sm:col-span-2`}>
            Ya había un análisis reciente de este par y temporalidad; es el primero de la lista y no
            gastó tu cupo.
          </p>
        )}

        <div className="sm:col-span-2">
          <SubmitButton
            pendingText="Descargando datos y analizando, puede tardar un poco..."
            className={primaryButton}
          >
            <IconSparkles className="size-4" />
            Analizar
          </SubmitButton>
        </div>
      </form>

      <h2 className={`${h2Class} mt-12`}>Análisis recientes</h2>
      {recent.length === 0 ? (
        <p className={`${mutedText} mt-3`}>Aún no hay análisis. Genera el primero arriba.</p>
      ) : (
        <div className="mt-4 space-y-4">
          {recent.map((row, index) => {
            const a = row.result as StoredAnalysis;
            const symbol = SYMBOLS[row.symbol as SymbolId];
            const interval = INTERVALS[row.interval as IntervalId];
            const decimals = symbol?.decimals ?? 5;
            const price = (n: number) => n.toFixed(decimals);

            return (
              <details
                key={row.id}
                open={index === 0}
                className={`${card} fade-up p-4 sm:p-5`}
                style={{ "--i": index + 2 } as React.CSSProperties}
              >
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 text-sm font-semibold">
                  <span className="font-display text-base">{symbol?.label ?? row.symbol}</span>
                  <span className="text-muted">{interval?.label ?? row.interval}</span>
                  <span className={biasBadge[a.bias]}>{a.bias}</span>
                  <span className={badge.muted}>claridad {a.clarity}</span>
                  {a.stale && <span className={badge.warn}>mercado cerrado</span>}
                  <span className="ml-auto text-xs font-normal text-muted">
                    {formatDateTime(row.createdAt)}
                  </span>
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
                              <span className={l.type === "soporte" ? badge.gain : badge.loss}>
                                {l.type}
                              </span>
                              <span className="font-display font-bold tabular-nums">
                                {price(l.price)}
                              </span>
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
                                  Se anula bajo/sobre{" "}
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

                  <p className="text-xs text-muted">
                    Datos hasta {formatDateTime(row.lastCandleAt)}. Generado con {row.model}.
                    Análisis automático con fines educativos: no es asesoría financiera y puede
                    equivocarse.
                  </p>
                </div>
              </details>
            );
          })}
        </div>
      )}
    </main>
  );
}
