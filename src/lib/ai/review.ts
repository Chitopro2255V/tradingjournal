import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { SYSTEM_PROMPT } from "./prompts";
import { ReviewSchema, type ReviewOutput } from "./review-schema";

// Error con mensaje apto para mostrar al usuario.
// billable = true si la API llegó a procesar la solicitud (pudo costar dinero),
// y entonces el intento sigue contando para el límite de uso.
export class ReviewError extends Error {
  readonly billable: boolean;

  constructor(message: string, billable = false) {
    super(message);
    this.billable = billable;
  }
}

export const DEFAULT_MODEL = "claude-sonnet-5-5";

export async function generateReview(
  userPrompt: string
): Promise<{ review: ReviewOutput; model: string }> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new ReviewError(
      "Falta configurar ANTHROPIC_API_KEY en el servidor. Agrégala a .env.local y reinicia."
    );
  }

  const client = new Anthropic({ apiKey, timeout: 90_000, maxRetries: 1 });
  const model = process.env.ANTHROPIC_MODEL || DEFAULT_MODEL;

  try {
    const response = await client.messages.parse({
      model,
      max_tokens: 4000,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: userPrompt }],
      output_config: { format: zodOutputFormat(ReviewSchema) },
    });

    if (response.stop_reason === "refusal") {
      throw new ReviewError("El modelo no pudo generar esta revisión. Inténtalo de nuevo.", true);
    }
    if (response.stop_reason === "max_tokens" || !response.parsed_output) {
      throw new ReviewError(
        "La respuesta llegó incompleta. Prueba con un periodo más corto.",
        true
      );
    }

    return { review: response.parsed_output, model: response.model };
  } catch (error) {
    if (error instanceof ReviewError) throw error;

    if (error instanceof Anthropic.APIError) {
      if (error.status === 401) {
        throw new ReviewError("La clave de la API de Claude no es válida.");
      }
      if (error.status === 429) {
        throw new ReviewError("Se alcanzó el límite de uso de la API. Espera un momento e inténtalo otra vez.");
      }
      if (error.status === 400) {
        throw new ReviewError("La API rechazó la solicitud. Revisa el modelo configurado en ANTHROPIC_MODEL.");
      }
      throw new ReviewError("El servicio de Claude no respondió bien. Inténtalo de nuevo en unos minutos.");
    }

    throw new ReviewError("No se pudo generar la revisión. Inténtalo de nuevo.");
  }
}
