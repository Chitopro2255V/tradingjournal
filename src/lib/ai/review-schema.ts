import { z } from "zod";

// Forma de la respuesta de Claude. La API la garantiza con salida estructurada.
// Nota: los enums son en español y en minúsculas, sin variantes de mayúsculas.
export const ReviewSchema = z.object({
  summary: z
    .string()
    .describe("Resumen de 2 a 4 frases sobre cómo operó el usuario en este periodo."),
  strengths: z
    .array(
      z.object({
        title: z.string().describe("Fortaleza, en pocas palabras."),
        detail: z.string().describe("Evidencia concreta de los datos."),
      })
    )
    .describe("Entre 0 y 3 cosas que el usuario hace bien, solo si los datos lo respaldan."),
  patterns: z
    .array(
      z.object({
        title: z.string().describe("Nombre corto del patrón."),
        detail: z.string().describe("Qué se observa, con cifras de los datos y en lenguaje de hipótesis."),
        severity: z.enum(["baja", "media", "alta"]),
        trade_refs: z
          .array(z.number())
          .describe("Números de operación (#n) que ilustran el patrón."),
      })
    )
    .describe("Entre 1 y 4 patrones de conducta, ordenados por importancia."),
  suggestions: z
    .array(
      z.object({
        action: z.string().describe("Acción de proceso concreta y verificable."),
        why: z.string().describe("Por qué ayudaría, según los datos."),
      })
    )
    .describe("Entre 2 y 4 sugerencias sobre el proceso, nunca sobre qué operar."),
  caveats: z
    .array(z.string())
    .describe("Límites del análisis: muestra pequeña, datos faltantes, etc."),
});

export type ReviewOutput = z.infer<typeof ReviewSchema>;
