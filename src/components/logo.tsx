// Marca: tres velas japonesas sobre un degradado de la marca.
export function Logo({ withText = true }: { withText?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <span className="grid size-9 place-items-center rounded-xl bg-linear-to-br from-brand to-brand-2 text-on-brand shadow-md shadow-brand/30">
        <svg viewBox="0 0 24 24" className="size-5" fill="currentColor" aria-hidden="true">
          <rect x="4" y="9" width="3.5" height="8" rx="1" />
          <rect x="10.25" y="5" width="3.5" height="10" rx="1" />
          <rect x="16.5" y="8" width="3.5" height="7" rx="1" />
          <path
            d="M5.75 6v3M5.75 17v2M12 2v3M12 15v4M18.25 5v3M18.25 15v3"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            opacity=".7"
          />
        </svg>
      </span>
      {withText && (
        <span className="font-display text-base font-bold tracking-tight">Trading Journal</span>
      )}
    </span>
  );
}
