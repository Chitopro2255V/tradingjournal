"use client";

import Form from "next/form";
import { useState } from "react";
import {
  HISTORY_OPTIONS,
  SPREADS,
  STRATEGY_LABELS,
  type LabErrors,
  type LabField,
  type LabValues,
} from "@/lib/backtest/form";
import type { Strategy } from "@/lib/backtest/types";
import { INTERVALS, SYMBOLS, type IntervalId, type SymbolId } from "@/lib/market/types";
import { card, inputClass, labelClass, primaryButton } from "@/lib/ui";
import { IconFlask } from "./icons";
import { SubmitButton } from "./submit-button";

const keysOf = <K extends string>(record: Record<K, unknown>) => Object.keys(record) as K[];

export type CompareOption = { value: string; label: string };

// Si la URL trae un valor desconocido, el desplegable muestra la primera opción.
const pick = <K extends string>(options: K[], value: string): K =>
  options.find((o) => o === value) ?? options[0];

function Field({
  name,
  label,
  hint,
  error,
  children,
}: {
  name: LabField;
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={name} className={labelClass}>
        {label}
      </label>
      {children}
      {(error ?? hint) && (
        <p id={`${name}-note`} className={`mt-1 text-xs ${error ? "text-loss" : "text-muted"}`}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}

// Envía por GET: la prueba queda en la URL, así que se puede guardar o compartir el enlace.
export function LabForm({
  values,
  errors = {},
  compareOptions = [],
}: {
  values: LabValues;
  errors?: LabErrors;
  compareOptions?: CompareOption[];
}) {
  const [symbol, setSymbol] = useState(pick(keysOf(SYMBOLS), values.symbol));
  const [strategy, setStrategy] = useState(pick(keysOf(STRATEGY_LABELS), values.strategy));
  const [spread, setSpread] = useState(values.spread);

  const describe = (name: LabField, hint?: string) => ({
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] || hint ? `${name}-note` : undefined,
  });

  const numeric = (name: LabField, label: string, hint?: string) => (
    // La clave evita que React reutilice un campo, con su valor, al cambiar de estrategia.
    <Field key={name} name={name} label={label} hint={hint} error={errors[name]}>
      <input
        id={name}
        name={name}
        type="number"
        step="any"
        min="0"
        required
        defaultValue={values[name]}
        className={inputClass}
        {...describe(name, hint)}
      />
    </Field>
  );

  return (
    <Form action="/lab" scroll={false} className={`${card} p-4 sm:p-5`}>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field name="symbol" label="Par" error={errors.symbol}>
          <select
            id="symbol"
            name="symbol"
            value={symbol}
            onChange={(e) => {
              const next = e.target.value as SymbolId;
              setSymbol(next);
              // El spread de un par no tiene sentido en el otro.
              setSpread(SPREADS[next].initial);
            }}
            className={inputClass}
            {...describe("symbol")}
          >
            {keysOf(SYMBOLS).map((id) => (
              <option key={id} value={id}>
                {SYMBOLS[id].label}
              </option>
            ))}
          </select>
        </Field>
        <Field name="interval" label="Temporalidad" error={errors.interval}>
          <select
            id="interval"
            name="interval"
            defaultValue={pick<IntervalId>(keysOf(INTERVALS), values.interval)}
            className={inputClass}
            {...describe("interval")}
          >
            {keysOf(INTERVALS).map((id) => (
              <option key={id} value={id}>
                {INTERVALS[id].label}
              </option>
            ))}
          </select>
        </Field>
        <Field name="history" label="Historia" error={errors.history}>
          <select
            id="history"
            name="history"
            defaultValue={pick([...HISTORY_OPTIONS], values.history)}
            className={inputClass}
            {...describe("history")}
          >
            {HISTORY_OPTIONS.map((count) => (
              <option key={count} value={count}>
                {count} velas
              </option>
            ))}
          </select>
        </Field>
        <Field name="strategy" label="Estrategia" error={errors.strategy}>
          <select
            id="strategy"
            name="strategy"
            value={strategy}
            onChange={(e) => setStrategy(e.target.value as Strategy["kind"])}
            className={inputClass}
            {...describe("strategy")}
          >
            {keysOf(STRATEGY_LABELS).map((id) => (
              <option key={id} value={id}>
                {STRATEGY_LABELS[id]}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <fieldset className="mt-6">
        <legend className="font-display text-base font-semibold">Reglas</legend>
        <p className="mt-1 text-sm text-muted">
          {strategy === "emaCross"
            ? "Compra cuando la EMA rápida cruza por encima de la lenta y vende en el cruce contrario."
            : "Compra cuando el RSI vuelve a subir desde sobreventa y vende cuando vuelve a bajar desde sobrecompra."}
        </p>
        <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {strategy === "emaCross" ? (
            <>
              {numeric("fast", "EMA rápida", "Velas")}
              {numeric("slow", "EMA lenta", "Velas")}
            </>
          ) : (
            <>
              {numeric("period", "Periodo del RSI", "Velas")}
              {numeric("oversold", "Sobreventa")}
              {numeric("overbought", "Sobrecompra")}
            </>
          )}
          {numeric("atrPeriod", "Periodo del ATR", "Velas")}
          {numeric("stopAtr", "Stop loss", "Distancia en múltiplos de ATR")}
          {numeric("takeAtr", "Take profit", "Distancia en múltiplos de ATR")}
        </div>
      </fieldset>

      <fieldset className="mt-6">
        <legend className="font-display text-base font-semibold">Tamaño y costos</legend>
        <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {numeric("volume", "Lotes por operación")}
          <Field name="spread" label="Spread" hint={SPREADS[symbol].hint} error={errors.spread}>
            <input
              id="spread"
              name="spread"
              type="number"
              step="any"
              min="0"
              required
              value={spread}
              onChange={(e) => setSpread(e.target.value)}
              className={inputClass}
              {...describe("spread", SPREADS[symbol].hint)}
            />
          </Field>
          {numeric("commission", "Comisión por lote", "USD, ida y vuelta")}
        </div>
      </fieldset>

      <fieldset className="mt-6">
        <legend className="font-display text-base font-semibold">Tus operaciones reales</legend>
        {compareOptions.length === 0 ? (
          <p className="mt-1 text-sm text-muted">
            Escribe un setup en el diario de tus operaciones cerradas y podrás compararlo aquí.
          </p>
        ) : (
          <div className="mt-3 max-w-md">
            <Field name="compare" label="Comparar con un setup" error={errors.compare}>
              <select
                id="compare"
                name="compare"
                defaultValue={pick(["", ...compareOptions.map((o) => o.value)], values.compare)}
                className={inputClass}
                {...describe("compare")}
              >
                <option value="">No comparar</option>
                {compareOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        )}
      </fieldset>

      <SubmitButton pendingText="Probando..." className={`${primaryButton} mt-6`}>
        <IconFlask className="size-4" />
        Probar estrategia
      </SubmitButton>
    </Form>
  );
}
