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

// Cuánto razona el modelo antes de responder. Los modelos 5.5 razonan por su cuenta, y esos
// tokens se descuentan del MISMO límite (max_tokens) que el texto visible. Con "low" razonan
// poco: respuestas más rápidas, más baratas y sin quedarse sin espacio para escribir.
export type Effort = "low" | "medium" | "high";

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

// Registro para los logs del servidor (Vercel): qué devolvió realmente el modelo.
function logResponse(label: string, response: { stop_reason: string | null; usage?: { output_tokens?: number }; content: { type: string }[] }) {
  console.error(`[ia] ${label}`, {
    stop_reason: response.stop_reason,
    output_tokens: response.usage?.output_tokens,
    bloques: response.content.map((b) => b.type),
  });
}

// Llama a Claude y devuelve una respuesta que cumple el esquema (salida estructurada).
export async function callStructured<S extends z.ZodType>(options: {
  system: string;
  prompt: string;
  schema: S;
  maxTokens: number;
  effort?: Effort;
}): Promise<{ data: z.infer<S>; model: string }> {
  const client = makeClient();
  const model = process.env.ANTHROPIC_MODEL || DEFAULT_MODEL;

  try {
    const response = await client.messages.parse({
      model,
      max_tokens: options.maxTokens,
      system: options.system,
      messages: [{ role: "user", content: options.prompt }],
      output_config: { format: zodOutputFormat(options.schema), effort: options.effort ?? "medium" },
    });

    if (response.stop_reason === "refusal") {
      throw new AiError("El modelo no pudo generar este resultado. Inténtalo de nuevo.", true);
    }
    if (response.stop_reason === "max_tokens" || !response.parsed_output) {
      logResponse("respuesta estructurada incompleta", response);
      throw new AiError("La respuesta llegó incompleta. Inténtalo de nuevo.", true);
    }

    return { data: response.parsed_output as z.infer<S>, model: response.model };
  } catch (error) {
    throw toAiError(error);
  }
}

// Conversación de texto libre (chat). Por defecto usa un modelo más económico.
// truncated = true si la respuesta se cortó por llegar al límite: se puede pedir que continúe.
export async function callText(options: {
  system: string;
  messages: { role: "user" | "assistant"; content: string }[];
  maxTokens: number;
  effort?: Effort;
}): Promise<{ text: string; model: string; truncated: boolean }> {
  const client = makeClient();
  const model = process.env.ANTHROPIC_CHAT_MODEL || CHAT_DEFAULT_MODEL;

  try {
    const response = await client.messages.create({
      model,
      max_tokens: options.maxTokens,
      system: options.system,
      messages: options.messages,
      output_config: { effort: options.effort ?? "low" },
    });

    if (response.stop_reason === "refusal") {
      throw new AiError("El modelo no pudo responder a eso. Prueba con otra pregunta.", true);
    }

    // Se ignoran los bloques de razonamiento: solo cuenta el texto.
    const text = response.content
      .flatMap((block) => (block.type === "text" ? [block.text] : []))
      .join("\n")
      .trim();
    const truncated = response.stop_reason === "max_tokens";

    if (!text) {
      logResponse("respuesta sin texto", response);
      throw new AiError(
        truncated
          ? "La IA se quedó sin espacio para responder. Inténtalo de nuevo."
          : "La IA no devolvió texto. Inténtalo de nuevo.",
        true
      );
    }
    if (truncated) logResponse("respuesta cortada por el límite", response);

    return { text, model: response.model, truncated };
  } catch (error) {
    throw toAiError(error);
  }
}
