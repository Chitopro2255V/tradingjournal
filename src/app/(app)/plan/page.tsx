import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { tradingPlans } from "@/db/schema";
import { SubmitButton } from "@/components/submit-button";
import { requireUser } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import {
  badge,
  card,
  h1Class,
  inputClass,
  labelClass,
  mutedText,
  noticeError,
  noticeOk,
  pageClass,
  primaryButton,
} from "@/lib/ui";
import { savePlan } from "./actions";

const ideas = [
  "Qué configuraciones operas y cuáles no",
  "Cuánto arriesgas por operación y tu pérdida máxima diaria",
  "En qué horarios operas",
  "Qué haces después de una pérdida o de una racha mala",
];

export default async function PlanPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const user = await requireUser();
  const { error, saved } = await searchParams;

  const [plan] = await db
    .select()
    .from(tradingPlans)
    .where(and(eq(tradingPlans.userId, user.id), eq(tradingPlans.isActive, true)))
    .orderBy(desc(tradingPlans.version))
    .limit(1);

  return (
    <main className={`${pageClass} max-w-3xl`}>
      <div className="fade-up flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className={h1Class}>Mi plan de trading</h1>
          <p className={`${mutedText} mt-1`}>
            La revisión con IA compara lo que hiciste con lo que tu plan dice.
          </p>
        </div>
        {plan && <span className={badge.brand}>Versión {plan.version}</span>}
      </div>

      <div className={`${card} fade-up mt-6 p-5 sm:p-6`} style={{ "--i": 1 } as React.CSSProperties}>
        <p className="text-sm font-semibold">Ideas para tu plan</p>
        <ul className="mt-2 grid gap-1.5 text-sm text-muted sm:grid-cols-2">
          {ideas.map((idea) => (
            <li key={idea} className="flex gap-2">
              <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-brand" />
              {idea}
            </li>
          ))}
        </ul>

        {saved && (
          <p role="status" className={`${noticeOk} mt-5`}>
            Plan guardado.
          </p>
        )}

        <form action={savePlan} className="mt-5 grid gap-4">
          <div>
            <label htmlFor="content" className={labelClass}>
              Tu plan
            </label>
            <textarea
              id="content"
              name="content"
              rows={14}
              maxLength={10000}
              required
              defaultValue={plan?.content ?? ""}
              className={inputClass}
            />
            {plan && (
              <p className="mt-1.5 text-xs text-muted">
                Guardado el {formatDateTime(plan.createdAt)}.
              </p>
            )}
          </div>

          <p className="text-xs text-muted">
            Este texto se envía a la API de Claude cuando generas una revisión. No incluyas datos
            personales ni de acceso.
          </p>

          {error && (
            <p role="alert" className={noticeError}>
              {error}
            </p>
          )}

          <div>
            <SubmitButton pendingText="Guardando..." className={primaryButton}>
              Guardar plan
            </SubmitButton>
          </div>
        </form>
      </div>
    </main>
  );
}
