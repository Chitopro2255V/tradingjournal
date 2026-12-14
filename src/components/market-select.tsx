"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { INTERVALS, SYMBOLS, type IntervalId, type SymbolId } from "@/lib/market/types";
import { IconSpinner } from "./icons";
import { inputBase, labelClass } from "@/lib/ui";

// Cambia el par o la temporalidad al elegirlos: se actualiza el gráfico y el análisis.
export function MarketSelect({ symbol, interval }: { symbol: SymbolId; interval: IntervalId }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const go = (nextSymbol: SymbolId, nextInterval: IntervalId) =>
    startTransition(() => router.push(`/analysis?symbol=${nextSymbol}&interval=${nextInterval}`));

  return (
    <div className="flex items-end gap-3">
      <div>
        <label htmlFor="symbol" className={labelClass}>
          Par
        </label>
        <select
          id="symbol"
          value={symbol}
          onChange={(e) => go(e.target.value as SymbolId, interval)}
          className={`mt-1.5 ${inputBase} w-44`}
        >
          {(Object.keys(SYMBOLS) as SymbolId[]).map((id) => (
            <option key={id} value={id}>
              {SYMBOLS[id].label}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="interval" className={labelClass}>
          Temporalidad
        </label>
        <select
          id="interval"
          value={interval}
          onChange={(e) => go(symbol, e.target.value as IntervalId)}
          className={`mt-1.5 ${inputBase} w-36`}
        >
          {(Object.keys(INTERVALS) as IntervalId[]).map((id) => (
            <option key={id} value={id}>
              {INTERVALS[id].label}
            </option>
          ))}
        </select>
      </div>

      {pending && <IconSpinner className="mb-3 size-5 animate-spin text-brand" />}
    </div>
  );
}
