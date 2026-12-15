"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { IconEye, IconEyeOff, IconSpinner, IconSparkles, IconTarget, IconTrendUp } from "@/components/icons";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { inputBase, labelClass, noticeError, noticeOk, primaryButton } from "@/lib/ui";

type Mode = "login" | "signup";

const features = [
  { Icon: IconTrendUp, text: "Importa tu historial de MetaTrader 5 en segundos" },
  { Icon: IconTarget, text: "Mide R, drawdown y profit factor sin hojas de cálculo" },
  { Icon: IconSparkles, text: "Una IA te muestra los patrones que repites" },
];

export function LoginForm({ initialMode }: { initialMode: Mode }) {
  const router = useRouter();
  const [supabase] = useState(() => createClient());

  const [mode, setMode] = useState<Mode>(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const isLogin = mode === "login";

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setMessage(null);

    if (isLogin) {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        setError(error.message);
      } else {
        router.push("/dashboard");
        router.refresh();
      }
    } else {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: `${location.origin}/auth/callback` },
      });
      if (error) {
        setError(error.message);
      } else if (data.session) {
        router.push("/dashboard");
        router.refresh();
      } else {
        setMessage("Te enviamos un correo. Confírmalo y vuelve a iniciar sesión.");
      }
    }

    setLoading(false);
  }

  function switchMode() {
    setMode(isLogin ? "signup" : "login");
    setError(null);
    setMessage(null);
  }

  return (
    <main className="grid min-h-screen lg:grid-cols-2">
      {/* Panel de marca (solo en pantallas grandes) */}
      <section className="relative hidden overflow-hidden bg-linear-to-br from-brand to-brand-2 p-12 text-on-brand lg:flex lg:flex-col lg:justify-between">
        <div aria-hidden className="pointer-events-none absolute -left-24 -top-24 size-96 rounded-full bg-white/15 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-32 -right-24 size-[28rem] rounded-full bg-black/15 blur-3xl" />

        <div className="relative">
          <Link href="/" aria-label="Volver al inicio">
            <Logo />
          </Link>
        </div>

        <div className="relative">
          <h1 className="font-display text-4xl font-bold leading-tight tracking-tight xl:text-5xl">
            Convierte cada operación en aprendizaje.
          </h1>
          <ul className="mt-8 space-y-4">
            {features.map(({ Icon, text }, i) => (
              <li
                key={text}
                className="fade-up flex items-center gap-3 text-base"
                style={{ "--i": i + 2 } as React.CSSProperties}
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/20 backdrop-blur">
                  <Icon className="size-5" />
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>

        {/* Gráfico decorativo que se dibuja solo */}
        <div className="relative h-48" aria-hidden>
          <svg viewBox="0 0 400 160" className="size-full" fill="none">
            <defs>
              <linearGradient id="hero-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="currentColor" stopOpacity="0.35" />
                <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path
              d="M0 130 C40 120 60 95 100 105 S160 62 200 72 S260 30 300 44 S360 14 400 8 V160 H0 Z"
              fill="url(#hero-fill)"
            />
            <path
              d="M0 130 C40 120 60 95 100 105 S160 62 200 72 S260 30 300 44 S360 14 400 8"
              stroke="currentColor"
              strokeWidth="4"
              strokeLinecap="round"
              pathLength={1}
              className="draw-line"
            />
          </svg>
          <span className="float absolute right-6 top-0 rounded-xl bg-white/20 px-3 py-1.5 text-sm font-semibold backdrop-blur">
            +54.25 USD
          </span>
          <span className="float-slow absolute left-4 top-10 rounded-xl bg-white/20 px-3 py-1.5 text-sm font-semibold backdrop-blur">
            Win rate 57%
          </span>
        </div>
      </section>

      {/* Formulario */}
      <section className="flex min-h-screen flex-col px-5 py-6 sm:px-10">
        <div className="flex items-center justify-between">
          <Link href="/" aria-label="Volver al inicio" className="lg:invisible">
            <Logo />
          </Link>
          <ThemeToggle />
        </div>

        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">
          <div className="fade-up">
            <h2 className="font-display text-3xl font-bold tracking-tight">
              {isLogin ? "Bienvenido de vuelta" : "Crea tu cuenta"}
            </h2>
            <p className="mt-2 text-sm text-muted">
              {isLogin
                ? "Inicia sesión para ver tus operaciones y tus métricas."
                : "Empieza tu diario de trading en menos de un minuto."}
            </p>
          </div>

          <form
            onSubmit={handleSubmit}
            className="fade-up mt-8 space-y-5"
            style={{ "--i": 1 } as React.CSSProperties}
          >
            <div>
              <label htmlFor="email" className={labelClass}>
                Correo
              </label>
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="tu@correo.com"
                className={`mt-1.5 ${inputBase}`}
              />
            </div>

            <div>
              <label htmlFor="password" className={labelClass}>
                Contraseña
              </label>
              <div className="relative mt-1.5">
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={8}
                  autoComplete={isLogin ? "current-password" : "new-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={`${inputBase} pr-12`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                  aria-pressed={showPassword}
                  className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-fg focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                >
                  {showPassword ? <IconEyeOff className="size-[18px]" /> : <IconEye className="size-[18px]" />}
                </button>
              </div>
              {!isLogin && <p className="mt-1.5 text-xs text-muted">Mínimo 8 caracteres.</p>}
            </div>

            {error && (
              <p role="alert" className={noticeError}>
                {error}
              </p>
            )}
            {message && (
              <p role="status" className={noticeOk}>
                {message}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className={`${primaryButton} w-full disabled:pointer-events-none disabled:opacity-70`}
            >
              {loading && <IconSpinner className="size-4 animate-spin" />}
              {loading ? "Un momento..." : isLogin ? "Iniciar sesión" : "Crear cuenta"}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-muted">
            {isLogin ? "¿Aún no tienes cuenta?" : "¿Ya tienes cuenta?"}{" "}
            <button
              type="button"
              onClick={switchMode}
              className="font-semibold text-brand underline-offset-4 hover:underline"
            >
              {isLogin ? "Regístrate" : "Inicia sesión"}
            </button>
          </p>
          <p className="mt-3 text-center text-sm">
            <Link href="/" className="text-muted underline-offset-4 hover:text-fg hover:underline">
              Volver al inicio
            </Link>
          </p>
        </div>
      </section>
    </main>
  );
}
