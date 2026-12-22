import { AiError, DEFAULT_MODEL, callStructured } from "./claude";
import { SYSTEM_PROMPT } from "./prompts";
import { ReviewSchema, type ReviewOutput } from "./review-schema";

// Se mantiene el nombre ReviewError para el código que ya lo usa.
export { AiError as ReviewError, DEFAULT_MODEL };

export async function generateReview(
  userPrompt: string
): Promise<{ review: ReviewOutput; model: string }> {
  const { data, model } = await callStructured({
    system: SYSTEM_PROMPT,
    prompt: userPrompt,
    schema: ReviewSchema,
    // El razonamiento interno del modelo cuenta dentro de este límite: se deja margen.
    maxTokens: 8000,
    effort: "medium",
  });
  return { review: data, model };
}
