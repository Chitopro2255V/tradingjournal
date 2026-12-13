"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import {
  IconChart,
  IconList,
  IconSparkles,
  IconSpinner,
  IconTarget,
  IconTrendUp,
  IconUpload,
  IconWallet,
} from "./icons";

const links = [
  { href: "/dashboard", label: "Dashboard", Icon: IconChart },
  { href: "/trades", label: "Operaciones", Icon: IconList },
  { href: "/accounts", label: "Cuentas", Icon: IconWallet },
  { href: "/import", label: "Importar", Icon: IconUpload },
  { href: "/analysis", label: "Análisis", Icon: IconTrendUp },
  { href: "/reviews", label: "Revisión IA", Icon: IconSparkles },
  { href: "/plan", label: "Plan", Icon: IconTarget },
];

// Muestra un spinner mientras se carga la página a la que apunta el enlace.
function Pending() {
  const { pending } = useLinkStatus();
  return pending ? <IconSpinner className="size-3.5 animate-spin" /> : null;
}

export function NavLinks() {
  const pathname = usePathname();

  return (
    <nav aria-label="Principal" className="min-w-0 flex-1 overflow-x-auto [scrollbar-width:none]">
      <ul className="flex w-max items-center gap-1">
        {links.map(({ href, label, Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition ${
                  active
                    ? "bg-brand/10 text-brand"
                    : "text-muted hover:bg-surface-2 hover:text-fg"
                }`}
              >
                <Icon className="size-4" />
                <span>{label}</span>
                <Pending />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
