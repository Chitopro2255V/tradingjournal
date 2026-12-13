import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { accounts, trades } from "@/db/schema";
import { AccountSelect } from "@/components/account-select";
import { CountUp } from "@/components/count-up";
import { EquityChart } from "@/components/equity-chart";
import {
  IconBolt,
  IconRepeat,
  IconScale,
  IconTarget,
  IconTrendDown,
  IconTrendUp,
  IconUpload,
} from "@/components/icons";
import { requireUser } from "@/lib/auth";
import { formatDay, formatMoney, formatPercent } from "@/lib/format";
import { computeMetrics, groupBy, sessionOf } from "@/lib/metrics";
import type { Group } from "@/lib/metrics/breakdown";
import { emotionOptions } from "@/lib/trade-options";
import {
  card,
  cardHover,
  h1Class,
  h2Class,
  mutedText,
  noticeWarn,
  pageClass,
  primaryButton,
  secondaryButton,
} from "@/lib/ui";

const emotionLabel: Record<string, string> = Object.fromEntries(
  emotionOptions.map((o) => [o.value, o.label])
);

type Tone = "brand" | "gain" | "loss" | "warn" | "info";
const chip: Record<Tone, string> = {
  brand: "bg-brand/10 text-brand",
  gain: "bg-gain/10 text-gain",
  loss: "bg-loss/10 text-loss",
  warn: "bg-warn/10 text-warn",
  info: "bg-info/10 text-info",
};

const delay = (i: number) => ({ "--i": i }) as React.CSSProperties;

function Kpi({
  i,
  label,
  hint,
  tone,
  icon,
  children,
}: {
  i: number;
  label: string;
  hint?: string;
  tone: Tone;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className={`${cardHover} fade-up p-4`} style={delay(i)}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted">{label}</p>
        <span className={`grid size-8 shrink-0 place-items-center rounded-lg ${chip[tone]}`}>
          {icon}
        </span>
      </div>
      <p className="mt-3 font-display text-2xl font-bold tracking-tight tabular-nums">{children}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

function WinRateCard({ i, rate, wins, losses }: { i: number; rate: number; wins: number; losses: number }) {
  const r = 30;
  const c = 2 * Math.PI * r;
  const good = rate >= 0.5;
  return (
    <div className={`${cardHover} fade-up flex items-center gap-4 p-4`} style={delay(i)}>
      <svg viewBox="0 0 80 80" className="size-20 shrink-0 -rotate-90" aria-hidden="true">
        <circle cx="40" cy="40" r={r} fill="none" strokeWidth="8" className="stroke-surface-2" />
        <circle
          cx="40"
          cy="40"
          r={r}
          fill="none"
          strokeWidth="8"
          strokeLinecap="round"
          className={`ring ${good ? "stroke-gain" : "stroke-warn"}`}
          style={
            {
              strokeDasharray: c,
              strokeDashoffset: c * (1 - rate),
              "--ring-full": c,
            } as React.CSSProperties
          }
        />
      </svg>
      <div>
        <p className="text-sm text-muted">Win rate</p>
        <p className="font-display text-2xl font-bold tracking-tight tabular-nums">
          <CountUp value={rate * 100} decimals={1} suffix="%" />
        </p>
        <p className="text-xs text-muted">
          {wins} ganadas, {losses} perdidas
        </p>
      </div>
    </div>
  );
}

function BreakdownCard({ i, title, groups }: { i: number; title: string; groups: Group[] }) {
  if (groups.length === 0) return null;
  const max = Math.max(...groups.map((g) => Math.abs(g.net)), 0.01);

  return (
    <section className={`${card} fade-up p-4 sm:p-5`} style={delay(i)}>
      <h3 className="font-display text-base font-semibold">{title}</h3>
      <ul className="mt-4 space-y-4">
        {groups.map((g) => {
          const width = Math.max(4, (Math.abs(g.net) / max) * 100);
          const up = g.net >= 0;
          return (
            <li key={g.key}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="truncate font-medium">{g.key}</span>
                <span className={`font-semibold tabular-nums ${up ? "text-gain" : "text-loss"}`}>
                  {formatMoney(g.net)}
                </span>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-2">
                <div
                  className={`bar-in h-full rounded-full ${up ? "bg-gain" : "bg-loss"}`}
                  style={{ width: `${width}%` }}
                />
              </div>
              <p className="mt-1 text-xs text-muted">
                {g.count} {g.count === 1 ? "operación" : "operaciones"}, win rate{" "}
                {formatPercent(g.winRate)}
              </p>
            </li>
          );
        })}
      </ul>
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

  const myAccounts = await db
    .select()
    .from(accounts)
    .where(eq(accounts.userId, user.id))
    .orderBy(asc(accounts.createdAt));

  if (myAccounts.length === 0) {
    return (
      <main className={pageClass}>
        <h1 className={h1Class}>Tu panel</h1>
        <div className={`${card} fade-up mt-8 p-8 text-center`}>
          <p className="font-display text-lg font-semibold">Empecemos por tu primera cuenta</p>
          <p className={`${mutedText} mx-auto mt-2 max-w-md`}>
            Crea una cuenta (demo o real) y registra o importa tus operaciones para ver tus
            métricas.
          </p>
          <Link href="/accounts" className={`${primaryButton} mt-5`}>
            Crear mi primera cuenta
          </Link>
        </div>
      </main>
    );
  }

  // Una cuenta a la vez: mezclar demo con real, o monedas distintas, falsea las cifras.
  const selected = myAccounts.find((a) => a.id === account) ?? myAccounts[0];
  const rows = await db.select().from(trades).where(eq(trades.accountId, selected.id));

  const m = computeMetrics(rows);
  const s = m.summary;
  const positive = s.netTotal >= 0;

  const chartData = [
    { label: "Inicio", equity: 0 },
    ...m.curve.map((p) => ({ label: formatDay(p.closedAt), equity: p.equity })),
  ];

  return (
    <main className={pageClass}>
      <div className="fade-up flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className={h1Class}>Tu panel</h1>
          <p className={`${mutedText} mt-1`}>Cómo van tus operaciones, de un vistazo.</p>
        </div>
        <AccountSelect
          accounts={myAccounts.map((a) => ({
            id: a.id,
            label: `${a.name} (${a.type === "DEMO" ? "demo" : "real"}, ${a.currency})`,
          }))}
          selectedId={selected.id}
          basePath="/dashboard"
        />
      </div>

      {s.count === 0 ? (
        <div className={`${card} fade-up mt-8 p-8 text-center`} style={delay(1)}>
          <p className="font-display text-lg font-semibold">Esta cuenta aún no tiene operaciones cerradas</p>
          <p className={`${mutedText} mx-auto mt-2 max-w-md`}>
            Importa tu historial de MT5 o registra una operación a mano para ver tus métricas.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Link href="/import" className={primaryButton}>
              <IconUpload className="size-4" />
              Importar desde MT5
            </Link>
            <Link href="/trades/new" className={secondaryButton}>
              Registrar a mano
            </Link>
          </div>
        </div>
      ) : (
        <>
          {s.count < 30 && (
            <p className={`${noticeWarn} fade-up mt-6`} style={delay(1)}>
              Con menos de 30 operaciones cerradas estas cifras son orientativas, no
              concluyentes: unas pocas operaciones pueden cambiarlas mucho.
            </p>
          )}

          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {/* Resultado neto: tarjeta principal */}
            <div
              className={`fade-up relative overflow-hidden rounded-2xl p-5 text-on-brand shadow-lg sm:col-span-2 ${
                positive
                  ? "bg-linear-to-br from-brand to-brand-2 shadow-brand/25"
                  : "bg-linear-to-br from-loss to-warn shadow-loss/25"
              }`}
              style={delay(1)}
            >
              <div aria-hidden className="pointer-events-none absolute -right-10 -top-10 size-44 rounded-full bg-white/20 blur-2xl" />
              <div className="relative">
                <p className="text-sm font-medium opacity-90">
                  Resultado neto ({selected.currency})
                </p>
                <p className="mt-2 font-display text-5xl font-bold tracking-tight tabular-nums">
                  <CountUp value={s.netTotal} signed />
                </p>
                <p className="mt-3 text-sm opacity-90">
                  {s.count} operaciones cerradas
                  {s.breakeven ? `, ${s.breakeven} en cero` : ""}
                </p>
              </div>
            </div>

            <WinRateCard i={2} rate={s.winRate ?? 0} wins={s.wins} losses={s.losses} />

            <Kpi i={3} label="Profit factor" tone="info" icon={<IconScale className="size-4" />}
              hint={s.profitFactor === null ? "Sin pérdidas aún" : "Ganancias ÷ pérdidas"}>
              {s.profitFactor === null ? "—" : <CountUp value={s.profitFactor} />}
            </Kpi>

            <Kpi i={4} label="Expectativa por operación" tone={(s.expectancy ?? 0) >= 0 ? "gain" : "loss"}
              icon={<IconBolt className="size-4" />} hint="Resultado medio de cada operación">
              {s.expectancy === null ? "—" : <CountUp value={s.expectancy} signed />}
            </Kpi>

            <Kpi i={5} label="R promedio" tone="brand" icon={<IconTarget className="size-4" />}
              hint={`${m.r.count} operaciones con stop. Usa el stop final.`}>
              {m.r.average === null ? "—" : <CountUp value={m.r.average} suffix=" R" />}
            </Kpi>

            <Kpi i={6} label="Drawdown máximo" tone="warn" icon={<IconTrendDown className="size-4" />}
              hint="Mayor caída desde un máximo">
              <CountUp value={m.maxDrawdown} />
            </Kpi>

            <Kpi i={7} label="Pérdidas seguidas" tone={s.maxConsecutiveLosses >= 4 ? "loss" : "info"}
              icon={<IconRepeat className="size-4" />} hint="Racha máxima">
              <CountUp value={s.maxConsecutiveLosses} decimals={0} />
            </Kpi>
          </div>

          <section className={`${card} fade-up mt-6 p-4 sm:p-5`} style={delay(8)}>
            <div className="flex items-center justify-between gap-3">
              <h2 className={h2Class}>Resultado acumulado</h2>
              <span className={`inline-flex items-center gap-1.5 text-sm font-semibold ${positive ? "text-gain" : "text-loss"}`}>
                {positive ? <IconTrendUp className="size-4" /> : <IconTrendDown className="size-4" />}
                {formatMoney(s.netTotal)}
              </span>
            </div>
            <div className="mt-3">
              <EquityChart data={chartData} positive={positive} />
            </div>
          </section>

          <h2 className={`${h2Class} mt-10`}>¿Dónde ganas y dónde pierdes?</h2>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <BreakdownCard i={9} title="Por par" groups={groupBy(rows, (t) => t.symbol)} />
            <BreakdownCard i={10} title="Por sesión de apertura" groups={groupBy(rows, (t) => sessionOf(t.openedAt))} />
            <BreakdownCard
              i={11}
              title="Por cómo te sentías"
              groups={groupBy(rows, (t) =>
                t.emotion ? emotionLabel[t.emotion] ?? t.emotion : "Sin indicar"
              )}
            />
            <BreakdownCard
              i={12}
              title="¿Seguiste tu plan?"
              groups={groupBy(rows, (t) =>
                t.followedPlan === null ? "Sin evaluar" : t.followedPlan ? "Sí" : "No"
              )}
            />
          </div>
        </>
      )}
    </main>
  );
}
