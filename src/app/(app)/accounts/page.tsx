import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { accounts } from "@/db/schema";
import { IconPlus, IconWallet } from "@/components/icons";
import { requireUser } from "@/lib/auth";
import {
  badge,
  card,
  h1Class,
  h2Class,
  inputClass,
  labelClass,
  mutedText,
  noticeError,
  pageClass,
  primaryButton,
} from "@/lib/ui";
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
    <main className={pageClass}>
      <div className="fade-up">
        <h1 className={h1Class}>Cuentas</h1>
        <p className={`${mutedText} mt-1`}>
          Separa tus cuentas demo de las reales para que sus resultados no se mezclen.
        </p>
      </div>

      {rows.length === 0 ? (
        <div className={`${card} fade-up mt-6 p-6 text-center`} style={{ "--i": 1 } as React.CSSProperties}>
          <p className={mutedText}>
            Aún no tienes cuentas. Crea la primera abajo para poder registrar operaciones.
          </p>
        </div>
      ) : (
        <ul className="mt-6 grid gap-3 sm:grid-cols-2">
          {rows.map((a, i) => (
            <li
              key={a.id}
              className={`${card} fade-up flex items-center gap-3 p-4 transition hover:-translate-y-0.5 hover:shadow-md`}
              style={{ "--i": i + 1 } as React.CSSProperties}
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand">
                <IconWallet className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{a.name}</p>
                <p className="truncate text-sm text-muted">
                  {a.broker ? `${a.broker}, ` : ""}
                  {a.platform}, {a.currency}
                </p>
              </div>
              <span className={a.type === "DEMO" ? badge.info : badge.warn}>
                {a.type === "DEMO" ? "Demo" : "Real"}
              </span>
            </li>
          ))}
        </ul>
      )}

      <section className={`${card} fade-up mt-10 p-5 sm:p-6`} style={{ "--i": 3 } as React.CSSProperties}>
        <h2 className={h2Class}>Nueva cuenta</h2>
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
            <p role="alert" className={`${noticeError} sm:col-span-2`}>
              {error}
            </p>
          )}

          <div className="sm:col-span-2">
            <button type="submit" className={primaryButton}>
              <IconPlus className="size-4" />
              Crear cuenta
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}
