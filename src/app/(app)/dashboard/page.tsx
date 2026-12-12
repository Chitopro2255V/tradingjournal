import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { accounts, trades } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { EquityChart } from "@/components/equity-chart";
import { computeMetrics, groupBy, sessionOf } from "@/lib/metrics";
import type { Group } from "@/lib/metrics/breakdown";
import { formatDay, formatMoney, formatNumber, formatPercent } from "@/lib/format";
import { emotionOptions } from "@/lib/trade-options";
import { inputClass, labelClass, secondaryButton } from "@/lib/ui";

const emotionLabel: Record<string, string> = Object.fromEntries(
  emotionOptions.map((o) => [o.value, o.label])
);

function tone(value: number | null) {
  if (value === null || value === 0) return "";
  return value > 0 ? "text-emerald-800" : "text-red-700";
}

function Kpi({
  label,
  value,
  hint,
  valueClass = "",
}: {
  label: string;
  value: string;
  hint?: string;
  valueClass?: string;
}) {
  return (
    <div className="rounded-md border border-stone-200 bg-white p-4">
      <p className="text-sm text-stone-500">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tracking-tight ${valueClass}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-stone-500">{hint}</p>}
    </div>
  );
}

function BreakdownTable({ title, groups }: { title: string; groups: Group[] }) {
  if (groups.length === 0) return null;
  return (
    <section>
      <h3 className="text-base font-semibold">{title}</h3>
      <div className="mt-2 overflow-x-auto rounded-md border border-stone-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-stone-200 text-stone-600">
            <tr>
              <th className="px-3 py-2 font-medium">Grupo</th>
              <th className="px-3 py-2 text-right font-medium">Operaciones</th>
              <th className="px-3 py-2 text-right font-medium">Win rate</th>
              <th className="px-3 py-2 text-right font-medium">Resultado</th>
              <th className="px-3 py-2 text-right font-medium">Promedio</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-200">
            {groups.map((g) => (
              <tr key={g.key}>
                <td className="px-3 py-2 font-medium">{g.key}</td>
                <td className="px-3 py-2 text-right">{g.count}</td>
                <td className="px-3 py-2 text-right">{formatPercent(g.winRate)}</td>
                <td className={`px-3 py-2 text-right font-medium ${tone(g.net)}`}>
                  {formatMoney(g.net)}
                </td>
                <td className={`px-3 py-2 text-right ${tone(g.avgNet)}`}>
                  {formatMoney(g.avgNet)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ account?: string }>;
}) {
  const user = await requireUser();
  const { account } = await searchParams;

  async function signOut() {
    "use server";
    const supabase = await createClient();
    await supabase.auth.signOut();
    redirect("/login");
  }

  const myAccounts = await db
    .select()
    .from(accounts)
    .where(eq(accounts.userId, user.id))
    .orderBy(asc(accounts.createdAt));

  const header = (
    <div className="flex items-center justify-between">
      <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
      <form action={signOut}>
        <button type="submit" className={secondaryButton}>
          Cerrar sesión
        </button>
      </form>
    </div>
  );

  if (myAccounts.length === 0) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-10">
        {header}
        <p className="mt-6 text-sm text-stone-600">
          Aún no tienes cuentas.{" "}
          <Link href="/accounts" className="underline underline-offset-4">
            Crea la primera
          </Link>{" "}
          y registra o importa tus operaciones para ver tus métricas.
        </p>
      </main>
    );
  }

  // Una cuenta a la vez: mezclar demo con real, o monedas distintas, falsea las cifras.
  const selected = myAccounts.find((a) => a.id === account) ?? myAccounts[0];

  // `selected` viene de las cuentas del usuario, así que sus operaciones son suyas.
  const rows = await db.select().from(trades).where(eq(trades.accountId, selected.id));

  const m = computeMetrics(rows);
  const s = m.summary;

  const chartData = [
    { label: "Inicio", equity: 0 },
    ...m.curve.map((p) => ({ label: formatDay(p.closedAt), equity: p.equity })),
  ];

  return (
    <main className="mx-auto max-w-5xl px-4 py-10">
      {header}

      <form method="get" className="mt-6 flex items-end gap-3">
        <div className="w-full max-w-xs">
          <label htmlFor="account" className={labelClass}>
            Cuenta
          </label>
          <select
            id="account"
            name="account"
            defaultValue={selected.id}
            className={inputClass}
          >
            {myAccounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.type === "DEMO" ? "demo" : "real"}, {a.currency})
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className={secondaryButton}>
          Ver
        </button>
      </form>

      {s.count === 0 ? (
        <p className="mt-8 text-sm text-stone-600">
          Esta cuenta aún no tiene operaciones cerradas.{" "}
          <Link href="/import" className="underline underline-offset-4">
            Importa un informe de MT5
          </Link>{" "}
          o{" "}
          <Link href="/trades/new" className="underline underline-offset-4">
            registra una a mano
          </Link>
          .
        </p>
      ) : (
        <>
          {s.count < 30 && (
            <p className="mt-6 rounded-md border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
              Con menos de 30 operaciones cerradas estas cifras son orientativas, no
              concluyentes: unas pocas operaciones pueden cambiarlas mucho.
            </p>
          )}

          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Kpi
              label={`Resultado neto (${selected.currency})`}
              value={formatMoney(s.netTotal)}
              valueClass={tone(s.netTotal)}
            />
            <Kpi
              label="Operaciones"
              value={String(s.count)}
              hint={`${s.wins} ganadas, ${s.losses} perdidas${
                s.breakeven ? `, ${s.breakeven} en cero` : ""
              }`}
            />
            <Kpi label="Win rate" value={formatPercent(s.winRate)} />
            <Kpi
              label="Profit factor"
              value={formatNumber(s.profitFactor)}
              hint={s.profitFactor === null ? "Sin pérdidas aún" : "Ganancias ÷ pérdidas"}
            />
            <Kpi
              label="Expectativa por operación"
              value={formatMoney(s.expectancy)}
              valueClass={tone(s.expectancy)}
              hint="Resultado medio de cada operación"
            />
            <Kpi
              label="R promedio"
              value={m.r.average === null ? "—" : `${formatNumber(m.r.average)} R`}
              hint={`${m.r.count} operaciones con stop. Usa el stop final del informe.`}
            />
            <Kpi
              label="Drawdown máximo"
              value={m.maxDrawdown.toFixed(2)}
              hint="Mayor caída desde un máximo"
            />
            <Kpi
              label="Pérdidas seguidas"
              value={String(s.maxConsecutiveLosses)}
              hint="Racha máxima"
            />
          </div>

          <section className="mt-8">
            <h2 className="text-lg font-semibold">Resultado acumulado</h2>
            <div className="mt-3 rounded-md border border-stone-200 bg-white p-4">
              <EquityChart data={chartData} />
            </div>
          </section>

          <section className="mt-10">
            <h2 className="text-lg font-semibold">¿Dónde ganas y dónde pierdes?</h2>
            <div className="mt-4 grid gap-6 lg:grid-cols-2">
              <BreakdownTable
                title="Por par"
                groups={groupBy(rows, (t) => t.symbol)}
              />
              <BreakdownTable
                title="Por sesión de apertura"
                groups={groupBy(rows, (t) => sessionOf(t.openedAt))}
              />
              <BreakdownTable
                title="Por cómo te sentías"
                groups={groupBy(rows, (t) =>
                  t.emotion ? emotionLabel[t.emotion] ?? t.emotion : "Sin indicar"
                )}
              />
              <BreakdownTable
                title="¿Seguiste tu plan?"
                groups={groupBy(rows, (t) =>
                  t.followedPlan === null ? "Sin evaluar" : t.followedPlan ? "Sí" : "No"
                )}
              />
            </div>
          </section>
        </>
      )}
    </main>
  );
}
