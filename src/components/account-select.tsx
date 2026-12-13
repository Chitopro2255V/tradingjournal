"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { IconSpinner } from "./icons";
import { inputBase, labelClass } from "@/lib/ui";

// Cambia de cuenta al elegirla, sin botón, y muestra un spinner mientras carga.
export function AccountSelect({
  accounts,
  selectedId,
  basePath,
}: {
  accounts: { id: string; label: string }[];
  selectedId: string;
  basePath: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <div className="w-full max-w-xs">
      <label htmlFor="account" className={labelClass}>
        Cuenta
      </label>
      <div className="relative mt-1.5">
        <select
          id="account"
          value={selectedId}
          onChange={(e) => {
            const id = e.target.value;
            startTransition(() => router.push(`${basePath}?account=${id}`));
          }}
          className={inputBase}
        >
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label}
            </option>
          ))}
        </select>
        {pending && (
          <IconSpinner className="pointer-events-none absolute right-9 top-1/2 size-4 -translate-y-1/2 animate-spin text-brand" />
        )}
      </div>
    </div>
  );
}
