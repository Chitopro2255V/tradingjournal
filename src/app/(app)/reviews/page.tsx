import Link from "next/link";
import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { accounts, aiReviews } from "@/db/schema";
import { SubmitButton } from "@/components/submit-button";
import type { StoredFindings } from "@/lib/ai/types";
import { requireUser } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { inputClass, labelClass, primaryButton } from "@/lib/ui";
import { requestReview } from "./actions";

// La llamada a Claude puede tardar; en Vercel esto sube el tiempo máximo de la función.
export const maxDuration = 60;

const severityStyle = {
  alta: "bg-red-100 text-red-800",
  media: "bg-amber-100 text-amber-900",
  baja: "bg-stone-100 text-stone-700",
} as const;

export default async function ReviewsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const user = await requireUser();
  const { error, ok } = await searchParams;

  const myAccounts = await db
    .select()
    .from(accounts)
    .where(eq(accounts.userId, user.id))
    .orderBy(asc(accounts.createdAt));

  const past = await db
    .select({ review: aiReviews, accountName: accounts.name, accountType: accounts.type })
    .from(aiReviews)
    .leftJoin(accounts, eq(aiReviews.accountId, accounts.id))
    .where(eq(aiReviews.userId, user.id))
    .orderBy(desc(aiReviews.createdAt))
    .limit(10);

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Revisión con IA</h1>
      <p className="mt-1 text-sm text-stone-600">
        Claude lee tus operaciones, tus notas y tu plan, y te señala patrones en tu conducta.
        Revisa tu proceso; no da señales ni consejos de inversión.
      </p>

      {myAccounts.length === 0 ? (
        <p className="mt-6 text-sm text-stone-600">
          Primero necesitas una cuenta con operaciones.{" "}
          <Link href="/accounts" className="underline underline-offset-4">
            Crear una cuenta
          </Link>
        </p>
      ) : (
        <form action={requestReview} className="mt-6 grid gap-4 sm:grid-cols-2">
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

          <p className="text-xs text-stone-500 sm:col-span-2">
            Al generar la revisión se envían a la API de Claude tus operaciones del periodo,
            tus motivos y notas, y tu plan. No se envían nombres de cuenta ni identificadores.
            Se permiten 5 revisiones cada 24 horas.
          </p>

          {error && (
            <p role="alert" className="text-sm text-red-700 sm:col-span-2">
              {error}
            </p>
          )}
          {ok && (
            <p
              role="status"
              className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-900 sm:col-span-2"
            >
              Revisión lista. Aparece primera en la lista de abajo.
            </p>
          )}

          <div className="sm:col-span-2">
            <SubmitButton
              pendingText="Analizando tus operaciones, puede tardar hasta un minuto..."
              className={primaryButton}
            >
              Generar revisión
            </SubmitButton>
          </div>
        </form>
      )}

      <h2 className="mt-12 text-lg font-semibold">Revisiones anteriores</h2>
      {past.length === 0 ? (
        <p className="mt-3 text-sm text-stone-600">Aún no has generado ninguna revisión.</p>
      ) : (
        <div className="mt-4 space-y-4">
          {past.map(({ review: r, accountName, accountType }, index) => {
            const f = r.findings as StoredFindings;
            return (
              <details
                key={r.id}
                open={index === 0}
                className="rounded-md border border-stone-200 bg-white p-4"
              >
                <summary className="cursor-pointer text-sm font-medium">
                  {accountName ?? "Cuenta eliminada"}
                  {accountType ? ` (${accountType === "DEMO" ? "demo" : "real"})` : ""}
                  {" · "}
                  {r.periodStart} a {r.periodEnd}
                  {" · "}
                  {f.tradeCount} operaciones
                </summary>

                <div className="mt-4 space-y-5 text-sm">
                  <p>{r.summary}</p>

                  {f.strengths.length > 0 && (
                    <section>
                      <h3 className="font-semibold">Lo que haces bien</h3>
                      <ul className="mt-2 space-y-2">
                        {f.strengths.map((s, i) => (
                          <li key={i}>
                            <span className="font-medium">{s.title}.</span> {s.detail}
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {f.patterns.length > 0 && (
                    <section>
                      <h3 className="font-semibold">Patrones que se repiten</h3>
                      <ul className="mt-2 space-y-3">
                        {f.patterns.map((p, i) => (
                          <li key={i}>
                            <span
                              className={`mr-2 rounded px-1.5 py-0.5 text-xs font-medium ${severityStyle[p.severity]}`}
                            >
                              {p.severity}
                            </span>
                            <span className="font-medium">{p.title}.</span> {p.detail}
                            {p.trades.length > 0 && (
                              <span className="ml-1 text-stone-500">
                                Ver:{" "}
                                {p.trades.map((t, j) => (
                                  <span key={t.id}>
                                    {j > 0 && ", "}
                                    <Link
                                      href={`/trades/${t.id}`}
                                      className="underline underline-offset-4"
                                    >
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
                      <h3 className="font-semibold">Qué probar</h3>
                      <ul className="mt-2 list-disc space-y-2 pl-5">
                        {f.suggestions.map((s, i) => (
                          <li key={i}>
                            <span className="font-medium">{s.action}</span> {s.why}
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {f.caveats.length > 0 && (
                    <section className="rounded-md bg-stone-50 p-3 text-stone-700">
                      <h3 className="font-semibold">Límites de este análisis</h3>
                      <ul className="mt-1 list-disc space-y-1 pl-5">
                        {f.caveats.map((c, i) => (
                          <li key={i}>{c}</li>
                        ))}
                      </ul>
                    </section>
                  )}

                  <p className="text-xs text-stone-500">
                    Generado el {formatDateTime(r.createdAt)} con {r.model}. Análisis automático
                    de tus propios registros: no es asesoría financiera, y puede equivocarse.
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
