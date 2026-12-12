import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { tradingPlans } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { inputClass, labelClass, primaryButton } from "@/lib/ui";
import { savePlan } from "./actions";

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
    <main className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Mi plan de trading</h1>
      <p className="mt-1 text-sm text-stone-600">
        La revisión con IA compara lo que hiciste con lo que tu plan dice. Un plan claro
        hace que sus observaciones sean mucho más útiles.
      </p>

      <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-stone-600">
        <li>Qué configuraciones operas y cuáles no.</li>
        <li>Cuánto arriesgas por operación y tu pérdida máxima diaria.</li>
        <li>En qué horarios operas.</li>
        <li>Qué haces después de una pérdida o de una racha mala.</li>
      </ul>

      {plan && (
        <p className="mt-4 text-xs text-stone-500">
          Versión {plan.version}, guardada el {formatDateTime(plan.createdAt)}.
        </p>
      )}

      {saved && (
        <p
          role="status"
          className="mt-4 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-900"
        >
          Plan guardado.
        </p>
      )}

      <form action={savePlan} className="mt-4 grid gap-4">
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
        </div>

        <p className="text-xs text-stone-500">
          Este texto se envía a la API de Claude cuando generas una revisión. No incluyas
          datos personales ni de acceso.
        </p>

        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}

        <div>
          <button type="submit" className={primaryButton}>
            Guardar plan
          </button>
        </div>
      </form>
    </main>
  );
}
