import Link from "next/link";
import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { accounts, aiReviews } from "@/db/schema";
import { IconSparkles } from "@/components/icons";
import { SubmitButton } from "@/components/submit-button";
import { parseLimits, remainingToday } from "@/lib/ai/limits";
import type { StoredFindings } from "@/lib/ai/types";
import { readUsage } from "@/lib/ai/usage";
import { requireUser } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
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
import { requestReview } from "./actions";

// La llamada a Claude puede tardar; en Vercel esto sube el tiempo máximo de la función.
export const maxDuration = 60;

const severityBadge = {
  alta: badge.loss,
  media: badge.warn,
  baja: badge.muted,
} as const;

export default async function ReviewsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const user = await requireUser();
  const { error, ok } = await searchParams;

  const limits = parseLimits(process.env);

  const [myAccounts, past, usage] = await Promise.all([
    db.select().from(accounts).where(eq(accounts.userId, user.id)).orderBy(asc(accounts.createdAt)),
    db
      .select({ review: aiReviews, accountName: accounts.name, accountType: accounts.type })
      .from(aiReviews)
      .leftJoin(accounts, eq(aiReviews.accountId, accounts.id))
      .where(eq(aiReviews.userId, user.id))
      .orderBy(desc(aiReviews.createdAt))
      .limit(10),
    readUsage(user.id, "review"),
  ]);

  const remaining = remainingToday(limits, usage.userDay, "review");

  return (
    <main className={`${pageClass} max-w-3xl`}>
      <div className="fade-up flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className={h1Class}>Revisión con IA</h1>
          <p className={`${mutedText} mt-1 max-w-xl`}>
            Claude lee tus operaciones, tus notas y tu plan, y te señala patrones en tu conducta.
            Revisa tu proceso; no da señales ni consejos de inversión.
          </p>
        </div>
        {limits.enabled && (
          <span className={remaining > 0 ? badge.brand : badge.warn}>
            {remaining} de {limits.userDaily} revisiones hoy
          </span>
        )}
      </div>

      {!limits.enabled && (
        <p className={`${noticeWarn} mt-6`}>La revisión con IA está desactivada temporalmente.</p>
      )}

      {myAccounts.length === 0 ? (
        <div className={`${card} fade-up mt-6 p-6`}>
          <p className={mutedText}>Primero necesitas una cuenta con operaciones.</p>
          <Link href="/accounts" className={`${primaryButton} mt-4`}>
            Crear una cuenta
          </Link>
        </div>
      ) : (
        <form
          action={requestReview}
          className={`${card} fade-up mt-6 grid gap-4 p-5 sm:grid-cols-2 sm:p-6`}
          style={{ "--i": 1 } as React.CSSProperties}
        >
          <div>
            <label htmlFor="accountId" className={labelClass}>
              Cuenta
            </label>
            <select id="accountId" name="accountId" required className={inputClass}>
              {myAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.type === "DEMO" ? "demo" : "real"})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="period" className={labelClass}>
              Periodo
            </label>
            <select id="period" name="period" defaultValue="30" className={inputClass}>
              <option value="7">Últimos 7 días</option>
              <option value="30">Últimos 30 días</option>
              <option value="90">Últimos 90 días</option>
              <option value="all">Todo el historial</option>
            </select>
          </div>

          <p className="text-xs text-muted sm:col-span-2">
            Al generar la revisión se envían a la API de Claude tus operaciones del periodo, tus
            motivos y notas, y tu plan. No se envían nombres de cuenta ni identificadores. Límite:{" "}
            {limits.userDaily} revisiones cada 24 horas.
          </p>

          {error && (
            <p role="alert" className={`${noticeError} sm:col-span-2`}>
              {error}
            </p>
          )}
          {ok && (
            <p role="status" className={`${noticeOk} sm:col-span-2`}>
              Revisión lista. Aparece primera en la lista de abajo.
            </p>
          )}

          <div className="sm:col-span-2">
            <SubmitButton
              pendingText="Analizando tus operaciones, puede tardar hasta un minuto..."
              className={primaryButton}
            >
              <IconSparkles className="size-4" />
              Generar revisión
            </SubmitButton>
          </div>
        </form>
      )}

      <h2 className={`${h2Class} mt-12`}>Revisiones anteriores</h2>
      {past.length === 0 ? (
        <p className={`${mutedText} mt-3`}>Aún no has generado ninguna revisión.</p>
      ) : (
        <div className="mt-4 space-y-4">
          {past.map(({ review: r, accountName, accountType }, index) => {
            const f = r.findings as StoredFindings;
            return (
              <details
                key={r.id}
                open={index === 0}
                className={`${card} group fade-up p-4 sm:p-5`}
                style={{ "--i": index + 2 } as React.CSSProperties}
              >
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 text-sm font-semibold">
                  <span className="grid size-7 place-items-center rounded-lg bg-brand/10 text-brand">
                    <IconSparkles className="size-4" />
                  </span>
                  <span>
                    {accountName ?? "Cuenta eliminada"}
                    {accountType ? ` (${accountType === "DEMO" ? "demo" : "real"})` : ""}
                  </span>
                  <span className="font-normal text-muted">
                    {r.periodStart} a {r.periodEnd}, {f.tradeCount} operaciones
                  </span>
                </summary>

                <div className="mt-5 space-y-6 text-sm leading-relaxed">
                  <p className="text-base">{r.summary}</p>

                  {f.strengths.length > 0 && (
                    <section>
                      <h3 className="font-display font-semibold text-gain">Lo que haces bien</h3>
                      <ul className="mt-2 space-y-2">
                        {f.strengths.map((s, i) => (
                          <li key={i}>
                            <span className="font-semibold">{s.title}.</span> {s.detail}
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {f.patterns.length > 0 && (
                    <section>
                      <h3 className="font-display font-semibold text-warn">Patrones que se repiten</h3>
                      <ul className="mt-2 space-y-3">
                        {f.patterns.map((p, i) => (
                          <li key={i}>
                            <span className={`${severityBadge[p.severity]} mr-2`}>{p.severity}</span>
                            <span className="font-semibold">{p.title}.</span> {p.detail}
                            {p.trades.length > 0 && (
                              <span className="ml-1 text-muted">
                                Ver:{" "}
                                {p.trades.map((t, j) => (
                                  <span key={t.id}>
                                    {j > 0 && ", "}
                                    <Link href={`/trades/${t.id}`} className="text-brand underline underline-offset-4">
                                      #{t.ref}
                                    </Link>
                                  </span>
                                ))}
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {f.suggestions.length > 0 && (
                    <section>
                      <h3 className="font-display font-semibold text-brand">Qué probar</h3>
                      <ul className="mt-2 list-disc space-y-2 pl-5 marker:text-brand">
                        {f.suggestions.map((s, i) => (
                          <li key={i}>
                            <span className="font-semibold">{s.action}</span> {s.why}
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {f.caveats.length > 0 && (
                    <section className="rounded-xl bg-surface-2 p-4 text-muted">
                      <h3 className="font-semibold text-fg">Límites de este análisis</h3>
                      <ul className="mt-1 list-disc space-y-1 pl-5">
                        {f.caveats.map((c, i) => (
                          <li key={i}>{c}</li>
                        ))}
                      </ul>
                    </section>
                  )}

                  <p className="text-xs text-muted">
                    Generado el {formatDateTime(r.createdAt)} con {r.model}. Análisis automático de
                    tus propios registros: no es asesoría financiera, y puede equivocarse.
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
