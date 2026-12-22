import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const sdk = vi.hoisted(() => ({
  create: vi.fn(),
  parse: vi.fn(),
  ctorArgs: [] as unknown[],
}));

vi.mock("@anthropic-ai/sdk", () => {
  class APIError extends Error {
    status?: number;
    constructor(status: number) {
      super(`HTTP ${status}`);
      this.status = status;
    }
  }
  class Anthropic {
    static APIError = APIError;
    messages = { create: sdk.create, parse: sdk.parse };
    constructor(args: unknown) {
      sdk.ctorArgs.push(args);
    }
  }
  return { default: Anthropic };
});

import Anthropic from "@anthropic-ai/sdk";
import { AiError, callStructured, callText } from "../src/lib/ai/claude";

const reply = (over: Record<string, unknown> = {}) => ({
  model: "claude-haiku-5-5",
  stop_reason: "end_turn",
  usage: { output_tokens: 120 },
  content: [{ type: "text", text: "Hola." }],
  ...over,
});

const ask = () =>
  callText({ system: "s", messages: [{ role: "user", content: "hola" }], maxTokens: 3000 });

beforeEach(() => {
  sdk.create.mockReset();
  sdk.parse.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  process.env.ANTHROPIC_API_KEY = "test-key";
  delete process.env.ANTHROPIC_MODEL;
  delete process.env.ANTHROPIC_CHAT_MODEL;
});

describe("callText", () => {
  it("pide esfuerzo bajo, con el límite que se le indique, y usa Haiku por defecto", async () => {
    sdk.create.mockResolvedValue(reply());
    await ask();
    expect(sdk.create.mock.calls[0][0]).toMatchObject({
      model: "claude-haiku-5-5",
      max_tokens: 3000,
      output_config: { effort: "low" },
    });
  });

  it("el modelo del chat se puede cambiar con ANTHROPIC_CHAT_MODEL", async () => {
    process.env.ANTHROPIC_CHAT_MODEL = "claude-sonnet-5-5";
    sdk.create.mockResolvedValue(reply());
    await ask();
    expect(sdk.create.mock.calls[0][0].model).toBe("claude-sonnet-5-5");
  });

  it("devuelve el texto e ignora los bloques de razonamiento", async () => {
    sdk.create.mockResolvedValue(
      reply({ content: [{ type: "thinking", thinking: "" }, { type: "text", text: "Respuesta." }] })
    );
    expect(await ask()).toEqual({ text: "Respuesta.", model: "claude-haiku-5-5", truncated: false });
  });

  it("junta varios bloques de texto", async () => {
    sdk.create.mockResolvedValue(
      reply({ content: [{ type: "text", text: "uno" }, { type: "text", text: "dos" }] })
    );
    expect((await ask()).text).toBe("uno\ndos");
  });

  it("si se corta por el límite pero hay texto, lo devuelve marcado como cortado", async () => {
    sdk.create.mockResolvedValue(reply({ stop_reason: "max_tokens" }));
    expect(await ask()).toMatchObject({ text: "Hola.", truncated: true });
  });

  it("si el razonamiento se comió todo el límite (sin texto), da un error que explica qué pasó", async () => {
    sdk.create.mockResolvedValue(
      reply({ stop_reason: "max_tokens", content: [{ type: "thinking", thinking: "" }] })
    );
    const error = await ask().catch((e) => e);
    expect(error).toBeInstanceOf(AiError);
    expect(error.message).toContain("sin espacio");
    expect(error.billable).toBe(true); // la API sí procesó y cobró tokens
  });

  it("una respuesta vacía sin otra explicación también es un error cobrado", async () => {
    sdk.create.mockResolvedValue(reply({ content: [] }));
    const error = await ask().catch((e) => e);
    expect(error.message).toContain("no devolvió texto");
    expect(error.billable).toBe(true);
  });

  it("el diagnóstico queda en los logs del servidor", async () => {
    sdk.create.mockResolvedValue(
      reply({ stop_reason: "max_tokens", content: [{ type: "thinking", thinking: "" }], usage: { output_tokens: 3000 } })
    );
    await ask().catch(() => undefined);
    expect(console.error).toHaveBeenCalledWith("[ia] respuesta sin texto", {
      stop_reason: "max_tokens",
      output_tokens: 3000,
      bloques: ["thinking"],
    });
  });

  it("una negativa del modelo es un error cobrado", async () => {
    sdk.create.mockResolvedValue(reply({ stop_reason: "refusal", content: [] }));
    const error = await ask().catch((e) => e);
    expect(error).toBeInstanceOf(AiError);
    expect(error.billable).toBe(true);
  });

  it("sin clave configurada falla con un mensaje claro y sin llamar a la API", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const error = await ask().catch((e) => e);
    expect(error.message).toContain("ANTHROPIC_API_KEY");
    expect(error.billable).toBe(false);
    expect(sdk.create).not.toHaveBeenCalled();
  });

  it.each([
    [401, "clave"],
    [429, "límite"],
    [400, "ANTHROPIC_CHAT_MODEL"],
    [500, "no respondió bien"],
  ])("un error HTTP %i da un mensaje claro y no se cobra", async (status, fragment) => {
    sdk.create.mockRejectedValue(new (Anthropic as unknown as { APIError: new (s: number) => Error }).APIError(status));
    const error = await ask().catch((e) => e);
    expect(error.message).toContain(fragment);
    expect(error.billable).toBe(false);
  });

  it("un error inesperado también se traduce, sin filtrar detalles", async () => {
    sdk.create.mockRejectedValue(new Error("ECONNRESET secreto interno"));
    const error = await ask().catch((e) => e);
    expect(error.message).not.toContain("secreto");
    expect(error.billable).toBe(false);
  });
});

describe("callStructured", () => {
  const schema = z.object({ ok: z.boolean() });
  const run = (effort?: "low" | "medium" | "high") =>
    callStructured({ system: "s", prompt: "p", schema, maxTokens: 8000, effort });

  it("manda el formato del esquema y esfuerzo medio por defecto, con el límite indicado", async () => {
    sdk.parse.mockResolvedValue({ ...reply({ model: "claude-sonnet-5-5" }), parsed_output: { ok: true } });
    const result = await run();
    const params = sdk.parse.mock.calls[0][0];
    expect(params).toMatchObject({ model: "claude-sonnet-5-5", max_tokens: 8000 });
    expect(params.output_config.effort).toBe("medium");
    expect(params.output_config.format).toBeTruthy();
    expect(result).toEqual({ data: { ok: true }, model: "claude-sonnet-5-5" });
  });

  it("respeta el esfuerzo que se le pida", async () => {
    sdk.parse.mockResolvedValue({ ...reply(), parsed_output: { ok: true } });
    await run("high");
    expect(sdk.parse.mock.calls[0][0].output_config.effort).toBe("high");
  });

  it("si se queda sin espacio, avisa que llegó incompleta (cobrada) y lo deja en los logs", async () => {
    sdk.parse.mockResolvedValue({ ...reply({ stop_reason: "max_tokens", content: [] }), parsed_output: null });
    const error = await run().catch((e) => e);
    expect(error.message).toContain("incompleta");
    expect(error.billable).toBe(true);
    expect(console.error).toHaveBeenCalled();
  });
});
