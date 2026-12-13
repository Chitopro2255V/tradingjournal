import { z } from "zod";

// Respuesta de Claude para el análisis técnico. Sin valores nulos: la API los
// admite mal, así que cada nivel lleva siempre un precio y el código descarta
// después los que no coinciden con los datos.
export const AnalysisSchema = z.object({
  summary: z
    .string()
    .describe("Contexto técnico en 2 a 4 frases, sin promesas ni certezas."),
  bias: z
    .enum(["alcista", "bajista", "neutral"])
    .describe("Sesgo técnico actual según los datos, no una predicción."),
  clarity: z
    .enum(["baja", "media", "alta"])
    .describe("Qué tan alineados están los indicadores entre sí."),
  key_levels: z
    .array(
      z.object({
        type: z.enum(["soporte", "resistencia"]),
        price: z.number().describe("Precio tomado de los datos entregados."),
        note: z.string().describe("Por qué importa ese nivel."),
      })
    )
    .describe("Entre 2 y 4 niveles, apoyados en los pivotes o el rango entregados."),
  scenarios: z
    .array(
      z.object({
        name: z.string().describe("Nombre corto del escenario."),
        direction: z.enum(["alcista", "bajista", "lateral"]),
        condition: z.string().describe("Qué tendría que ocurrir para que este escenario se confirme."),
        invalidation_price: z.number().describe("Precio que anula el escenario."),
        target_price: z.number().describe("Zona hacia la que apuntaría si se confirma."),
        note: z.string().describe("Matiz o riesgo de este escenario."),
      })
    )
    .describe("2 o 3 escenarios posibles, incluido uno contrario al sesgo."),
  risk_notes: z
    .array(z.string())
    .describe("Riesgos concretos: volatilidad, niveles cercanos, señales contradictorias."),
  caveats: z
    .array(z.string())
    .describe("Límites del análisis, incluyendo lo que los datos no muestran."),
});

export type AnalysisOutput = z.infer<typeof AnalysisSchema>;

// Forma en que se guarda en market_analyses.result (jsonb), ya depurada por código.
export type StoredAnalysis = {
  summary: string;
  bias: "alcista" | "bajista" | "neutral";
  clarity: "baja" | "media" | "alta";
  keyLevels: { type: "soporte" | "resistencia"; price: number; note: string }[];
  scenarios: {
    name: string;
    direction: "alcista" | "bajista" | "lateral";
    condition: string;
    invalidationPrice: number | null;
    targetPrice: number | null;
    note: string;
  }[];
  riskNotes: string[];
  caveats: string[];
  stale: boolean; // el mercado parecía cerrado al generarlo
};
