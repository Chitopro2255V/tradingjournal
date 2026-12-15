import type { Metadata } from "next";
import Link from "next/link";
import { CountUp } from "@/components/count-up";
import {
  IconArrowRight,
  IconBolt,
  IconChart,
  IconChat,
  IconCheck,
  IconList,
  IconShield,
  IconSparkles,
  IconTarget,
  IconTrendUp,
  IconUpload,
} from "@/components/icons";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { badge, card, primaryButton, secondaryButton } from "@/lib/ui";

export const metadata: Metadata = {
  title: "Trading Journal: convierte cada operación en aprendizaje",
  description:
    "Importa tu historial de MetaTrader 5, mide lo que importa y deja que la IA te muestre los patrones que repites. Con análisis de mercado y chat.",
};

const delay = (i: number) => ({ "--i": i }) as React.CSSProperties;

const steps = [
  {
    Icon: IconUpload,
    title: "Importa o registra",
    text: "Sube el informe de MetaTrader 5 o anota tus operaciones a mano. Si repites un informe, no se duplican.",
  },
  {
    Icon: IconChart,
    title: "Mide lo que importa",
    text: "Resultado, win rate, R promedio, drawdown y profit factor, calculados sin hojas de cálculo.",
  },
  {
    Icon: IconSparkles,
    title: "Aprende de tu conducta",
    text: "Anota cómo te sentías y si seguiste tu plan. La IA te señala los patrones que se repiten.",
  },
];

const features = [
  {
    Icon: IconUpload,
    tone: "brand",
    title: "Importación desde MT5",
    text: "Lee el informe HTML de tu historial, detecta las operaciones cerradas y evita duplicados.",
  },
  {
    Icon: IconTarget,
    tone: "info",
    title: "Métricas claras",
    text: "R promedio, expectativa, drawdown, racha de pérdidas y profit factor, con desglose por par, sesión y emoción.",
  },
  {
    Icon: IconList,
    tone: "gain",
    title: "Diario de conducta",
    text: "Cada operación guarda tu motivo, tu emoción y si seguiste el plan. Ahí está lo que casi nadie mide.",
  },
  {
    Icon: IconSparkles,
    tone: "warn",
    title: "Revisión con IA",
    text: "Claude lee tus operaciones y notas, y señala patrones con tus propias cifras. No da señales de compra o venta.",
  },
  {
    Icon: IconTrendUp,
    tone: "brand",
    title: "Análisis de mercado",
    text: "Gráfico interactivo de EUR/USD y oro, con un análisis técnico de escenarios y niveles clave.",
  },
  {
    Icon: IconChat,
    tone: "info",
    title: "Chat sobre el análisis",
    text: "Pregunta lo que no entiendas junto al gráfico. Las conversaciones se guardan para retomarlas.",
  },
] as const;

const tone = {
  brand: "bg-brand/10 text-brand",
  info: "bg-info/10 text-info",
  gain: "bg-gain/10 text-gain",
  warn: "bg-warn/10 text-warn",
} as const;

const faq = [
  {
    q: "¿Necesito MetaTrader 5?",
    a: "No. Puedes registrar tus operaciones a mano. La importación automática funciona hoy con el informe de historial de MetaTrader 5.",
  },
  {
    q: "¿La IA me dice qué operar?",
    a: "No. Describe el contexto técnico y plantea escenarios con sus condiciones, con fines educativos. No predice el precio, no da órdenes de compra o venta y no es asesoría financiera.",
  },
  {
    q: "¿Qué pasa con mis datos?",
    a: "Tus operaciones, notas y plan se guardan en tu cuenta y solo tú los ves. Al pedir una revisión con IA, se envían a la API de Claude sin nombres de cuenta ni identificadores.",
  },
  {
    q: "¿Tiene costo?",
    a: "Por ahora no. Las funciones de IA tienen límites diarios para mantener el gasto bajo control.",
  },
];

// Vista previa decorativa del panel, con los números del reporte de ejemplo.
function Preview() {
  return (
    <div className="relative">
      <div
        aria-hidden
        className="absolute -inset-4 -z-10 rounded-[2rem] bg-linear-to-br from-brand/30 to-brand-2/30 blur-2xl"
      />
      <div className={`${card} p-4 shadow-xl shadow-brand/10 sm:p-5`}>
        <div className="flex items-center justify-between">
          <div className="flex gap-1.5" aria-hidden>
            <span className="size-2.5 rounded-full bg-loss/70" />
            <span className="size-2.5 rounded-full bg-warn/70" />
            <span className="size-2.5 rounded-full bg-gain/70" />
          </div>
          <span className={badge.muted}>Datos de ejemplo</span>
        </div>

        <div className="relative mt-4 overflow-hidden rounded-2xl bg-linear-to-br from-brand to-brand-2 p-5 text-on-brand">
          <div aria-hidden className="absolute -right-8 -top-8 size-32 rounded-full bg-white/20 blur-2xl" />
          <p className="relative text-sm font-medium opacity-90">Resultado neto (USD)</p>
          <p className="relative mt-1 font-display text-4xl font-bold tabular-nums">
            <CountUp value={54.25} signed />
          </p>
          <p className="relative mt-1 text-sm opacity-90">7 operaciones cerradas</p>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-3 text-center">
          {[
            { label: "Win rate", value: "57.1%" },
            { label: "Profit factor", value: "6.72" },
            { label: "Drawdown", value: "7.44" },
          ].map((k) => (
            <div key={k.label} className="rounded-xl border border-line bg-surface-2/50 p-3">
              <p className="text-xs text-muted">{k.label}</p>
              <p className="mt-0.5 font-display text-lg font-bold tabular-nums">{k.value}</p>
            </div>
          ))}
        </div>

        <svg viewBox="0 0 300 100" className="mt-4 h-28 w-full text-gain" fill="none" aria-hidden>
          <defs>
            <linearGradient id="preview-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="currentColor" stopOpacity="0.3" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d="M0 75.8 L50 78.4 L100 85 L150 69.9 L200 34.5 L250 37.1 L300 15 V100 H0 Z"
            fill="url(#preview-fill)"
          />
          <path
            d="M0 75.8 L50 78.4 L100 85 L150 69.9 L200 34.5 L250 37.1 L300 15"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength={1}
            className="draw-line"
          />
        </svg>
      </div>

      <span className="float absolute -right-3 top-16 hidden rounded-xl border border-line bg-surface px-3 py-2 text-sm font-semibold shadow-lg sm:flex sm:items-center sm:gap-2">
        <IconSparkles className="size-4 text-brand" />
        Revisión con IA lista
      </span>
      <span className="float-slow absolute -left-4 bottom-10 hidden rounded-xl border border-line bg-surface px-3 py-2 text-sm font-semibold shadow-lg sm:flex sm:items-center sm:gap-2">
        <IconCheck className="size-4 text-gain" />
        7 operaciones importadas
      </span>
    </div>
  );
}

export default function LandingPage() {
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-line bg-surface/75 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5">
          <Link href="/" aria-label="Trading Journal, inicio" className="shrink-0">
            <Logo />
          </Link>

          <nav aria-label="Secciones" className="ml-6 hidden items-center gap-1 md:flex">
            <a href="#como-funciona" className="rounded-xl px-3 py-2 text-sm font-medium text-muted transition hover:bg-surface-2 hover:text-fg">
              Cómo funciona
            </a>
            <a href="#funciones" className="rounded-xl px-3 py-2 text-sm font-medium text-muted transition hover:bg-surface-2 hover:text-fg">
              Funciones
            </a>
            <a href="#preguntas" className="rounded-xl px-3 py-2 text-sm font-medium text-muted transition hover:bg-surface-2 hover:text-fg">
              Preguntas
            </a>
          </nav>

          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            <Link href="/login" className={`${secondaryButton} hidden sm:inline-flex`}>
              Iniciar sesión
            </Link>
            <Link href="/login?modo=registro" className={primaryButton}>
              Empezar
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* Presentación */}
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 pb-16 pt-14 sm:pt-20 lg:grid-cols-2 lg:gap-8">
          <div>
            <span className={`${badge.brand} fade-up`}>
              <IconBolt className="mr-1.5 size-3.5" />
              Diario de trading con IA
            </span>
            <h1
              className="fade-up mt-5 font-display text-4xl font-bold leading-[1.1] tracking-tight sm:text-5xl lg:text-6xl"
              style={delay(1)}
            >
              Convierte cada operación en{" "}
              <span className="bg-linear-to-r from-brand to-brand-2 bg-clip-text text-transparent">
                aprendizaje
              </span>
              .
            </h1>
            <p className="fade-up mt-6 max-w-xl text-lg text-muted" style={delay(2)}>
              Importa tu historial de MetaTrader 5, mide lo que de verdad importa y deja que la IA te
              muestre los patrones que repites, sin hojas de cálculo.
            </p>

            <div className="fade-up mt-8 flex flex-wrap items-center gap-3" style={delay(3)}>
              <Link href="/login?modo=registro" className={`${primaryButton} px-5 py-3 text-base`}>
                Crear mi cuenta
                <IconArrowRight className="size-4" />
              </Link>
              <Link href="/login" className={`${secondaryButton} px-5 py-3 text-base`}>
                Ya tengo cuenta
              </Link>
            </div>

            <ul className="fade-up mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted" style={delay(4)}>
              {["Sin hojas de cálculo", "Tema claro y oscuro", "Tus datos son solo tuyos"].map((t) => (
                <li key={t} className="flex items-center gap-1.5">
                  <IconCheck className="size-4 text-gain" />
                  {t}
                </li>
              ))}
            </ul>
          </div>

          <div className="fade-up" style={delay(3)}>
            <Preview />
          </div>
        </section>

        {/* Cómo funciona */}
        <section id="como-funciona" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16">
          <div className="max-w-2xl">
            <h2 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">
              De tu historial a tus patrones, en tres pasos
            </h2>
            <p className="mt-3 text-muted">
              No es otra hoja de cálculo: es una forma de mirar tu propio proceso con datos.
            </p>
          </div>

          <ol className="mt-10 grid gap-4 md:grid-cols-3">
            {steps.map(({ Icon, title, text }, i) => (
              <li
                key={title}
                className={`${card} fade-up relative p-6 transition hover:-translate-y-1 hover:shadow-lg hover:shadow-brand/10`}
                style={delay(i)}
              >
                <span className="absolute right-5 top-4 font-display text-5xl font-bold text-brand/10">
                  {i + 1}
                </span>
                <span className="grid size-11 place-items-center rounded-xl bg-linear-to-br from-brand to-brand-2 text-on-brand shadow-md shadow-brand/25">
                  <Icon className="size-5" />
                </span>
                <h3 className="mt-5 font-display text-lg font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Funciones */}
        <section id="funciones" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16">
          <div className="max-w-2xl">
            <h2 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">
              Todo lo que necesitas para revisar tu trading
            </h2>
          </div>

          <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {features.map(({ Icon, tone: t, title, text }, i) => (
              <li
                key={title}
                className={`${card} fade-up p-6 transition hover:-translate-y-1 hover:shadow-lg hover:shadow-brand/10`}
                style={delay(i)}
              >
                <span className={`grid size-10 place-items-center rounded-xl ${tone[t]}`}>
                  <Icon className="size-5" />
                </span>
                <h3 className="mt-4 font-display text-base font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{text}</p>
              </li>
            ))}
          </ul>
        </section>

        {/* Honestidad */}
        <section className="mx-auto max-w-6xl px-4 py-10">
          <div className="relative overflow-hidden rounded-3xl border border-line bg-surface p-8 sm:p-10">
            <div aria-hidden className="absolute -right-16 -top-16 size-64 rounded-full bg-warn/10 blur-3xl" />
            <div className="relative flex flex-col gap-6 sm:flex-row sm:items-start">
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-warn/10 text-warn">
                <IconShield className="size-6" />
              </span>
              <div>
                <h2 className="font-display text-2xl font-bold tracking-tight">
                  Lo que esta herramienta no es
                </h2>
                <p className="mt-3 max-w-3xl leading-relaxed text-muted">
                  La IA no predice el precio, no ejecuta operaciones por ti y no es asesoría
                  financiera. Está pensada para que entiendas tu propio proceso y aprendas del
                  contexto técnico. Operar forex y oro conlleva un riesgo alto de pérdida: decide
                  siempre por tu cuenta.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Preguntas */}
        <section id="preguntas" className="mx-auto max-w-3xl scroll-mt-20 px-4 py-16">
          <h2 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">
            Preguntas frecuentes
          </h2>
          <div className="mt-8 space-y-3">
            {faq.map(({ q, a }) => (
              <details key={q} className={`${card} group p-5`}>
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-display font-semibold">
                  {q}
                  <span
                    aria-hidden
                    className="grid size-7 shrink-0 place-items-center rounded-lg bg-surface-2 text-muted transition group-open:rotate-45"
                  >
                    +
                  </span>
                </summary>
                <p className="mt-3 text-sm leading-relaxed text-muted">{a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* Llamada final */}
        <section className="mx-auto max-w-6xl px-4 pb-20 pt-4">
          <div className="relative overflow-hidden rounded-3xl bg-linear-to-br from-brand to-brand-2 p-10 text-center text-on-brand shadow-xl shadow-brand/25 sm:p-14">
            <div aria-hidden className="absolute -left-10 -top-10 size-48 rounded-full bg-white/20 blur-3xl" />
            <div aria-hidden className="absolute -bottom-16 -right-10 size-56 rounded-full bg-black/15 blur-3xl" />
            <div className="relative">
              <h2 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">
                Empieza a revisar tu trading con datos
              </h2>
              <p className="mx-auto mt-3 max-w-xl opacity-90">
                Crea tu cuenta en un minuto e importa tu primer informe.
              </p>
              <div className="mt-8 flex flex-wrap justify-center gap-3">
                <Link
                  href="/login?modo=registro"
                  className="inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3 text-base font-semibold text-neutral-900 shadow-lg transition hover:-translate-y-0.5 active:scale-[0.98]"
                >
                  Crear mi cuenta
                  <IconArrowRight className="size-4" />
                </Link>
                <Link
                  href="/login"
                  className="inline-flex items-center rounded-xl border border-white/40 px-6 py-3 text-base font-semibold transition hover:bg-white/10 active:scale-[0.98]"
                >
                  Iniciar sesión
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-muted sm:flex-row sm:items-center sm:justify-between">
          <Logo />
          <p className="max-w-md">
            Herramienta educativa. No es asesoría financiera.{" "}
            <a
              href="https://github.com/Chitopro2255V/tradingjournal"
              target="_blank"
              rel="noopener noreferrer"
              className="text-brand underline-offset-4 hover:underline"
            >
              Ver el código en GitHub
            </a>
          </p>
        </div>
      </footer>
    </div>
  );
}
