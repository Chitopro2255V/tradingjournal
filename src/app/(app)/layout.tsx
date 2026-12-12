import Link from "next/link";

const links = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/trades", label: "Operaciones" },
  { href: "/accounts", label: "Cuentas" },
  { href: "/import", label: "Importar" },
  { href: "/reviews", label: "Revisión IA" },
  { href: "/plan", label: "Plan" },
];

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-stone-50 text-stone-900">
      <nav className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center gap-6 px-4 py-3 text-sm">
          <span className="font-semibold">Trading Journal</span>
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="text-stone-600 hover:text-stone-900"
            >
              {link.label}
            </Link>
          ))}
        </div>
      </nav>
      {children}
    </div>
  );
}
