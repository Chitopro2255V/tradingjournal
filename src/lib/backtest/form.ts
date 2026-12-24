import { z } from "zod";
import type { IntervalId, SymbolId } from "@/lib/market/types";
import { appendQuery } from "@/lib/url";
import type { BacktestConfig, Strategy } from "./types";

// Cantidades cerradas: limitan cuántas descargas distintas se pueden pedir al proveedor.
export const HISTORY_OPTIONS = ["1000", "2500", "5000"] as const;

export const STRATEGY_LABELS: Record<Strategy["kind"], string> = {
  emaCross: "Cruce de EMAs",
  rsiLevels: "Niveles de RSI",
};

// El spread se escribe en precio. El máximo detecta a quien lo escribe en pips.
export const SPREADS: Record<SymbolId, { initial: string; max: number; hint: string }> = {
  EURUSD: { initial: "0.0001", max: 0.01, hint: "En precio: 0.0001 es 1 pip." },
  XAUUSD: { initial: "0.3", max: 20, hint: "En precio: 0.3 son 30 centavos de dólar." },
};

const DEFAULTS = {
  symbol: "EURUSD",
  interval: "1h",
  history: "5000",
  strategy: "emaCross",
  fast: "20",
  slow: "50",
  period: "14",
  oversold: "30",
  overbought: "70",
  atrPeriod: "14",
  stopAtr: "1.5",
  takeAtr: "3",
  volume: "0.1",
  spread: SPREADS.EURUSD.initial,
  commission: "7",
  compare: "", // "setupId:accountId"; vacío = no comparar
};

export type LabField = keyof typeof DEFAULTS;
export type LabValues = Record<LabField, string>;
export type LabErrors = Partial<Record<LabField, string>>;
const FIELDS = Object.keys(DEFAULTS) as LabField[];

// El texto vacío se rechaza a mano, porque Number("") vale 0.
const number = (min: number, max: number) =>
  z
    .string({ error: "Falta este dato." })
    .trim()
    .min(1, "Falta este dato.")
    .transform(Number)
    .pipe(
      z
        .number({ error: "Escribe un número." })
        .min(min, `El mínimo es ${min}.`)
        .max(max, `El máximo es ${max}.`)
    );
const integer = (min: number, max: number) =>
  number(min, max).refine(Number.isInteger, "Escribe un número entero.");
const choice = <const T extends readonly string[]>(options: T) =>
  z.enum(options, { error: "Elige una opción de la lista." });

const baseSchema = z
  .object({
    symbol: choice(["EURUSD", "XAUUSD"]),
    interval: choice(["1h", "4h", "1day"]),
    history: choice(HISTORY_OPTIONS).transform(Number),
    atrPeriod: integer(2, 100),
    stopAtr: number(0.1, 20),
    takeAtr: number(0.1, 50),
    volume: number(0.01, 100).refine(
      (v) => Math.round(v * 100) / 100 === v,
      "Usa pasos de 0.01 lotes."
    ),
    spread: number(0, SPREADS.XAUUSD.max),
    commission: number(0, 100),
    // Los enlaces sin este dato siguen valiendo: es opcional.
    compare: z
      .string()
      .default("")
      .transform((v, ctx) => {
        if (v === "") return null;
        const [setupId, accountId, ...rest] = v.split(":");
        const ids = z.object({ setupId: z.uuid(), accountId: z.uuid() }).safeParse({ setupId, accountId });
        if (ids.success && rest.length === 0) return ids.data;
        ctx.addIssue({ code: "custom", message: "Elige una opción de la lista." });
        return z.NEVER;
      }),
  })
  .refine((v) => v.spread <= SPREADS[v.symbol].max, {
    path: ["spread"],
    error: "Es demasiado alto. Escríbelo en precio, no en pips.",
  });

const strategySchema = z.discriminatedUnion(
  "strategy",
  [
    z
      .object({ strategy: z.literal("emaCross"), fast: integer(1, 200), slow: integer(2, 300) })
      .refine((v) => v.fast < v.slow, {
        path: ["fast"],
        error: "La EMA rápida debe ser menor que la lenta.",
      }),
    z
      .object({
        strategy: z.literal("rsiLevels"),
        period: integer(2, 100),
        oversold: number(1, 99),
        overbought: number(1, 99),
      })
      .refine((v) => v.oversold < v.overbought, {
        path: ["oversold"],
        error: "La sobreventa debe ser menor que la sobrecompra.",
      }),
  ],
  { error: "Elige una opción de la lista." }
);

// Un setup dentro de una sola cuenta: mezclar demo con real, o monedas, falsea las cifras.
export type CompareTarget = { setupId: string; accountId: string };

export type LabRequest = {
  symbol: SymbolId;
  interval: IntervalId;
  history: number;
  compare: CompareTarget | null;
  config: BacktestConfig;
};

export type LabForm =
  | { status: "empty"; values: LabValues } // aún no se ha pedido ninguna prueba
  | { status: "invalid"; values: LabValues; errors: LabErrors }
  | { status: "ok"; values: LabValues; request: LabRequest };

// Lee el formulario desde la URL. Cualquiera puede escribirla a mano, así que se valida todo.
export function parseLabForm(params: Record<string, string | string[] | undefined>): LabForm {
  const raw: Partial<LabValues> = {};
  for (const field of FIELDS) {
    const value = Object.hasOwn(params, field) ? params[field] : undefined;
    const text = Array.isArray(value) ? value[0] : value;
    if (text !== undefined) raw[field] = text.slice(0, 100); // se guarda en la base: nada de textos enormes
  }

  const values = { ...DEFAULTS, ...raw };
  if (Object.keys(raw).length === 0) return { status: "empty", values };

  const base = baseSchema.safeParse(raw);
  const strategy = strategySchema.safeParse(raw);
  if (!base.success || !strategy.success) {
    const errors: LabErrors = {};
    for (const issue of [...(base.error?.issues ?? []), ...(strategy.error?.issues ?? [])]) {
      errors[issue.path[0] as LabField] ??= issue.message;
    }
    return { status: "invalid", values, errors };
  }

  const { symbol, interval, history, commission, compare, ...execution } = base.data;
  const s = strategy.data;
  return {
    status: "ok",
    values,
    request: {
      symbol,
      interval,
      history,
      compare,
      config: {
        ...execution,
        symbol,
        commissionPerLot: commission,
        strategy:
          s.strategy === "emaCross"
            ? { kind: s.strategy, fast: s.fast, slow: s.slow }
            : {
                kind: s.strategy,
                period: s.period,
                oversold: s.oversold,
                overbought: s.overbought,
              },
      },
    },
  };
}

// Enlace que vuelve a abrir una prueba. Solo lleva los campos conocidos.
export function labUrl(params: Partial<Record<string, string>>): string {
  const known = FIELDS.flatMap((f) => (params[f] === undefined ? [] : [[f, params[f]]]));
  return appendQuery("/lab", Object.fromEntries(known));
}

// Lee los mismos campos cuando llegan por una acción del servidor.
export function parseLabFormData(formData: FormData): LabForm {
  const texts = [...formData].filter((e): e is [string, string] => typeof e[1] === "string");
  return parseLabForm(Object.fromEntries(texts));
}
