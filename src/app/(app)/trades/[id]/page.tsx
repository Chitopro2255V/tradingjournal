import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { accounts, setups, trades } from "@/db/schema";
import { SetupField } from "@/components/setup-field";
import { SubmitButton } from "@/components/submit-button";
import { requireUser } from "@/lib/auth";
import { formatDateTime, formatMoney } from "@/lib/format";
import { listSetupNames } from "@/lib/setups";
import { emotionOptions } from "@/lib/trade-options";
import {
  badge,
  card,
  h1Class,
  h2Class,
  inputClass,
  labelClass,
  noticeError,
  noticeOk,
  pageClass,
  primaryButton,
} from "@/lib/ui";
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
  const [[row], setupNames] = await Promise.all([
    db
      .select({ trade: trades, accountName: accounts.name, setupName: setups.name })
      .from(trades)
      .innerJoin(accounts, eq(trades.accountId, accounts.id))
      .leftJoin(setups, eq(trades.setupId, setups.id))
      .where(and(eq(trades.id, id), eq(accounts.userId, user.id))),
    listSetupNames(user.id),
  ]);

  if (!row) notFound();
  const { trade: t, accountName, setupName } = row;

  const net =
    t.profit === null ? null : Number(t.profit) + Number(t.commission) + Number(t.swap);

  const summary: { label: string; value: string }[] = [
    { label: "Cuenta", value: accountName },
    { label: "Lotes", value: t.volume },
    { label: "Apertura", value: formatDateTime(t.openedAt) },
    { label: "Cierre", value: formatDateTime(t.closedAt) },
    { label: "Entrada", value: t.entryPrice },
    { label: "Salida", value: t.exitPrice ?? "—" },
    { label: "Stop loss", value: t.stopLoss ?? "—" },
    { label: "Take profit", value: t.takeProfit ?? "—" },
  ];

  return (
    <main className={`${pageClass} max-w-3xl`}>
      <Link href="/trades" className="text-sm text-muted underline-offset-4 hover:text-fg hover:underline">
        Volver a operaciones
      </Link>

      <div className="fade-up mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className={h1Class}>{t.symbol}</h1>
          <span className={t.side === "BUY" ? badge.info : badge.warn}>
            {t.side === "BUY" ? "Compra" : "Venta"}
          </span>
        </div>
        <p
          className={`font-display text-3xl font-bold tabular-nums ${
            net === null || net === 0 ? "text-muted" : net > 0 ? "text-gain" : "text-loss"
          }`}
        >
          {formatMoney(net)}
        </p>
      </div>

      <dl
        className={`${card} fade-up mt-6 grid grid-cols-2 gap-x-6 gap-y-4 p-5 text-sm sm:grid-cols-4`}
        style={{ "--i": 1 } as React.CSSProperties}
      >
        {summary.map((item) => (
          <div key={item.label}>
            <dt className="text-muted">{item.label}</dt>
            <dd className="mt-0.5 font-semibold tabular-nums">{item.value}</dd>
          </div>
        ))}
      </dl>

      <section className={`${card} fade-up mt-6 p-5 sm:p-6`} style={{ "--i": 2 } as React.CSSProperties}>
        <h2 className={h2Class}>Diario de esta operación</h2>

        {saved && (
          <p role="status" className={`${noticeOk} mt-4`}>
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
            <select id="emotion" name="emotion" defaultValue={t.emotion ?? ""} className={inputClass}>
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
              defaultValue={t.followedPlan === null ? "" : t.followedPlan ? "yes" : "no"}
              className={inputClass}
            >
              <option value="">Sin evaluar</option>
              <option value="yes">Sí</option>
              <option value="no">No</option>
            </select>
          </div>

          <SetupField names={setupNames} defaultValue={setupName ?? ""} />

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
            <p role="alert" className={`${noticeError} sm:col-span-2`}>
              {error}
            </p>
          )}

          <div className="sm:col-span-2">
            <SubmitButton pendingText="Guardando..." className={primaryButton}>
              Guardar diario
            </SubmitButton>
          </div>
        </form>
      </section>
    </main>
  );
}
