import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { accounts, trades } from "@/db/schema";
import { ConfirmButton } from "@/components/confirm-button";
import { IconList, IconPlus, IconUpload } from "@/components/icons";
import { requireUser } from "@/lib/auth";
import { formatDateTime, formatMoney } from "@/lib/format";
import { badge, card, dangerButton, h1Class, mutedText, pageClass, primaryButton, secondaryButton } from "@/lib/ui";
import { deleteTrade } from "./actions";

const th = "px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted";

export default async function TradesPage() {
  const user = await requireUser();

  // Solo operaciones de cuentas que pertenecen al usuario.
  const rows = await db
    .select({ trade: trades, accountName: accounts.name })
    .from(trades)
    .innerJoin(accounts, eq(trades.accountId, accounts.id))
    .where(eq(accounts.userId, user.id))
    .orderBy(desc(trades.openedAt))
    .limit(100);

  return (
    <main className={pageClass}>
      <div className="fade-up flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className={h1Class}>Operaciones</h1>
          <p className={`${mutedText} mt-1`}>Tus últimas {rows.length || ""} operaciones, de la más reciente a la más antigua.</p>
        </div>
        <div className="flex gap-2">
          <Link href="/import" className={secondaryButton}>
            <IconUpload className="size-4" />
            Importar
          </Link>
          <Link href="/trades/new" className={primaryButton}>
            <IconPlus className="size-4" />
            Nueva operación
          </Link>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className={`${card} fade-up mt-8 p-10 text-center`} style={{ "--i": 1 } as React.CSSProperties}>
          <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-brand/10 text-brand">
            <IconList className="size-6" />
          </span>
          <p className="mt-4 font-display text-lg font-semibold">Aún no hay operaciones</p>
          <p className={`${mutedText} mx-auto mt-1 max-w-sm`}>
            Registra la primera a mano o importa tu historial de MT5 para empezar a medir.
          </p>
        </div>
      ) : (
        <div className={`${card} fade-up mt-6 overflow-hidden`} style={{ "--i": 1 } as React.CSSProperties}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line bg-surface-2/60">
                <tr>
                  <th className={th}>Apertura</th>
                  <th className={th}>Cuenta</th>
                  <th className={th}>Par</th>
                  <th className={th}>Lado</th>
                  <th className={`${th} text-right`}>Lotes</th>
                  <th className={`${th} text-right`}>Entrada</th>
                  <th className={`${th} text-right`}>Salida</th>
                  <th className={`${th} text-right`}>Resultado</th>
                  <th className={th}>Plan</th>
                  <th className={th} />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map(({ trade: t, accountName }) => {
                  // Resultado neto = beneficio + comisión + swap (solo para mostrar).
                  const net =
                    t.profit === null
                      ? null
                      : Number(t.profit) + Number(t.commission) + Number(t.swap);

                  return (
                    <tr key={t.id} className="transition-colors hover:bg-surface-2/60">
                      <td className="whitespace-nowrap px-4 py-3 text-muted">{formatDateTime(t.openedAt)}</td>
                      <td className="px-4 py-3">{accountName}</td>
                      <td className="px-4 py-3 font-semibold">{t.symbol}</td>
                      <td className="px-4 py-3">
                        <span className={t.side === "BUY" ? badge.info : badge.warn}>
                          {t.side === "BUY" ? "Compra" : "Venta"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">{t.volume}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{t.entryPrice}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{t.exitPrice ?? "—"}</td>
                      <td
                        className={`px-4 py-3 text-right font-semibold tabular-nums ${
                          net === null || net === 0 ? "text-muted" : net > 0 ? "text-gain" : "text-loss"
                        }`}
                      >
                        {formatMoney(net)}
                      </td>
                      <td className="px-4 py-3">
                        {t.followedPlan === null ? (
                          <span className="text-muted">—</span>
                        ) : t.followedPlan ? (
                          <span className={badge.gain}>Sí</span>
                        ) : (
                          <span className={badge.loss}>No</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1">
                          <Link href={`/trades/${t.id}`} className={secondaryButton}>
                            Diario
                          </Link>
                          <form action={deleteTrade}>
                            <input type="hidden" name="id" value={t.id} />
                            <ConfirmButton
                              message="¿Borrar esta operación? Se pierden también sus notas del diario."
                              className={dangerButton}
                            >
                              Borrar
                            </ConfirmButton>
                          </form>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </main>
  );
}
