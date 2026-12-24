import { SETUP_MAX } from "@/lib/setups";
import { inputClass, labelClass } from "@/lib/ui";

// Campo de texto con sugerencias: se elige un setup ya usado o se escribe uno nuevo.
export function SetupField({ names, defaultValue = "" }: { names: string[]; defaultValue?: string }) {
  return (
    <div className="sm:col-span-2">
      <label htmlFor="setup" className={labelClass}>
        Setup
      </label>
      <input
        id="setup"
        name="setup"
        list="setup-names"
        maxLength={SETUP_MAX}
        autoComplete="off"
        placeholder="Retroceso a soporte"
        defaultValue={defaultValue}
        aria-describedby="setup-note"
        className={inputClass}
      />
      <datalist id="setup-names">
        {names.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <p id="setup-note" className="mt-1 text-xs text-muted">
        La estrategia o patrón que seguiste. En el laboratorio puedes compararlo con una simulación.
      </p>
    </div>
  );
}
