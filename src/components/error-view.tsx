"use client";

import Link from "next/link";
import { useEffect } from "react";
import { reloadPage } from "@/lib/reload";
import { noticeError, primaryButton, secondaryButton } from "@/lib/ui";

// Errores típicos de cuando la página abierta es de una versión anterior a un despliegue:
// el navegador pide archivos o acciones que ya no existen. Recargar lo arregla.
const OUTDATED =
  /ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed|Failed to find Server Action/i;

export function ErrorView({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);

    // Una sola recarga automática cada 30 segundos, para no entrar en un bucle.
    if (!OUTDATED.test(`${error.name} ${error.message}`)) return;
    try {
      const last = Number(sessionStorage.getItem("tj-auto-reload") ?? 0);
      if (Date.now() - last > 30_000) {
        sessionStorage.setItem("tj-auto-reload", String(Date.now()));
        reloadPage();
      }
    } catch {
      // sin sessionStorage: se muestra la pantalla normal
    }
  }, [error]);

  return (
    <main className="mx-auto flex min-h-[60vh] w-full max-w-xl flex-col justify-center px-4 py-16">
      <h1 className="font-display text-2xl font-bold tracking-tight">Algo salió mal al cargar esta página</h1>
      <p className="mt-3 text-muted">
        Prueba a reintentar. Si el problema sigue, recarga la página por completo: a veces el
        navegador tiene una versión antigua guardada.
      </p>

      <div className="mt-6 flex flex-wrap gap-3">
        <button type="button" onClick={reset} className={primaryButton}>
          Reintentar
        </button>
        <button type="button" onClick={reloadPage} className={secondaryButton}>
          Recargar la página
        </button>
        <Link href="/" className={secondaryButton}>
          Ir al inicio
        </Link>
      </div>

      <details className={`${noticeError} mt-8`}>
        <summary className="cursor-pointer font-medium">Detalles técnicos</summary>
        <p className="mt-2 break-words font-mono text-xs">
          {error.name}: {error.message || "(sin mensaje)"}
          {error.digest ? ` · código ${error.digest}` : ""}
        </p>
        <p className="mt-2 text-xs">Si me escribes por este problema, copia este texto.</p>
      </details>
    </main>
  );
}
