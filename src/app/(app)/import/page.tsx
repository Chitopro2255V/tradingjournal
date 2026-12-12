import Link from "next/link";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { accounts } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { inputClass, labelClass, primaryButton } from "@/lib/ui";
import { importMt5Report } from "./actions";

export default async function ImportPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; found?: string; inserted?: string }>;
}) {
  const user = await requireUser();
  const { error, found, inserted } = await searchParams;

  const myAccounts = await db
    .select()
    .from(accounts)
    .where(eq(accounts.userId, user.id));

  const foundN = Number(found);
  const insertedN = Number(inserted);
  const showResult =
    found !== undefined &&
    inserted !== undefined &&
    Number.isInteger(foundN) &&
    Number.isInteger(insertedN);

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Importar desde MT5</h1>
      <p className="mt-1 text-sm text-stone-600">
        Sube el informe de historial de MetaTrader 5 y se registran tus operaciones
        cerradas. Si importas el mismo informe dos veces, no se duplican.
      </p>

      {showResult && (
        <div
          role="status"
          className="mt-6 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          Se leyeron {foundN} operaciones: {insertedN} nuevas y {foundN - insertedN} que
          ya estaban registradas.{" "}
          <Link href="/trades" className="underline underline-offset-4">
            Ver operaciones
          </Link>
        </div>
      )}

      <section className="mt-8">
        <h2 className="text-lg font-semibold">Cómo exportar el informe</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-stone-700">
          <li>En MT5 abre la pestaña <strong>Historial</strong> de la caja de herramientas.</li>
          <li>Clic derecho, <strong>Periodo</strong> y elige el rango (por ejemplo, todo el historial).</li>
          <li>Clic derecho otra vez, <strong>Informe</strong> y guárdalo como <strong>HTML</strong>.</li>
        </ol>
      </section>

      {myAccounts.length === 0 ? (
        <p className="mt-8 text-sm text-stone-600">
          Primero necesitas una cuenta.{" "}
          <Link href="/accounts" className="underline underline-offset-4">
            Crear mi primera cuenta
          </Link>
        </p>
      ) : (
        <form action={importMt5Report} className="mt-8 grid gap-4">
          <div>
            <label htmlFor="accountId" className={labelClass}>
              Cuenta destino
            </label>
            <select id="accountId" name="accountId" required className={inputClass}>
              {myAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.type === "DEMO" ? "demo" : "real"}, {a.platform})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="serverOffsetHours" className={labelClass}>
              Desfase horario del servidor de tu broker (horas respecto a UTC)
            </label>
            <input
              id="serverOffsetHours"
              name="serverOffsetHours"
              required
              inputMode="decimal"
              placeholder="2"
              className={inputClass}
            />
            <p className="mt-1 text-xs text-stone-500">
              El informe usa la hora del servidor del broker, no la tuya. Mira la hora
              que marca el Observador de mercado de MT5 y compárala con la hora UTC
              actual: si el servidor va 2 horas por delante, escribe 2. Algunos
              brokers cambian de desfase en verano; si tu informe abarca ese cambio,
              algunas operaciones pueden quedar corridas una hora.
            </p>
          </div>

          <div>
            <label htmlFor="report" className={labelClass}>
              Archivo del informe (.html)
            </label>
            <input
              id="report"
              name="report"
              type="file"
              accept=".html,.htm"
              required
              className="mt-1 block w-full text-sm file:mr-3 file:rounded-md file:border file:border-stone-300 file:bg-white file:px-3 file:py-1.5 file:text-sm hover:file:bg-stone-100"
            />
          </div>

          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}

          <div>
            <button type="submit" className={primaryButton}>
              Importar operaciones
            </button>
          </div>
        </form>
      )}
    </main>
  );
}
