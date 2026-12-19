"use client";

import { ErrorView } from "@/components/error-view";

// Si una página falla, se muestra esto (con el error real) en lugar de la pantalla genérica.
export default function ErrorPage(props: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorView {...props} />;
}
