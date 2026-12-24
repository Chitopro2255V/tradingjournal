import { INTERVALS, type Candle, type IntervalId } from "@/lib/market/types";

// Forex y oro cierran el viernes a las 17:00 de Nueva York y abren el domingo a esa hora
// (el oro, una hora después). Con la zona horaria, el cambio de hora se resuelve solo.
const CLOSE_HOUR = 17;
const newYork = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  weekday: "short",
  hour: "numeric",
  hourCycle: "h23",
});

export function isMarketOpen(date: Date): boolean {
  const utcDay = date.getUTCDay();
  if (utcDay >= 1 && utcDay <= 4) return true; // de lunes a jueves nunca cierra
  const parts = newYork.formatToParts(date);
  const day = parts.find((p) => p.type === "weekday")?.value;
  const hour = Number(parts.find((p) => p.type === "hour")?.value);
  if (day === "Sat") return false;
  if (day === "Fri") return hour < CLOSE_HOUR;
  if (day === "Sun") return hour >= CLOSE_HOUR;
  return true;
}

function hasTrading(start: number, interval: IntervalId): boolean {
  if (interval === "1day") {
    // La del domingo solo tendría un par de horas, y casi toda la historia no la trae.
    const day = new Date(start).getUTCDay();
    return day !== 0 && day !== 6;
  }
  // Basta con que el mercado abra en parte de la vela: las de 4h pueden empezar antes de la apertura.
  const last = start + INTERVALS[interval].ms - 1;
  return isMarketOpen(new Date(start)) || isMarketOpen(new Date(last));
}

// Prepara las velas del proveedor para el motor. Quita:
// - la vela en curso, que cambia hasta cerrarse: daría señales que quizá nunca existieron;
// - los fines de semana: el proveedor los incluye con precios casi quietos, que falsean los
//   indicadores y permitirían operar con el mercado cerrado;
// - las repetidas.
export function tradableCandles(candles: Candle[], interval: IntervalId, now: Date): Candle[] {
  const { ms } = INTERVALS[interval];
  let previous = -Infinity;
  return candles.filter((c) => {
    const start = c.time.getTime();
    if (start <= previous || start + ms > now.getTime() || !hasTrading(start, interval)) return false;
    previous = start;
    return true;
  });
}
