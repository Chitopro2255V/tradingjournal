"use client";

import { ErrorView } from "@/components/error-view";

// Dentro de la app: el error se muestra debajo de la barra de navegación, que sigue funcionando.
export default function AppErrorPage(props: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorView {...props} />;
}
