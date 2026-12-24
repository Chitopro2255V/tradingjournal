import Link from "next/link";
import { deleteStrategy, saveStrategy } from "@/app/(app)/lab/actions";
import { labUrl, STRATEGY_LABELS, type LabValues } from "@/lib/backtest/form";
import { INTERVALS, SYMBOLS } from "@/lib/market/types";
import { card, dangerButton, h2Class, inputClass, labelClass, mutedText, secondaryButton } from "@/lib/ui";
import { ConfirmButton } from "./confirm-button";
import { HiddenLabFields } from "./lab-hidden-fields";
import { SubmitButton } from "./submit-button";

type SavedStrategy = { id: string; name: string; params: Record<string, string> };

const labelOf = (record: Record<string, string | { label: string }>, key: string) => {
  const found = Object.hasOwn(record, key) ? record[key] : undefined;
  return typeof found === "object" ? found.label : found ?? key;
};

export function SaveStrategyForm({ values }: { values: LabValues }) {
  return (
    <form action={saveStrategy} className={`${card} mt-6 flex flex-wrap items-end gap-3 p-4 sm:p-5`}>
      <HiddenLabFields values={values} />
      <div className="min-w-0 flex-1 basis-60">
        <label htmlFor="name" className={labelClass}>
          Guardar esta estrategia como
        </label>
        <input id="name" name="name" required maxLength={60} autoComplete="off" className={inputClass} />
      </div>
      <SubmitButton pendingText="Guardando..." className={`${secondaryButton} py-2.5`}>
        Guardar
      </SubmitButton>
    </form>
  );
}

export function SavedStrategies({ strategies }: { strategies: SavedStrategy[] }) {
  if (strategies.length === 0) return null;
  return (
    <section aria-labelledby="guardadas" className="mt-10">
      <h2 id="guardadas" className={h2Class}>
        Tus estrategias guardadas
      </h2>
      <p className={`${mutedText} mt-1`}>Al abrir una se vuelve a probar con los precios más recientes.</p>
      <ul className={`${card} mt-4 divide-y divide-line`}>
        {strategies.map((s) => (
          <li key={s.id} className="flex items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              {/* Sin precarga: abrir una prueba puede gastar créditos del proveedor de datos. */}
              <Link href={labUrl(s.params)} prefetch={false} className="font-medium hover:text-brand hover:underline">
                {s.name}
              </Link>
              <p className="text-xs text-muted">
                {[
                  labelOf(STRATEGY_LABELS, s.params.strategy),
                  labelOf(SYMBOLS, s.params.symbol),
                  labelOf(INTERVALS, s.params.interval),
                ].join(", ")}
              </p>
            </div>
            <form action={deleteStrategy}>
              <input type="hidden" name="id" value={s.id} />
              <ConfirmButton message={`¿Borrar la estrategia "${s.name}"?`} className={dangerButton}>
                Borrar
              </ConfirmButton>
            </form>
          </li>
        ))}
      </ul>
    </section>
  );
}
