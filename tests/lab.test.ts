import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runBacktest, splitBacktest, tradableCandles, type BacktestConfig } from "../src/lib/backtest";
import { parseLabForm } from "../src/lib/backtest/form";
import type { Candle } from "../src/lib/market/types";

const HOUR = 3_600_000;
const at = (i: number) => new Date(Date.UTC(2026, 0, 1, i));

function wave(n: number): Candle[] {
  const price = (i: number) => 1.1 + 0.01 * Math.sin(i / 9) + 0.004 * Math.sin(i / 2.3);
  return Array.from({ length: n }, (_, i) => {
    const open = price(i);
    const close = price(i + 1);
    return {
      time: at(i),
      open,
      high: Math.max(open, close) + 0.0006,
      low: Math.min(open, close) - 0.0006,
      close,
    };
  });
}

const config: BacktestConfig = {
  symbol: "EURUSD",
  strategy: { kind: "emaCross", fast: 5, slow: 15 },
  volume: 0.1,
  atrPeriod: 14,
  stopAtr: 1,
  takeAtr: 2,
  spread: 0.0001,
  commissionPerLot: 7,
};

describe("velas aptas para operar", () => {
  const flat = (iso: string): Candle => ({ time: new Date(iso), open: 1, high: 1, low: 1, close: 1 });
  const every = (from: string, hours: number, n: number) =>
    Array.from({ length: n }, (_, i) =>
      flat(new Date(Date.parse(from) + i * hours * HOUR).toISOString())
    );
  const later = new Date("2027-01-01T00:00:00Z");
  const kept = (candles: Candle[], interval: "1h" | "4h" | "1day") =>
    tradableCandles(candles, interval, later).map((c) => c.time.toISOString().slice(5, 16));

  it("descarta la vela en curso y conserva la que cierra justo ahora", () => {
    const candles = wave(5); // jueves
    const lastStart = candles[4].time.getTime();
    expect(tradableCandles(candles, "1h", new Date(lastStart + HOUR - 1))).toHaveLength(4);
    expect(tradableCandles(candles, "1h", new Date(lastStart + HOUR))).toHaveLength(5);
  });

  it("descarta velas repetidas, que el motor rechazaría", () => {
    const [a, b, c] = wave(3);
    expect(tradableCandles([a, b, b, c], "1h", later)).toEqual([a, b, c]);
  });

  it("en 1h quita el fin de semana, siguiendo el horario de invierno y de verano", () => {
    // Viernes a lunes. En invierno Nueva York cierra a las 22:00 UTC; en verano, a las 21:00.
    const winter = kept(every("2026-12-11T20:00:00Z", 1, 56), "1h");
    expect(winter).toEqual(["12-11T20:00", "12-11T21:00", "12-13T22:00", "12-13T23:00", "12-14T00:00", "12-14T01:00", "12-14T02:00", "12-14T03:00"]);
    const summer = kept(every("2026-07-10T20:00:00Z", 1, 50), "1h");
    expect(summer).toEqual(["07-10T20:00", "07-12T21:00"]);
  });

  it("en 4h conserva las velas que contienen el cierre y la apertura", () => {
    expect(kept(every("2026-12-11T16:00:00Z", 4, 15), "4h")).toEqual([
      "12-11T16:00", "12-11T20:00", "12-13T20:00", "12-14T00:00",
    ]);
  });

  it("en diario deja cinco velas por semana", () => {
    expect(kept(every("2026-12-07T00:00:00Z", 24, 14), "1day")).toHaveLength(10);
  });
});

describe("división 70/30", () => {
  const candles = wave(400);
  const { train, test } = splitBacktest(candles, config);

  it("reparte todas las velas sin solaparse", () => {
    expect([train.candles, test.candles]).toEqual([280, 120]);
    expect(train).toMatchObject({ from: at(0), to: at(279) });
    expect(test).toMatchObject({ from: at(280), to: at(399) });
  });

  it("el ajuste no ve nada del tramo de comprobación", () => {
    const altered = candles.map((c, i) =>
      i < 280 ? c : { ...c, open: 2, high: 2.1, low: 1.9, close: 2 }
    );
    expect(splitBacktest(altered, config).train).toEqual(train);
    expect(train.trades).toEqual(runBacktest(candles.slice(0, 280), config));
  });

  it("la comprobación solo opera desde el corte", () => {
    expect(test.trades.length).toBeGreaterThan(0);
    for (const t of test.trades) expect(t.openedAt.getTime()).toBeGreaterThanOrEqual(at(280).getTime());
  });

  it("la comprobación usa la historia previa para calentar los indicadores", () => {
    // Con una EMA de 100 velas, empezar de cero en el corte dejaría casi todo el tramo sin señales.
    const slow: BacktestConfig = { ...config, strategy: { kind: "emaCross", fast: 5, slow: 100 } };
    const cold = runBacktest(candles.slice(280), slow);
    expect(splitBacktest(candles, slow).test.trades.length).toBeGreaterThan(cold.length);
  });

  it("aprovecha la señal de la última vela del ajuste", () => {
    // Se busca una serie cuyo cruce caiga justo antes del corte.
    const full = runBacktest(candles, config);
    const entry = full.find((t) => t.openedAt.getTime() > at(100).getTime())!;
    const cut = (entry.openedAt.getTime() - at(0).getTime()) / HOUR;
    const size = Array.from({ length: 400 }, (_, i) => i + 1).find((n) => Math.floor(n * 0.7) === cut)!;
    const { test: part } = splitBacktest(candles.slice(0, size), config);
    expect(part.trades[0].openedAt).toEqual(entry.openedAt);
  });

  it("no divide si no hay velas", () => {
    expect(() => splitBacktest([], config)).toThrow(RangeError);
  });
});

describe("formulario del laboratorio", () => {
  const valid = {
    symbol: "EURUSD", interval: "4h", history: "2500", strategy: "emaCross", fast: "10", slow: "30",
    atrPeriod: "14", stopAtr: "1.5", takeAtr: "3", volume: "0.29", spread: "0.0002", commission: "0",
  };
  const errorsOf = (params: Record<string, string | string[] | undefined>) => {
    const form = parseLabForm(params);
    return form.status === "invalid" ? form.errors : form.status;
  };

  it("sin parámetros muestra los valores iniciales y no prueba nada", () => {
    expect(parseLabForm({})).toMatchObject({ status: "empty", values: { symbol: "EURUSD", spread: "0.0001" } });
    expect(parseLabForm({ utm_source: "x" }).status).toBe("empty");
  });

  it("los valores iniciales son válidos con las dos estrategias", () => {
    const { values } = parseLabForm({});
    expect(parseLabForm(values).status).toBe("ok");
    expect(parseLabForm({ ...values, strategy: "rsiLevels" }).status).toBe("ok");
    expect(parseLabForm({ ...values, symbol: "XAUUSD", spread: "0.3" }).status).toBe("ok");
  });

  it("convierte el texto en la configuración del motor", () => {
    expect(parseLabForm(valid)).toMatchObject({
      status: "ok",
      request: {
        symbol: "EURUSD",
        interval: "4h",
        history: 2500,
        config: {
          symbol: "EURUSD", volume: 0.29, spread: 0.0002, commissionPerLot: 0,
          strategy: { kind: "emaCross", fast: 10, slow: 30 },
        },
      },
    });
  });

  it("solo exige los campos de la estrategia elegida", () => {
    const rsi = { ...valid, strategy: "rsiLevels", fast: "", period: "14", oversold: "30", overbought: "70" };
    expect(parseLabForm(rsi)).toMatchObject({
      status: "ok",
      request: { config: { strategy: { kind: "rsiLevels", period: 14, oversold: 30, overbought: 70 } } },
    });
  });

  it("señala cada campo con error y conserva lo escrito", () => {
    const form = parseLabForm({ ...valid, fast: "50", stopAtr: "", volume: "0.015", takeAtr: "abc" });
    expect(form).toMatchObject({
      status: "invalid",
      values: { fast: "50", volume: "0.015" },
      errors: {
        fast: expect.stringMatching(/menor que la lenta/),
        stopAtr: "Falta este dato.",
        volume: expect.stringMatching(/0\.01/),
        takeAtr: "Escribe un número.",
      },
    });
  });

  it("detecta un spread escrito en pips", () => {
    expect(errorsOf({ ...valid, spread: "1" })).toEqual({ spread: expect.stringMatching(/pips/) });
    expect(errorsOf({ ...valid, symbol: "XAUUSD", spread: "0.3" })).toBe("ok");
  });

  it("rechaza valores fuera de catálogo, que gastarían créditos de datos", () => {
    expect(errorsOf({ ...valid, symbol: "BTCUSD" })).toHaveProperty("symbol");
    expect(errorsOf({ ...valid, history: "4999" })).toHaveProperty("history");
    expect(errorsOf({ ...valid, interval: "1min" })).toHaveProperty("interval");
    expect(errorsOf({ ...valid, strategy: "constructor" })).toHaveProperty("strategy");
    expect(errorsOf({ symbol: "EURUSD" })).toMatchObject({ interval: expect.any(String), strategy: expect.any(String) });
    expect(errorsOf({ ...valid, commission: "Infinity" })).toHaveProperty("commission");
  });

  it("si un parámetro se repite en la URL usa el primero", () => {
    expect(parseLabForm({ ...valid, fast: ["12", "99"] })).toMatchObject({
      request: { config: { strategy: { fast: 12 } } },
    });
  });
});

describe("fetchCandles: cantidad de velas", () => {
  const fetchMock = vi.fn();
  const requested = () => fetchMock.mock.calls.map(([url]) => (url as URL).searchParams.get("outputsize"));

  beforeEach(() => {
    vi.resetModules(); // caché en memoria vacía en cada prueba
    vi.stubEnv("TWELVE_DATA_API_KEY", "clave-de-prueba");
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset().mockImplementation(async (url: URL) => {
      const n = Number(url.searchParams.get("outputsize"));
      const values = Array.from({ length: n }, (_, i) => ({
        datetime: at(i).toISOString().slice(0, 19).replace("T", " "),
        open: "1.1", high: "1.2", low: "1.0", close: "1.1",
      }));
      return { json: async () => ({ values }) };
    });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("sin cantidad sigue pidiendo 300, como hasta ahora", async () => {
    const { fetchCandles } = await import("../src/lib/market/twelvedata");
    expect(await fetchCandles("EURUSD", "1h")).toHaveLength(300);
    expect(requested()).toEqual(["300"]);
  });

  it("no mezcla cantidades distintas en la caché", async () => {
    const { fetchCandles } = await import("../src/lib/market/twelvedata");
    expect(await fetchCandles("EURUSD", "1h", { count: 1000 })).toHaveLength(1000);
    expect(await fetchCandles("EURUSD", "1h")).toHaveLength(300);
    expect(await fetchCandles("EURUSD", "1h", { count: 1000 })).toHaveLength(1000);
    expect(requested()).toEqual(["1000", "300"]);
  });

  it("rechaza cantidades que el proveedor no admite, sin llamarlo", async () => {
    const { fetchCandles } = await import("../src/lib/market/twelvedata");
    await expect(fetchCandles("EURUSD", "1h", { count: 5001 })).rejects.toThrow(RangeError);
    await expect(fetchCandles("EURUSD", "1h", { count: 0 })).rejects.toThrow(RangeError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
