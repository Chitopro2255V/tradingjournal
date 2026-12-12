import * as cheerio from "cheerio";

// Importador del informe HTML de MetaTrader 5 (sección "Positions").
// Lee posiciones ya cerradas. Precios y dinero se devuelven como texto
// para guardarlos en columnas `numeric` sin pasar por floats.

export type ImportedTrade = {
  externalTicket: string; // número de posición en MT5
  symbol: string;
  side: "BUY" | "SELL";
  volume: string;
  openedAt: Date;
  entryPrice: string;
  stopLoss: string | null;
  takeProfit: string | null;
  closedAt: Date;
  exitPrice: string;
  commission: string;
  swap: string;
  profit: string;
};

export type ParseOptions = {
  // Diferencia entre la hora del servidor del broker y UTC, en minutos
  // (por ejemplo GMT+2 = 120). El informe usa la hora del servidor, no la tuya.
  serverUtcOffsetMinutes?: number;
};

const DATE_RE = /^(\d{4})\.(\d{2})\.(\d{2}) (\d{2}):(\d{2})(?::(\d{2}))?$/;

// MT5 suele guardar los informes en UTF-16 con BOM; otros llegan en UTF-8.
export function decodeReport(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder("utf-16le").decode(bytes);
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder("utf-16be").decode(bytes);
  }
  return new TextDecoder("utf-8").decode(bytes);
}

export function parseMt5Html(
  html: string,
  options: ParseOptions = {}
): ImportedTrade[] {
  const offset = options.serverUtcOffsetMinutes ?? 0;
  const $ = cheerio.load(html);
  const trades: ImportedTrade[] = [];
  const seen = new Set<string>();

  $("tr").each((_, tr) => {
    const cells = $(tr)
      .children("td, th")
      .map((__, c) => cleanText($(c).text()))
      .get() as string[];

    const trade = parsePositionRow(cells, offset);
    if (trade && !seen.has(trade.externalTicket)) {
      seen.add(trade.externalTicket);
      trades.push(trade);
    }
  });

  return trades;
}

// Una fila de "Positions" se reconoce por su forma, no por el idioma de los
// encabezados: hora, id, símbolo, buy/sell, ..., hora de cierre, precio, etc.
// Las filas de "Orders" y "Deals" no cumplen esa forma y se descartan solas.
function parsePositionRow(cells: string[], offset: number): ImportedTrade | null {
  if (cells.length < 12) return null;

  const [openTime, position, symbol, type] = cells;
  if (!DATE_RE.test(openTime)) return null;
  if (!/^\d+$/.test(position)) return null;
  if (!/^[A-Za-z0-9._#]+$/.test(symbol)) return null;

  const typeLower = type.toLowerCase();
  const side = typeLower === "buy" ? "BUY" : typeLower === "sell" ? "SELL" : null;
  if (!side) return null;

  // Segunda fecha de la fila = hora de cierre.
  const closeIdx = cells.findIndex((c, i) => i >= 4 && DATE_RE.test(c));
  if (closeIdx === -1) return null;

  // Entre el tipo y la hora de cierre: volumen, precio de entrada, S/L y T/P.
  const mid = cells.slice(4, closeIdx);
  if (mid.length < 2) return null;

  const volume = parseDecimal(mid[0].split("/")[0]);
  const hasLimits = mid.length >= 4;
  const entryRaw = mid.slice(1, hasLimits ? -2 : undefined).find((c) => c !== "");
  const entryPrice = entryRaw ? parseDecimal(entryRaw) : null;
  const stopLoss = hasLimits ? limit(mid[mid.length - 2]) : null;
  const takeProfit = hasLimits ? limit(mid[mid.length - 1]) : null;

  // Después de la hora de cierre: precio de salida, comisión, swap, beneficio.
  const rest = cells.slice(closeIdx + 1);
  if (rest.length < 4) return null;
  const exitPrice = parseDecimal(rest[0]);
  const commission = parseDecimal(rest[1]);
  const swap = parseDecimal(rest[2]);
  const profit = parseDecimal(rest[3]);

  if (!volume || Number(volume) <= 0) return null;
  if (!entryPrice || !exitPrice || !commission || !swap || !profit) return null;

  return {
    externalTicket: position,
    symbol: symbol.toUpperCase(),
    side,
    volume,
    openedAt: toUtc(openTime, offset),
    entryPrice,
    stopLoss,
    takeProfit,
    closedAt: toUtc(cells[closeIdx], offset),
    exitPrice,
    commission,
    swap,
    profit,
  };
}

function cleanText(text: string): string {
  return text.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

// "2 654.32" -> "2654.32". Acepta coma decimal si no hay punto.
function parseDecimal(raw: string): string | null {
  let s = raw.replace(/\s/g, "");
  if (s === "") return null;
  if (!s.includes(".") && s.includes(",")) s = s.replace(",", ".");
  else s = s.replace(/,/g, "");
  return /^-?\d+(\.\d+)?$/.test(s) ? s : null;
}

// S/L o T/P vacío o en cero significa "no definido".
function limit(raw: string): string | null {
  const v = parseDecimal(raw);
  return v && Number(v) !== 0 ? v : null;
}

function toUtc(text: string, offsetMinutes: number): Date {
  const m = DATE_RE.exec(text)!;
  const [, y, mo, d, h, mi, s] = m;
  const ms = Date.UTC(+y, +mo - 1, +d, +h, +mi, +(s ?? 0));
  return new Date(ms - offsetMinutes * 60_000);
}
