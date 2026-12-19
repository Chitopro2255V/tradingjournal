import { describe, it, expect } from "vitest";
import {
  CHAT_SYSTEM_PROMPT,
  HISTORY_WINDOW,
  buildChatContext,
  buildChatSystem,
  buildThreadTitle,
  trimHistory,
  type ChatTurn,
} from "../src/lib/ai/chat-prompts";
import type { StoredAnalysis } from "../src/lib/ai/analysis-schema";
import { DEFAULT_SELECTION, TV_INTERVALS, TV_SYMBOLS, parseSelection } from "../src/lib/market/chart";
import { INTERVALS, SYMBOLS } from "../src/lib/market/types";
import { appendQuery, chatUrl } from "../src/lib/url";

const result: StoredAnalysis = {
  summary: "Contexto lateral con sesgo alcista débil.",
  bias: "alcista",
  clarity: "media",
  keyLevels: [
    { type: "soporte", price: 1.0802, note: "Último pivote mínimo" },
    { type: "resistencia", price: 1.0868, note: "Máximo reciente" },
  ],
  scenarios: [
    { name: "Continuación", direction: "alcista", condition: "cierre sobre 1.0868", invalidationPrice: 1.0795, targetPrice: 1.0925, note: "Sin confirmación" },
    { name: "Giro", direction: "bajista", condition: "cierre bajo 1.0802", invalidationPrice: null, targetPrice: null, note: "" },
  ],
  riskNotes: ["Volatilidad moderada"],
  caveats: ["No garantiza resultados"],
  stale: false,
};

const base = {
  symbol: "EURUSD",
  interval: "1h",
  createdAt: new Date("2026-12-14T08:00:00Z"),
  lastCandleAt: new Date("2026-12-14T07:00:00Z"),
  lastPrice: "1.08350",
  atr: "0.00120",
  stale: false,
  result,
};

describe("buildChatContext", () => {
  const ctx = buildChatContext(base);

  it("identifica el instrumento, la temporalidad y las fechas", () => {
    expect(ctx).toContain("EUR/USD");
    expect(ctx).toContain("1 hora");
    expect(ctx).toContain("2026-12-14 08:00 UTC");
    expect(ctx).toContain("datos hasta 2026-12-14 07:00 UTC");
  });

  it("incluye el sesgo, los niveles y los escenarios con sus precios", () => {
    expect(ctx).toContain("Sesgo: alcista (claridad media)");
    expect(ctx).toContain("soporte en 1.08020");
    expect(ctx).toContain("se anula en 1.07950");
    expect(ctx).toContain("zona de interés 1.09250");
  });

  it("omite precios nulos sin romper el escenario", () => {
    expect(ctx).toContain("2) Giro (bajista): se confirmaría si cierre bajo 1.0802");
    expect(ctx).not.toContain("null");
  });

  it("avisa de que el precio actual es desconocido y del estado del mercado", () => {
    expect(ctx).toContain("foto del momento en que se generó");
    expect(ctx).toContain("Estado del mercado al generarlo: activo");
    expect(buildChatContext({ ...base, stale: true })).toContain("cerrado");
  });

  it("usa 2 decimales para el oro", () => {
    const gold = buildChatContext({ ...base, symbol: "XAUUSD", lastPrice: "2654.3200", atr: "12.5000" });
    expect(gold).toContain("XAU/USD (oro)");
    expect(gold).toContain("Precio de referencia al generarlo: 2654.32. ATR: 12.50");
  });

  it("buildChatSystem junta las reglas, el mercado en vivo y el análisis", () => {
    const system = buildChatSystem({ live: "DATOS ACTUALES DEL MERCADO (x)", analysis: ctx });
    expect(system.startsWith(CHAT_SYSTEM_PROMPT)).toBe(true);
    expect(system).toContain("DATOS ACTUALES DEL MERCADO (x)");
    expect(system).toContain("ANÁLISIS DE REFERENCIA");
  });

  it("sin datos en vivo lo dice, para que la IA no suponga el precio", () => {
    const system = buildChatSystem({ live: null, analysis: ctx });
    expect(system).toContain("no se pudieron descargar");
  });

  it("sin análisis lo dice en lugar de inventar uno", () => {
    const system = buildChatSystem({ live: "x", analysis: null });
    expect(system).toContain("todavía no hay un análisis");
  });

  it("las reglas distinguen lo que la IA sabe de lo que no ve", () => {
    expect(CHAT_SYSTEM_PROMPT).toContain("NO ves lo que el usuario dibuja");
    expect(CHAT_SYSTEM_PROMPT).toContain("DATOS ACTUALES DEL MERCADO");
  });

  it("las reglas prohíben órdenes y predicciones", () => {
    expect(CHAT_SYSTEM_PROMPT).toContain("No predices el precio");
    expect(CHAT_SYSTEM_PROMPT).toContain("No das órdenes de compra o venta");
  });
});

describe("trimHistory", () => {
  const turns = (n: number): ChatTurn[] =>
    Array.from({ length: n }, (_, i) => ({ role: i % 2 === 0 ? "user" : "assistant", content: `m${i}` }));

  it("deja pasar un historial corto sin tocarlo", () => {
    expect(trimHistory(turns(4))).toHaveLength(4);
  });

  it("conserva solo los últimos mensajes de la ventana", () => {
    const out = trimHistory(turns(40));
    expect(out.length).toBeLessThanOrEqual(HISTORY_WINDOW);
    expect(out.at(-1)?.content).toBe("m39");
  });

  it("siempre empieza con un mensaje del usuario", () => {
    // 17 mensajes: la ventana de 16 empezaría con una respuesta de la IA
    const out = trimHistory(turns(18));
    expect(out[0].role).toBe("user");
    expect(out.length % 2).toBe(0);
  });

  it("devuelve vacío si no hay ningún mensaje del usuario", () => {
    expect(trimHistory([{ role: "assistant", content: "hola" }])).toEqual([]);
  });
});

describe("gráfico y selección", () => {
  it("todos los pares y temporalidades tienen equivalente en TradingView", () => {
    for (const id of Object.keys(SYMBOLS)) expect(TV_SYMBOLS[id as keyof typeof SYMBOLS]).toMatch(/^[A-Z]+:[A-Z]+$/);
    for (const id of Object.keys(INTERVALS)) expect(TV_INTERVALS[id as keyof typeof INTERVALS]).toBeTruthy();
  });

  it("parseSelection acepta valores válidos", () => {
    expect(parseSelection("XAUUSD", "4h")).toEqual({ symbol: "XAUUSD", interval: "4h" });
  });

  it("parseSelection rechaza valores raros y cae al predeterminado", () => {
    expect(parseSelection("BTCUSD", "1min")).toEqual(DEFAULT_SELECTION);
    expect(parseSelection(undefined, undefined)).toEqual(DEFAULT_SELECTION);
    expect(parseSelection("__proto__", "constructor")).toEqual(DEFAULT_SELECTION);
  });
});

describe("appendQuery", () => {
  it("añade parámetros a una ruta sin query", () => {
    expect(appendQuery("/analysis", { error: "x" })).toBe("/analysis?error=x");
  });

  it("respeta la query que ya trae la ruta", () => {
    expect(appendQuery("/analysis?symbol=EURUSD&interval=1h", { ok: "new" })).toBe(
      "/analysis?symbol=EURUSD&interval=1h&ok=new"
    );
  });

  it("codifica los caracteres especiales", () => {
    expect(appendQuery("/a", { error: "Elige & prueba #1" })).toBe("/a?error=Elige+%26+prueba+%231");
  });

  it("sustituye un parámetro repetido en lugar de duplicarlo", () => {
    expect(appendQuery("/a?ok=old", { ok: "new" })).toBe("/a?ok=new");
  });
});

describe("buildThreadTitle", () => {
  it("usa la primera pregunta como título", () => {
    expect(buildThreadTitle("¿Qué significa el sesgo?")).toBe("¿Qué significa el sesgo?");
  });
  it("colapsa espacios y saltos de línea", () => {
    expect(buildThreadTitle("  hola \n\n  mundo  ")).toBe("hola mundo");
  });
  it("recorta los títulos largos con puntos suspensivos", () => {
    const title = buildThreadTitle("a".repeat(200));
    expect(title.length).toBeLessThanOrEqual(48);
    expect(title.endsWith("…")).toBe(true);
  });
  it("un mensaje vacío da un título genérico", () => {
    expect(buildThreadTitle("   ")).toBe("Nueva conversación");
  });
});

describe("chatUrl", () => {
  it("arma el enlace a una conversación con su gráfico", () => {
    expect(chatUrl("EURUSD", "1h", "abc")).toBe("/analysis?symbol=EURUSD&interval=1h&chat=abc");
  });
  it("una conversación nueva usa chat=new", () => {
    expect(chatUrl("XAUUSD", "4h", "new")).toBe("/analysis?symbol=XAUUSD&interval=4h&chat=new");
  });
});
