"use client";

import { useState } from "react";
import { inputClass, labelClass } from "@/lib/ui";

// Campo de fecha y hora. El navegador interpreta lo que escribes en TU zona
// horaria, y al servidor le enviamos la fecha ya convertida a UTC (ISO).
export function DateTimeField({
  name,
  label,
  required = false,
}: {
  name: string;
  label: string;
  required?: boolean;
}) {
  const [local, setLocal] = useState("");
  const iso = local ? new Date(local).toISOString() : "";

  return (
    <div>
      <label htmlFor={`${name}-local`} className={labelClass}>
        {label}
      </label>
      <input
        id={`${name}-local`}
        type="datetime-local"
        required={required}
        value={local}
        onChange={(e) => setLocal(e.target.value)}
        className={inputClass}
      />
      <input type="hidden" name={name} value={iso} />
    </div>
  );
}
