import type { LabValues } from "@/lib/backtest/form";

// Los mismos campos de la prueba, para enviarlos otra vez a una acción del servidor.
export function HiddenLabFields({ values }: { values: LabValues }) {
  return Object.entries(values).map(([name, value]) => (
    <input key={name} type="hidden" name={name} value={value} />
  ));
}
