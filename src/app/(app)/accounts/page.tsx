import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { accounts } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { inputClass, labelClass, primaryButton } from "@/lib/ui";
import { createAccount } from "./actions";

export default async function AccountsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await requireUser();
  const { error } = await searchParams;

  const rows = await db
    .select()
    .from(accounts)
    .where(eq(accounts.userId, user.id))
    .orderBy(desc(accounts.createdAt));

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Cuentas</h1>
      <p className="mt-1 text-sm text-stone-600">
        Separa tus cuentas demo de las reales para que sus resultados no se mezclen.
      </p>

      {rows.length === 0 ? (
        <p className="mt-6 text-sm text-stone-600">
          Aún no tienes cuentas. Crea la primera abajo para poder registrar operaciones.
        </p>
      ) : (
        <ul className="mt-6 divide-y divide-stone-200 rounded-md border border-stone-200 bg-white text-sm">
          {rows.map((a) => (
            <li key={a.id} className="flex items-center justify-between px-4 py-3">
              <div>
                <p className="font-medium">{a.name}</p>
                <p className="text-stone-600">
                  {a.broker ? `${a.broker}, ` : ""}
                  {a.platform}, {a.currency}
                </p>
              </div>
              <span className="text-stone-600">
                {a.type === "DEMO" ? "Demo" : "Real"}
              </span>
            </li>
          ))}
        </ul>
      )}

      <h2 className="mt-10 text-lg font-semibold">Nueva cuenta</h2>
      <form action={createAccount} className="mt-4 grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="name" className={labelClass}>
            Nombre
          </label>
          <input
            id="name"
            name="name"
            required
            maxLength={60}
            placeholder="Ej. Pepperstone real"
            className={inputClass}
          />
        </div>

        <div>
          <label htmlFor="broker" className={labelClass}>
            Broker (opcional)
          </label>
          <input id="broker" name="broker" maxLength={60} className={inputClass} />
        </div>

        <div>
          <label htmlFor="currency" className={labelClass}>
            Moneda de la cuenta
          </label>
          <input
            id="currency"
            name="currency"
            defaultValue="USD"
            maxLength={3}
            required
            className={inputClass}
          />
        </div>

        <div>
          <label htmlFor="platform" className={labelClass}>
            Plataforma
          </label>
          <select id="platform" name="platform" defaultValue="MT5" className={inputClass}>
            <option value="MT4">MT4</option>
            <option value="MT5">MT5</option>
            <option value="MANUAL">Manual</option>
          </select>
        </div>

        <div>
          <label htmlFor="type" className={labelClass}>
            Tipo
          </label>
          <select id="type" name="type" defaultValue="DEMO" className={inputClass}>
            <option value="DEMO">Demo</option>
            <option value="REAL">Real</option>
          </select>
        </div>

        {error && (
          <p role="alert" className="text-sm text-red-700 sm:col-span-2">
            {error}
          </p>
        )}

        <div className="sm:col-span-2">
          <button type="submit" className={primaryButton}>
            Crear cuenta
          </button>
        </div>
      </form>
    </main>
  );
}
