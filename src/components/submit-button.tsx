"use client";

import { useFormStatus } from "react-dom";
import { IconSpinner } from "./icons";

// Botón de envío que se desactiva y muestra un spinner mientras la acción corre.
export function SubmitButton({
  children,
  pendingText,
  className,
}: {
  children: React.ReactNode;
  pendingText: string;
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className={`${className ?? ""} disabled:pointer-events-none disabled:opacity-70`}
    >
      {pending && <IconSpinner className="size-4 animate-spin" />}
      {pending ? pendingText : children}
    </button>
  );
}
