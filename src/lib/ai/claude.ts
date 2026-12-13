import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";

// Error con mensaje apto para mostrar al usuario.
// billable = true si la API llegó a procesar la solicitud (pudo costar dinero),
// y entonces el intento sigue contando para el límite de uso.
export class AiError extends Error {
  readonly billable: boolean;

  constructor(message: string, billable = false) {
    super(message);
    this.billable = billable;
  }
}

export const DEFAULT_MODEL = "claude-sonnet-5-5";

// Llama a Claude y devuelve una respuesta que cumple el esquema (salida estructurada).
export async function callStructured<S extends z.ZodType>(options: {
  system: string;
  prompt: string;
  schema: S;
  maxTokens: number;
}): Promise<{ data: z.infer<S>; model: string }> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new AiError(
      "Falta configurar ANTHROPIC_API_KEY en el servidor. Agrégala a .env.local y reinicia."
    );
  }

  const client = new Anthropic({ apiKey, timeout: 90_000, maxRetries: 1 });
  const model = process.env.ANTHROPIC_MODEL || DEFAULT_MODEL;

  try {
    const response = await client.messages.parse({
      model,
      max_tokens: options.maxTokens,
      system: options.system,
      messages: [{ role: "user", content: options.prompt }],
      output_config: { format: zodOutputFormat(options.schema) },
    });

    if (response.stop_reason === "refusal") {
      throw new AiError("El modelo no pudo generar este resultado. Inténtalo de nuevo.", true);
    }
    if (response.stop_reason === "max_tokens" || !response.parsed_output) {
      throw new AiError("La respuesta llegó incompleta. Inténtalo de nuevo.", true);
    }

    return { data: response.parsed_output as z.infer<S>, model: response.model };
  } catch (error) {
    if (error instanceof AiError) throw error;

    if (error instanceof Anthropic.APIError) {
      if (error.status === 401) throw new AiError("La clave de la API de Claude no es válida.");
      if (error.status === 429) {
        throw new AiError("Se alcanzó el límite de uso de la API. Espera un momento e inténtalo otra vez.");
      }
      if (error.status === 400) {
        throw new AiError("La API rechazó la solicitud. Revisa el modelo configurado en ANTHROPIC_MODEL.");
      }
      throw new AiError("El servicio de Claude no respondió bien. Inténtalo de nuevo en unos minutos.");
    }

    throw new AiError("No se pudo generar el resultado. Inténtalo de nuevo.");
  }
}
