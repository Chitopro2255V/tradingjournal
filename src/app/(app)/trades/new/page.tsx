import Link from "next/link";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { accounts } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { DateTimeField } from "@/components/datetime-field";
import { inputClass, labelClass, primaryButton } from "@/lib/ui";
import { emotionOptions } from "@/lib/trade-options";
import { createTrade } from "../actions";

export default async function NewTradePage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await requireUser();
  const { error } = await searchParams;

  const myAccounts = await db
    .select()
    .from(accounts)
    .where(eq(accounts.userId, user.id));

  if (myAccounts.length === 0) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-2xl font-semibold tracking-tight">Nueva operación</h1>
        <p className="mt-4 text-sm text-stone-600">
          Antes de registrar una operación necesitas una cuenta.{" "}
          <Link href="/accounts" className="underline underline-offset-4">
            Crear mi primera cuenta
          </Link>
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Nueva operación</h1>

      <form action={createTrade} className="mt-6 grid gap-4 sm:grid-cols-2">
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

        <div>
          <label htmlFor="volume" className={labelClass}>
            Lotes
          </label>
          <input
            id="volume"
            name="volume"
            required
            inputMode="decimal"
            placeholder="0.01"
            className={inputClass}
          />
        </div>

        <DateTimeField name="openedAt" label="Apertura" required />

        <div>
          <label htmlFor="entryPrice" className={labelClass}>
            Precio de entrada
          </label>
          <input
            id="entryPrice"
            name="entryPrice"
            required
            inputMode="decimal"
            className={inputClass}
          />
        </div>

        <div>
          <label htmlFor="stopLoss" className={labelClass}>
            Stop loss (opcional)
          </label>
          <input id="stopLoss" name="stopLoss" inputMode="decimal" className={inputClass} />
        </div>

        <div>
          <label htmlFor="takeProfit" className={labelClass}>
            Take profit (opcional)
          </label>
          <input
            id="takeProfit"
            name="takeProfit"
            inputMode="decimal"
            className={inputClass}
          />
        </div>

        <DateTimeField name="closedAt" label="Cierre (vacío si sigue abierta)" />

        <div>
          <label htmlFor="exitPrice" className={labelClass}>
            Precio de salida
          </label>
          <input
            id="exitPrice"
            name="exitPrice"
            inputMode="decimal"
            className={inputClass}
          />
        </div>

        <div>
          <label htmlFor="profit" className={labelClass}>
            Resultado (en la moneda de la cuenta)
          </label>
          <input
            id="profit"
            name="profit"
            inputMode="decimal"
            placeholder="-2.50"
            className={inputClass}
          />
        </div>

        <div>
          <label htmlFor="commission" className={labelClass}>
            Comisión
          </label>
          <input
            id="commission"
            name="commission"
            inputMode="decimal"
            placeholder="0"
            className={inputClass}
          />
        </div>

        <div>
          <label htmlFor="swap" className={labelClass}>
            Swap
          </label>
          <input id="swap" name="swap" inputMode="decimal" placeholder="0" className={inputClass} />
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="reason" className={labelClass}>
            ¿Por qué entraste?
          </label>
          <textarea
            id="reason"
            name="reason"
            rows={3}
            maxLength={2000}
            className={inputClass}
          />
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

        <div className="sm:col-span-2">
          <label htmlFor="notes" className={labelClass}>
            Reflexión después de cerrar
          </label>
          <textarea id="notes" name="notes" rows={3} maxLength={2000} className={inputClass} />
        </div>

        {error && (
          <p role="alert" className="text-sm text-red-700 sm:col-span-2">
            {error}
          </p>
        )}

        <div className="flex gap-3 sm:col-span-2">
          <button type="submit" className={primaryButton}>
            Guardar operación
          </button>
          <Link
            href="/trades"
            className="rounded-md border border-stone-300 bg-white px-4 py-2 text-sm hover:bg-stone-100"
          >
            Cancelar
          </Link>
        </div>
      </form>
    </main>
  );
}
