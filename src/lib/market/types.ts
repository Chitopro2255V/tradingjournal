export type Candle = {
  time: Date; // inicio de la vela, en UTC
  open: number;
  high: number;
  low: number;
  close: number;
};

// Catálogo cerrado: la app solo acepta estos pares y temporalidades.
// Así nadie puede gastar tus créditos de datos pidiendo símbolos arbitrarios.
export const SYMBOLS = {
  EURUSD: { api: "EUR/USD", label: "EUR/USD", decimals: 5 },
  XAUUSD: { api: "XAU/USD", label: "XAU/USD (oro)", decimals: 2 },
} as const;
export type SymbolId = keyof typeof SYMBOLS;

export const INTERVALS = {
  "1h": {
    api: "1h",
    label: "1 hora",
    ms: 3_600_000,
    staleMs: 3 * 3_600_000, // más viejo que esto = mercado probablemente cerrado
    cacheSeconds: 300, // cuánto se reutilizan las velas descargadas
    reuseMinutes: 20, // cuánto se reutiliza un análisis ya generado
  },
  "4h": {
    api: "4h",
    label: "4 horas",
    ms: 4 * 3_600_000,
    staleMs: 10 * 3_600_000,
    cacheSeconds: 900,
    reuseMinutes: 60,
  },
  "1day": {
    api: "1day",
    label: "1 día",
    ms: 24 * 3_600_000,
    staleMs: 36 * 3_600_000,
    cacheSeconds: 3600,
    reuseMinutes: 180,
  },
} as const;
export type IntervalId = keyof typeof INTERVALS;
