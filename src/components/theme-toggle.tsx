"use client";

import { useSyncExternalStore } from "react";
import { IconMonitor, IconMoon, IconSun } from "./icons";

type Theme = "auto" | "light" | "dark";

const KEY = "theme";
const listeners = new Set<() => void>();

function readTheme(): Theme {
  try {
    const value = localStorage.getItem(KEY);
    return value === "light" || value === "dark" ? value : "auto";
  } catch {
    return "auto"; // almacenamiento bloqueado: se usa el modo del sistema
  }
}

function apply(theme: Theme) {
  const dark =
    theme === "dark" ||
    (theme === "auto" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

function setTheme(theme: Theme) {
  try {
    if (theme === "auto") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, theme);
  } catch {
    // sin almacenamiento: el cambio solo dura esta visita
  }
  apply(theme);
  listeners.forEach((listener) => listener());
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);

  // En modo automático, si cambia el tema del sistema se actualiza al instante.
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const onSystemChange = () => {
    if (readTheme() === "auto") apply("auto");
  };
  media.addEventListener("change", onSystemChange);

  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
    media.removeEventListener("change", onSystemChange);
  };
}

const options = [
  { value: "auto", label: "Automático", Icon: IconMonitor },
  { value: "light", label: "Claro", Icon: IconSun },
  { value: "dark", label: "Oscuro", Icon: IconMoon },
] as const;

export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, readTheme, () => "auto" as Theme);

  return (
    <div
      role="group"
      aria-label="Tema de color"
      className="flex items-center rounded-xl border border-line bg-surface-2 p-0.5"
    >
      {options.map(({ value, label, Icon }) => (
        <button
          key={value}
          type="button"
          onClick={() => setTheme(value)}
          aria-pressed={theme === value}
          title={label}
          className={`grid size-8 place-items-center rounded-lg transition ${
            theme === value
              ? "bg-surface text-brand shadow-sm"
              : "text-muted hover:text-fg"
          }`}
        >
          <Icon className="size-4" />
          <span className="sr-only">{label}</span>
        </button>
      ))}
    </div>
  );
}
