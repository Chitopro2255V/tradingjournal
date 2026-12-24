import Link from "next/link";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { accounts } from "@/db/schema";
import { DateTimeField } from "@/components/datetime-field";
import { SetupField } from "@/components/setup-field";
import { requireUser } from "@/lib/auth";
import { listSetupNames } from "@/lib/setups";
import { emotionOptions } from "@/lib/trade-options";
import {
  card,
  h1Class,
  h2Class,
  inputClass,
  labelClass,
  mutedText,
  noticeError,
  pageClass,
  primaryButton,
  secondaryButton,
} from "@/lib/ui";
import { createTrade } from "../actions";

function Field({
  id,
  label,
  placeholder,
  required = false,
}: {
  id: string;
  label: string;
  placeholder?: string;
  required?: boolean;
}) {
  return (
    <div>
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <input
        id={id}
        name={id}
        required={required}
        inputMode="decimal"
        placeholder={placeholder}
        className={inputClass}
      />
    </div>
  );
}

export default async function NewTradePage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await requireUser();
  const { error } = await searchParams;

  const [myAccounts, setupNames] = await Promise.all([
    db.select().from(accounts).where(eq(accounts.userId, user.id)),
    listSetupNames(user.id),
  ]);

  if (myAccounts.length === 0) {
    return (
      <main className={pageClass}>
        <h1 className={h1Class}>Nueva operación</h1>
        <div className={`${card} fade-up mt-6 p-6`}>
          <p className={mutedText}>Antes de registrar una operación necesitas una cuenta.</p>
          <Link href="/accounts" className={`${primaryButton} mt-4`}>
            Crear mi primera cuenta
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className={`${pageClass} max-w-3xl`}>
      <div className="fade-up">
        <h1 className={h1Class}>Nueva operación</h1>
        <p className={`${mutedText} mt-1`}>Los precios se guardan exactamente como los escribes.</p>
      </div>

      <form action={createTrade} className="mt-6 space-y-5">
        <section className={`${card} fade-up p-5 sm:p-6`} style={{ "--i": 1 } as React.CSSProperties}>
          <h2 className={h2Class}>La operación</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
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
              <label htmlFor="symbol" className={labelClass}>
                Par
              </label>
              <input
                id="symbol"
                name="symbol"
                required
                maxLength={20}
                placeholder="EURUSD"
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="side" className={labelClass}>
                Dirección
              </label>
              <select id="side" name="side" className={inputClass}>
                <option value="BUY">Compra</option>
                <option value="SELL">Venta</option>
              </select>
            </div>

            <Field id="volume" label="Lotes" placeholder="0.01" required />
            <DateTimeField name="openedAt" label="Apertura" required />
            <Field id="entryPrice" label="Precio de entrada" required />
            <Field id="stopLoss" label="Stop loss (opcional)" />
            <Field id="takeProfit" label="Take profit (opcional)" />
          </div>
        </section>

        <section className={`${card} fade-up p-5 sm:p-6`} style={{ "--i": 2 } as React.CSSProperties}>
          <h2 className={h2Class}>Cierre y resultado</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <DateTimeField name="closedAt" label="Cierre (vacío si sigue abierta)" />
            <Field id="exitPrice" label="Precio de salida" />
            <Field id="profit" label="Resultado (moneda de la cuenta)" placeholder="-2.50" />
            <Field id="commission" label="Comisión" placeholder="0" />
            <Field id="swap" label="Swap" placeholder="0" />
          </div>
        </section>

        <section className={`${card} fade-up p-5 sm:p-6`} style={{ "--i": 3 } as React.CSSProperties}>
          <h2 className={h2Class}>Tu diario</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="reason" className={labelClass}>
                ¿Por qué entraste?
              </label>
              <textarea id="reason" name="reason" rows={3} maxLength={2000} className={inputClass} />
            </div>

            <div>
              <label htmlFor="emotion" className={labelClass}>
                ¿Cómo te sentías?
              </label>
              <select id="emotion" name="emotion" className={inputClass}>
                <option value="">Sin indicar</option>
                {emotionOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="followedPlan" className={labelClass}>
                ¿Seguiste tu plan?
              </label>
              <select id="followedPlan" name="followedPlan" className={inputClass}>
                <option value="">Sin evaluar</option>
                <option value="yes">Sí</option>
                <option value="no">No</option>
              </select>
            </div>

            <SetupField names={setupNames} />

            <div className="sm:col-span-2">
              <label htmlFor="notes" className={labelClass}>
                Reflexión después de cerrar
              </label>
              <textarea id="notes" name="notes" rows={3} maxLength={2000} className={inputClass} />
            </div>
          </div>
        </section>

        {error && (
          <p role="alert" className={noticeError}>
            {error}
          </p>
        )}

        <div className="flex gap-3">
          <button type="submit" className={primaryButton}>
            Guardar operación
          </button>
          <Link href="/trades" className={secondaryButton}>
            Cancelar
          </Link>
        </div>
      </form>
    </main>
  );
}
