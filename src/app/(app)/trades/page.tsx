import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { accounts, trades } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { formatDateTime, formatMoney } from "@/lib/format";
import { primaryButton, secondaryButton } from "@/lib/ui";
import { deleteTrade } from "./actions";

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
    <main className="mx-auto max-w-5xl px-4 py-10">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Operaciones</h1>
        <Link href="/trades/new" className={primaryButton}>
          Nueva operación
        </Link>
      </div>

      {rows.length === 0 ? (
        <p className="mt-8 text-sm text-stone-600">
          Aún no hay operaciones. Registra la primera con &quot;Nueva operación&quot;.
        </p>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-md border border-stone-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-stone-200 text-stone-600">
              <tr>
                <th className="px-3 py-2 font-medium">Apertura</th>
                <th className="px-3 py-2 font-medium">Cuenta</th>
                <th className="px-3 py-2 font-medium">Par</th>
                <th className="px-3 py-2 font-medium">Lado</th>
                <th className="px-3 py-2 text-right font-medium">Lotes</th>
                <th className="px-3 py-2 text-right font-medium">Entrada</th>
                <th className="px-3 py-2 text-right font-medium">Salida</th>
                <th className="px-3 py-2 text-right font-medium">Resultado</th>
                <th className="px-3 py-2 font-medium">¿Seguiste el plan?</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200">
              {rows.map(({ trade: t, accountName }) => {
                // Resultado neto = beneficio + comisión + swap (solo para mostrar).
                const net =
                  t.profit === null
                    ? null
                    : Number(t.profit) + Number(t.commission) + Number(t.swap);

                return (
                  <tr key={t.id}>
                    <td className="whitespace-nowrap px-3 py-2">
                      {formatDateTime(t.openedAt)}
                    </td>
                    <td className="px-3 py-2">{accountName}</td>
                    <td className="px-3 py-2 font-medium">{t.symbol}</td>
                    <td className="px-3 py-2">{t.side === "BUY" ? "Compra" : "Venta"}</td>
                    <td className="px-3 py-2 text-right">{t.volume}</td>
                    <td className="px-3 py-2 text-right">{t.entryPrice}</td>
                    <td className="px-3 py-2 text-right">{t.exitPrice ?? "—"}</td>
                    <td
                      className={`px-3 py-2 text-right font-medium ${
                        net === null
                          ? ""
                          : net > 0
                          ? "text-emerald-800"
                          : net < 0
                          ? "text-red-700"
                          : ""
                      }`}
                    >
                      {formatMoney(net)}
                    </td>
                    <td className="px-3 py-2">
                      {t.followedPlan === null ? "—" : t.followedPlan ? "Sí" : "No"}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex justify-end gap-2">
                        <Link href={`/trades/${t.id}`} className={secondaryButton}>
                          Diario
                        </Link>
                        <form action={deleteTrade}>
                          <input type="hidden" name="id" value={t.id} />
                          <button type="submit" className={secondaryButton}>
                            Borrar
                          </button>
                        </form>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
