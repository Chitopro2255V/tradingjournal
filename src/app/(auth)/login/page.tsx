"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Mode = "login" | "signup";

export default function LoginPage() {
  const router = useRouter();
  const [supabase] = useState(() => createClient());

  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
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
        // La confirmación por correo está desactivada: entra directo.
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

  const inputClass =
    "mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20";

  return (
    <main className="flex min-h-screen items-center justify-center bg-stone-50 px-4 text-stone-900">
      <div className="w-full max-w-sm">
        <h1 className="text-2xl font-semibold tracking-tight">Trading Journal</h1>
        <p className="mt-1 text-sm text-stone-600">
          {isLogin
            ? "Inicia sesión para ver tus operaciones."
            : "Crea una cuenta para empezar tu diario."}
        </p>

        <form onSubmit={handleSubmit} className="mt-8 space-y-4">
          <div>
            <label htmlFor="email" className="block text-sm font-medium">
              Correo
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium">
              Contraseña
            </label>
            <input
              id="password"
              type="password"
              required
              minLength={8}
              autoComplete={isLogin ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={inputClass}
            />
            {!isLogin && (
              <p className="mt-1 text-xs text-stone-500">Mínimo 8 caracteres.</p>
            )}
          </div>

          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
          {message && (
            <p role="status" className="text-sm text-emerald-800">
              {message}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-md bg-blue-800 px-3 py-2 text-sm font-medium text-white hover:bg-blue-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 disabled:opacity-60"
          >
            {loading ? "Un momento..." : isLogin ? "Iniciar sesión" : "Crear cuenta"}
          </button>
        </form>

        <button
          type="button"
          onClick={switchMode}
          className="mt-6 text-sm text-stone-600 underline underline-offset-4 hover:text-stone-900"
        >
          {isLogin ? "No tengo cuenta" : "Ya tengo cuenta"}
        </button>
      </div>
    </main>
  );
}
