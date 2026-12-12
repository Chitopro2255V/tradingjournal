import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { decodeReport, parseMt5Html } from "../src/lib/importers/mt5Html";

function loadFixture(): string {
  const path = fileURLToPath(
    new URL("./fixtures/mt5-sample-report.html", import.meta.url)
  );
  const buf = readFileSync(path);
  return decodeReport(
    buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer
  );
}

describe("parseMt5Html", () => {
  const trades = parseMt5Html(loadFixture());

  it("lee las 7 posiciones y no cuenta Orders ni Deals", () => {
    expect(trades).toHaveLength(7);
    expect(trades.map((t) => t.externalTicket)).toEqual([
      "4821001", "4821002", "4821003", "4821004", "4821005", "4821006", "4821007",
    ]);
  });

  it("interpreta lado, símbolo y lotes", () => {
    expect(trades[0]).toMatchObject({ symbol: "EURUSD", side: "SELL", volume: "0.01" });
    expect(trades[2]).toMatchObject({ symbol: "XAUUSD", side: "BUY" });
  });

  it("quita el separador de miles de los precios del oro", () => {
    expect(trades[2].entryPrice).toBe("2654.32");
    expect(trades[2].stopLoss).toBe("2649.00");
    expect(trades[2].takeProfit).toBe("2665.00");
  });

  it("trata S/L y T/P en cero como no definidos", () => {
    expect(trades[3].stopLoss).toBeNull();
    expect(trades[3].takeProfit).toBeNull();
  });

  it("conserva signos de comisión, swap y beneficio como texto", () => {
    expect(trades[3]).toMatchObject({ commission: "-0.14", swap: "-0.45", profit: "12.80" });
    expect(trades[1].profit).toBe("-2.00");
  });

  it("convierte la hora del servidor a UTC según el desfase indicado", () => {
    const sinDesfase = parseMt5Html(loadFixture());
    const gmtMas2 = parseMt5Html(loadFixture(), { serverUtcOffsetMinutes: 120 });
    expect(sinDesfase[0].openedAt.toISOString()).toBe("2026-11-17T09:12:03.000Z");
    expect(gmtMas2[0].openedAt.toISOString()).toBe("2026-11-17T07:12:03.000Z");
    expect(gmtMas2[0].closedAt.toISOString()).toBe("2026-11-17T13:40:10.000Z");
  });

  it("tolera una celda vacía extra entre volumen y precio", () => {
    const html = `<table><tr>
      <td>2026.12.09 10:00:00</td><td>555</td><td>EURUSD</td><td>buy</td>
      <td>0.10</td><td></td><td>1.08000</td><td>1.07500</td><td>1.09000</td>
      <td>2026.12.09 12:00:00</td><td>1.09000</td><td>-0.70</td><td>0.00</td><td>100.00</td>
    </tr></table>`;
    const [t] = parseMt5Html(html);
    expect(t).toMatchObject({ externalTicket: "555", volume: "0.10", entryPrice: "1.08000", profit: "100.00" });
  });

  it("devuelve una lista vacía si no hay posiciones", () => {
    expect(parseMt5Html("<html><body>nada</body></html>")).toEqual([]);
  });
});

describe("decodeReport", () => {
  it("decodifica UTF-16 con BOM", () => {
    const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("Hola ñ", "utf16le")]);
    const ab = utf16.buffer.slice(utf16.byteOffset, utf16.byteOffset + utf16.byteLength) as ArrayBuffer;
    expect(decodeReport(ab)).toBe("Hola ñ");
  });
});
