// Clases compartidas. Los colores salen de los tokens de globals.css,
// así que cambian solos entre modo claro y oscuro.
export const pageClass = "mx-auto w-full max-w-5xl px-4 py-8 sm:py-10";
export const h1Class = "font-display text-2xl font-bold tracking-tight sm:text-3xl";
export const h2Class = "font-display text-lg font-semibold tracking-tight";
export const mutedText = "text-sm text-muted";

export const card = "rounded-2xl border border-line bg-surface shadow-sm";
export const cardHover = `${card} transition duration-200 hover:-translate-y-1 hover:shadow-lg hover:shadow-brand/10`;

export const labelClass = "block text-sm font-medium text-fg";

export const inputBase =
  "w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-fg shadow-sm outline-none transition placeholder:text-muted/60 focus:border-brand focus:ring-4 focus:ring-brand/15";
export const inputClass = `mt-1.5 ${inputBase}`;

export const primaryButton =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-linear-to-r from-brand to-brand-2 px-4 py-2.5 text-sm font-semibold text-on-brand shadow-lg shadow-brand/25 transition hover:-translate-y-0.5 hover:shadow-brand/40 active:translate-y-0 active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand/30";

export const secondaryButton =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-line bg-surface px-3.5 py-2 text-sm font-medium text-fg shadow-sm transition hover:-translate-y-0.5 hover:border-brand/50 hover:bg-surface-2 active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand/20";

export const dangerButton =
  "inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-loss transition hover:bg-loss/10 active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-loss/20";

export const noticeOk = "rounded-xl border border-gain/25 bg-gain/10 px-4 py-3 text-sm text-gain";
export const noticeWarn = "rounded-xl border border-warn/25 bg-warn/10 px-4 py-3 text-sm text-warn";
export const noticeError = "rounded-xl border border-loss/25 bg-loss/10 px-4 py-3 text-sm text-loss";

const badgeBase = "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold";
export const badge = {
  gain: `${badgeBase} border-gain/25 bg-gain/10 text-gain`,
  loss: `${badgeBase} border-loss/25 bg-loss/10 text-loss`,
  warn: `${badgeBase} border-warn/25 bg-warn/10 text-warn`,
  info: `${badgeBase} border-info/25 bg-info/10 text-info`,
  brand: `${badgeBase} border-brand/25 bg-brand/10 text-brand`,
  muted: `${badgeBase} border-line bg-surface-2 text-muted`,
} as const;
