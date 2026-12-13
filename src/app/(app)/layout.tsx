import Link from "next/link";
import { IconLogout } from "@/components/icons";
import { Logo } from "@/components/logo";
import { NavLinks } from "@/components/nav-links";
import { ThemeToggle } from "@/components/theme-toggle";
import { requireUser } from "@/lib/auth";
import { signOut } from "./actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const initial = (user.email ?? "?").charAt(0).toUpperCase();

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-line bg-surface/75 backdrop-blur-xl">
        <div className="mx-auto flex max-w-5xl items-center gap-2 px-4 py-2.5 sm:gap-3">
          <Link href="/dashboard" className="shrink-0" aria-label="Ir al dashboard">
            <span className="hidden md:inline">
              <Logo />
            </span>
            <span className="md:hidden">
              <Logo withText={false} />
            </span>
          </Link>

          <NavLinks />

          <ThemeToggle />

          <form action={signOut}>
            <button
              type="submit"
              title={`Cerrar sesión (${user.email ?? ""})`}
              className="flex items-center gap-2 rounded-xl border border-line bg-surface px-2 py-1.5 text-sm font-medium transition hover:border-brand/50 hover:bg-surface-2 active:scale-[0.98]"
            >
              <span className="grid size-6 place-items-center rounded-full bg-linear-to-br from-brand to-brand-2 text-xs font-bold text-on-brand">
                {initial}
              </span>
              <span className="hidden sm:inline">Salir</span>
              <IconLogout className="size-4 text-muted" />
            </button>
          </form>
        </div>
      </header>

      {children}
    </div>
  );
}
