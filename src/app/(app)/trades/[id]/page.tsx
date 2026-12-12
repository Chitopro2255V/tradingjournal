import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { accounts, trades } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { formatDateTime, formatMoney } from "@/lib/format";
import { emotionOptions } from "@/lib/trade-options";
import { inputClass, labelClass, primaryButton } from "@/lib/ui";
import { updateTradeJournal } from "../actions";

export default async function TradeDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const { error, saved } = await searchParams;

  if (!z.string().uuid().safeParse(id).success) notFound();

  // Solo se muestra si la operación es de una cuenta del usuario.
  const [row] = await db
    .select({ trade: trades, accountName: accounts.name })
    .from(trades)
    .innerJoin(accounts, eq(trades.accountId, accounts.id))
    .where(and(eq(trades.id, id), eq(accounts.userId, user.id)));

  if (!row) notFound();
  const { trade: t, accountName } = row;

  const net =
    t.profit === null
      ? null
      : Number(t.profit) + Number(t.commission) + Number(t.swap);

  const summary: { label: string; value: string }[] = [
    { label: "Cuenta", value: accountName },
    { label: "Par", value: t.symbol },
    { label: "Dirección", value: t.side === "BUY" ? "Compra" : "Venta" },
    { label: "Lotes", value: t.volume },
    { label: "Apertura", value: formatDateTime(t.openedAt) },
    { label: "Cierre", value: formatDateTime(t.closedAt) },
    { label: "Entrada", value: t.entryPrice },
    { label: "Salida", value: t.exitPrice ?? "—" },
    { label: "Stop loss", value: t.stopLoss ?? "—" },
    { label: "Take profit", value: t.takeProfit ?? "—" },
    { label: "Resultado neto", value: formatMoney(net) },
  ];

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <Link
        href="/trades"
        className="text-sm text-stone-600 underline underline-offset-4 hover:text-stone-900"
      >
        Volver a operaciones
      </Link>

      <h1 className="mt-4 text-2xl font-semibold tracking-tight">
        {t.symbol} · {t.side === "BUY" ? "Compra" : "Venta"}
      </h1>

      <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-3 rounded-md border border-stone-200 bg-white p-4 text-sm sm:grid-cols-3">
        {summary.map((item) => (
          <div key={item.label}>
            <dt className="text-stone-500">{item.label}</dt>
            <dd className="font-medium">{item.value}</dd>
          </div>
        ))}
      </dl>

      <h2 className="mt-10 text-lg font-semibold">Diario de esta operación</h2>

      {saved && (
        <p
          role="status"
          className="mt-3 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-900"
        >
          Cambios guardados.
        </p>
      )}

      <form action={updateTradeJournal} className="mt-4 grid gap-4 sm:grid-cols-2">
        <input type="hidden" name="id" value={t.id} />

        <div className="sm:col-span-2">
          <label htmlFor="reason" className={labelClass}>
            ¿Por qué entraste?
          </label>
          <textarea
            id="reason"
            name="reason"
            rows={3}
            maxLength={2000}
            defaultValue={t.reason ?? ""}
            className={inputClass}
          />
        </div>

        <div>
          <label htmlFor="emotion" className={labelClass}>
            ¿Cómo te sentías?
          </label>
          <select
            id="emotion"
            name="emotion"
            defaultValue={t.emotion ?? ""}
            className={inputClass}
          >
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
          <select
            id="followedPlan"
            name="followedPlan"
            defaultValue={
              t.followedPlan === null ? "" : t.followedPlan ? "yes" : "no"
            }
            className={inputClass}
          >
            <option value="">Sin evaluar</option>
            <option value="yes">Sí</option>
            <option value="no">No</option>
          </select>
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="notes" className={labelClass}>
            Reflexión después de cerrar
          </label>
          <textarea
            id="notes"
            name="notes"
            rows={4}
            maxLength={2000}
            defaultValue={t.notes ?? ""}
            className={inputClass}
          />
        </div>

        {error && (
          <p role="alert" className="text-sm text-red-700 sm:col-span-2">
            {error}
          </p>
        )}

        <div className="sm:col-span-2">
          <button type="submit" className={primaryButton}>
            Guardar diario
          </button>
        </div>
      </form>
    </main>
  );
}
