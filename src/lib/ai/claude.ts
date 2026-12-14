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

// Revisiones y análisis (más razonamiento) y chat (muchas llamadas pequeñas).
export const DEFAULT_MODEL = "claude-sonnet-5-5";
export const CHAT_DEFAULT_MODEL = "claude-haiku-5-5";

function makeClient(): Anthropic {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new AiError(
      "Falta configurar ANTHROPIC_API_KEY en el servidor. Agrégala a .env.local y reinicia."
    );
  }
  return new Anthropic({ apiKey, timeout: 90_000, maxRetries: 1 });
}

function toAiError(error: unknown): AiError {
  if (error instanceof AiError) return error;

  if (error instanceof Anthropic.APIError) {
    if (error.status === 401) return new AiError("La clave de la API de Claude no es válida.");
    if (error.status === 429) {
      return new AiError("Se alcanzó el límite de uso de la API. Espera un momento e inténtalo otra vez.");
    }
    if (error.status === 400 || error.status === 404) {
      return new AiError("La API rechazó la solicitud. Revisa el modelo configurado en las variables ANTHROPIC_MODEL o ANTHROPIC_CHAT_MODEL.");
    }
    return new AiError("El servicio de Claude no respondió bien. Inténtalo de nuevo en unos minutos.");
  }

  return new AiError("No se pudo generar el resultado. Inténtalo de nuevo.");
}

// Llama a Claude y devuelve una respuesta que cumple el esquema (salida estructurada).
export async function callStructured<S extends z.ZodType>(options: {
  system: string;
  prompt: string;
  schema: S;
  maxTokens: number;
}): Promise<{ data: z.infer<S>; model: string }> {
  const client = makeClient();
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
    throw toAiError(error);
  }
}

// Conversación de texto libre (chat). Por defecto usa un modelo más económico.
export async function callText(options: {
  system: string;
  messages: { role: "user" | "assistant"; content: string }[];
  maxTokens: number;
}): Promise<{ text: string; model: string }> {
  const client = makeClient();
  const model = process.env.ANTHROPIC_CHAT_MODEL || CHAT_DEFAULT_MODEL;

  try {
    const response = await client.messages.create({
      model,
      max_tokens: options.maxTokens,
      system: options.system,
      messages: options.messages,
    });

    if (response.stop_reason === "refusal") {
      throw new AiError("El modelo no pudo responder a eso. Prueba con otra pregunta.", true);
    }

    const text = response.content
      .flatMap((block) => (block.type === "text" ? [block.text] : []))
      .join("\n")
      .trim();

    if (!text) throw new AiError("La IA no devolvió texto. Inténtalo de nuevo.", true);

    return { text, model: response.model };
  } catch (error) {
    throw toAiError(error);
  }
}
