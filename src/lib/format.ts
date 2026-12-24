// Zona horaria con la que se muestran las fechas.
// Más adelante se hará configurable por usuario.
export const DISPLAY_TZ = "Asia/Taipei";

const dateTimeFormat = new Intl.DateTimeFormat("es", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: DISPLAY_TZ,
});

export function formatDateTime(date: Date | null): string {
  return date ? dateTimeFormat.format(date) : "—";
}

export function formatMoney(value: number | null): string {
  if (value === null) return "—";
  return `${value > 0 ? "+" : ""}${value.toFixed(2)}`;
}

const dayFormat = new Intl.DateTimeFormat("es", {
  day: "numeric",
  month: "short",
  timeZone: DISPLAY_TZ,
});

export function formatDay(date: Date): string {
  return dayFormat.format(date);
}

// Con año: para historias que abarcan más de doce meses.
const dateFormat = new Intl.DateTimeFormat("es", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: DISPLAY_TZ,
});

export function formatDate(date: Date): string {
  return dateFormat.format(date);
}

export function formatPercent(value: number | null): string {
  return value === null ? "—" : `${(value * 100).toFixed(1)}%`;
}

export function formatNumber(value: number | null, digits = 2): string {
  return value === null ? "—" : value.toFixed(digits);
}
