"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  IconChart,
  IconChevronDown,
  IconFlask,
  IconList,
  IconMenu,
  IconSparkles,
  IconSpinner,
  IconTarget,
  IconTrendUp,
  IconUpload,
  IconWallet,
  IconX,
} from "./icons";

type NavItem = { href: string; label: string; Icon: React.ComponentType<{ className?: string }> };

// Lo que más se usa va siempre a la vista; el resto, en el menú "Más".
const primary: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", Icon: IconChart },
  { href: "/trades", label: "Operaciones", Icon: IconList },
  { href: "/analysis", label: "Análisis", Icon: IconTrendUp },
  { href: "/reviews", label: "Revisión IA", Icon: IconSparkles },
];
const more: NavItem[] = [
  { href: "/lab", label: "Laboratorio", Icon: IconFlask },
  { href: "/accounts", label: "Cuentas", Icon: IconWallet },
  { href: "/import", label: "Importar", Icon: IconUpload },
  { href: "/plan", label: "Plan", Icon: IconTarget },
];
const all = [...primary, ...more];

const isActive = (pathname: string, href: string) =>
  pathname === href || pathname.startsWith(`${href}/`);

// Muestra un spinner mientras se carga la página a la que apunta el enlace.
function Pending() {
  const { pending } = useLinkStatus();
  return pending ? <IconSpinner className="size-3.5 animate-spin" /> : null;
}

function Item({ item, pathname, block = false }: { item: NavItem; pathname: string; block?: boolean }) {
  const active = isActive(pathname, item.href);
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition ${
        block ? "w-full" : ""
      } ${active ? "bg-brand/10 text-brand" : "text-muted hover:bg-surface-2 hover:text-fg"}`}
    >
      <item.Icon className="size-4" />
      <span>{item.label}</span>
      <Pending />
    </Link>
  );
}

const panel =
  "fade-up absolute left-0 top-full z-40 mt-2 rounded-2xl border border-line bg-surface p-1.5 shadow-xl shadow-brand/10";

export function NavLinks() {
  const pathname = usePathname();
  const rootRef = useRef<HTMLDivElement>(null);

  // Cada menú recuerda en qué página se abrió: al navegar, se cierra solo.
  const [moreAt, setMoreAt] = useState<string | null>(null);
  const [menuAt, setMenuAt] = useState<string | null>(null);
  const moreOpen = moreAt === pathname;
  const menuOpen = menuAt === pathname;
  const anyOpen = moreOpen || menuOpen;

  useEffect(() => {
    if (!anyOpen) return;
    const close = () => {
      setMoreAt(null);
      setMenuAt(null);
    };
    const onPointerDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) close();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [anyOpen]);

  const moreActive = more.some((item) => isActive(pathname, item.href));
  const current = all.find((item) => isActive(pathname, item.href));

  return (
    <div ref={rootRef} className="relative min-w-0 flex-1">
      {/* Pantallas grandes: enlaces principales y menú "Más" */}
      <nav aria-label="Principal" className="hidden items-center gap-1 lg:flex">
        {primary.map((item) => (
          <Item key={item.href} item={item} pathname={pathname} />
        ))}

        <div className="relative">
          <button
            type="button"
            aria-expanded={moreOpen}
            aria-haspopup="true"
            onClick={() => setMoreAt(moreOpen ? null : pathname)}
            className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium transition ${
              moreActive || moreOpen
                ? "bg-brand/10 text-brand"
                : "text-muted hover:bg-surface-2 hover:text-fg"
            }`}
          >
            Más
            <IconChevronDown className={`size-4 transition ${moreOpen ? "rotate-180" : ""}`} />
          </button>
          {moreOpen && (
            <ul className={`${panel} w-48`}>
              {more.map((item) => (
                <li key={item.href}>
                  <Item item={item} pathname={pathname} block />
                </li>
              ))}
            </ul>
          )}
        </div>
      </nav>

      {/* Pantallas medianas y móviles: un solo botón que abre todo el menú */}
      <div className="lg:hidden">
        <button
          type="button"
          aria-expanded={menuOpen}
          aria-haspopup="true"
          aria-label="Menú de navegación"
          onClick={() => setMenuAt(menuOpen ? null : pathname)}
          className="flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-sm font-medium transition hover:border-brand/50 hover:bg-surface-2 active:scale-[0.98]"
        >
          {menuOpen ? <IconX className="size-4" /> : <IconMenu className="size-4" />}
          <span>{current?.label ?? "Menú"}</span>
          <IconChevronDown className={`size-4 text-muted transition ${menuOpen ? "rotate-180" : ""}`} />
        </button>
        {menuOpen && (
          <nav aria-label="Principal" className={`${panel} w-64`}>
            <ul>
              {all.map((item) => (
                <li key={item.href}>
                  <Item item={item} pathname={pathname} block />
                </li>
              ))}
            </ul>
          </nav>
        )}
      </div>
    </div>
  );
}
