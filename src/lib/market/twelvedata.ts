import { z } from "zod";
import { MIN_CANDLES } from "./technicals";
import { INTERVALS, SYMBOLS, type Candle, type IntervalId, type SymbolId } from "./types";

// Error con mensaje apto para mostrar al usuario.
export class MarketDataError extends Error {}

const valueSchema = z.object({
  datetime: z.string(),
  open: z.string(),
  high: z.string(),
  low: z.string(),
  close: z.string(),
});

const okSchema = z.object({ values: z.array(valueSchema) });
const errorSchema = z.object({ status: z.literal("error"), message: z.string(), code: z.number().optional() });

// "2026-12-11 08:00:00" (intradía) o "2026-12-11" (diario), ambos en UTC.
function parseUtc(text: string): Date | null {
  const iso = text.length <= 10 ? `${text}T00:00:00Z` : `${text.replace(" ", "T")}Z`;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

// Convierte la respuesta de la API en velas ordenadas de la más vieja a la más nueva.
// Descarta velas con datos inválidos en lugar de fallar por una sola.
export function parseTimeSeries(json: unknown): Candle[] {
  const failure = errorSchema.safeParse(json);
  if (failure.success) {
    const { code, message } = failure.data;
    if (code === 429) {
      throw new MarketDataError("Se alcanzó el límite del proveedor de datos. Inténtalo en un minuto.");
    }
    if (code === 401 || code === 403) {
      throw new MarketDataError("La clave del proveedor de datos no es válida o no tiene acceso a este par.");
    }
    throw new MarketDataError(`El proveedor de datos respondió con un error: ${message}`);
  }

  const parsed = okSchema.safeParse(json);
  if (!parsed.success) {
    throw new MarketDataError("La respuesta del proveedor de datos no tiene el formato esperado.");
  }

  const candles: Candle[] = [];
  for (const v of parsed.data.values) {
    const time = parseUtc(v.datetime);
    const open = Number(v.open);
    const high = Number(v.high);
    const low = Number(v.low);
    const close = Number(v.close);
    const valid =
      time !== null &&
      [open, high, low, close].every((n) => Number.isFinite(n) && n > 0) &&
      high >= low;
    if (valid) candles.push({ time, open, high, low, close });
  }

  candles.sort((a, b) => a.time.getTime() - b.time.getTime());

  if (candles.length < MIN_CANDLES) {
    throw new MarketDataError(
      `El proveedor devolvió pocas velas (${candles.length}); se necesitan al menos ${MIN_CANDLES}.`
    );
  }
  return candles;
}

// Si la última vela es muy vieja, el mercado probablemente está cerrado (fin de semana, festivo).
export function isStale(lastTime: Date, interval: IntervalId, now: Date): boolean {
  return now.getTime() - lastTime.getTime() > INTERVALS[interval].staleMs;
}

// Caché en memoria por instancia, además del caché de datos de Next.js.
// Así varios usuarios pidiendo lo mismo no gastan créditos del proveedor.
const memory = new Map<string, { at: number; candles: Candle[] }>();

// Velas por petición: las que usan el análisis y el chat, y el máximo de Twelve Data.
// https://twelvedata.com/docs/market-data/time-series
export const DEFAULT_CANDLES = 300;
export const MAX_CANDLES = 5000;

// ttlSeconds permite pedir datos más frescos que los del análisis (el chat usa 60 s).
// count permite pedir más historia (el laboratorio).
export async function fetchCandles(
  symbol: SymbolId,
  interval: IntervalId,
  options: { ttlSeconds?: number; count?: number } = {}
): Promise<Candle[]> {
  const count = options.count ?? DEFAULT_CANDLES;
  if (!Number.isInteger(count) || count < MIN_CANDLES || count > MAX_CANDLES) {
    throw new RangeError(`count debe ser un entero entre ${MIN_CANDLES} y ${MAX_CANDLES}.`);
  }

  const apiKey = process.env.TWELVE_DATA_API_KEY;
  if (!apiKey) {
    throw new MarketDataError(
      "Falta configurar TWELVE_DATA_API_KEY en el servidor. Agrégala a .env.local y reinicia."
    );
  }

  const ttl = options.ttlSeconds ?? INTERVALS[interval].cacheSeconds;
  // La cantidad va en la clave: 300 velas guardadas no sirven a quien pide 5000, ni al revés.
  const key = `${symbol}:${interval}:${count}`;
  const cached = memory.get(key);
  if (cached && Date.now() - cached.at < ttl * 1000) return cached.candles;

  const url = new URL("https://api.twelvedata.com/time_series");
  url.searchParams.set("symbol", SYMBOLS[symbol].api);
  url.searchParams.set("interval", INTERVALS[interval].api);
  url.searchParams.set("outputsize", String(count));
  url.searchParams.set("timezone", "UTC");
  url.searchParams.set("apikey", apiKey);

  let json: unknown;
  try {
    const response = await fetch(url, {
      next: { revalidate: ttl },
      signal: AbortSignal.timeout(15_000),
    });
    json = await response.json();
  } catch {
    throw new MarketDataError("No se pudo contactar al proveedor de datos. Inténtalo de nuevo.");
  }

  const candles = parseTimeSeries(json);
  memory.set(key, { at: Date.now(), candles });
  return candles;
}
