// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import type { BacktestTrade, Segment } from "@/lib/backtest";

vi.mock("next/form", () => ({
  default: ({ children, action }: { children: ReactNode; action: string }) => (
    <form action={action}>{children}</form>
  ),
}));
// Recharts necesita medidas reales del navegador; aquí basta con saber qué curva recibe.
vi.mock("@/components/equity-chart", () => ({
  EquityChart: ({ data }: { data: unknown[] }) => <div data-testid="curva">{data.length} puntos</div>,
}));

const explainBacktest = vi.fn();
vi.mock("@/app/(app)/lab/actions", () => ({
  explainBacktest: (...args: unknown[]) => explainBacktest(...args),
  saveStrategy: vi.fn(),
  deleteStrategy: vi.fn(),
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));

import { LabComparison } from "@/components/lab-comparison";
import { LabExplain } from "@/components/lab-explain";
import { LabForm } from "@/components/lab-form";
import { LabResults } from "@/components/lab-results";
import { SavedStrategies } from "@/components/lab-strategies";
import { compareWithReal } from "@/lib/backtest/real";
import { parseLabForm } from "@/lib/backtest/form";

const { values } = parseLabForm({});
const input = (label: string) => screen.getByLabelText(label) as HTMLInputElement;

beforeEach(() => vi.spyOn(console, "error"));
afterEach(() => {
  expect(console.error).not.toHaveBeenCalled(); // sin avisos de React
  cleanup();
  vi.restoreAllMocks();
});

describe("formulario", () => {
  it("cambia los campos según la estrategia", () => {
    render(<LabForm values={values} />);
    expect(input("EMA rápida").value).toBe("20");
    expect(screen.queryByLabelText("Sobreventa")).toBeNull();

    fireEvent.change(input("Estrategia"), { target: { value: "rsiLevels" } });
    expect(input("Sobreventa").value).toBe("30");
    expect(screen.queryByLabelText("EMA rápida")).toBeNull();
  });

  it("al cambiar de par propone el spread de ese par", () => {
    render(<LabForm values={values} />);
    fireEvent.change(input("Par"), { target: { value: "XAUUSD" } });
    expect(input("Spread").value).toBe("0.3");
  });

  it("lo que envía el formulario inicial es válido", () => {
    const { container } = render(<LabForm values={values} />);
    const sent = Object.fromEntries(new FormData(container.querySelector("form")!)) as Record<string, string>;
    expect(parseLabForm(sent).status).toBe("ok");
  });

  it("muestra cada error junto a su campo y aguanta valores desconocidos", () => {
    render(<LabForm values={{ ...values, symbol: "BTCUSD" }} errors={{ slow: "El máximo es 300." }} />);
    expect(input("Par").value).toBe("EURUSD");
    expect(input("EMA lenta").getAttribute("aria-invalid")).toBe("true");
    expect(document.getElementById("slow-note")?.textContent).toBe("El máximo es 300.");
  });
});

const trade = (i: number, profit: string | null): BacktestTrade => ({
  id: `bt-${i}`, symbol: "EURUSD", side: "BUY", volume: "0.1",
  openedAt: new Date(Date.UTC(2026, 0, 1, i)),
  closedAt: profit === null ? null : new Date(Date.UTC(2026, 0, 1, i)),
  entryPrice: "1.10000", exitPrice: profit === null ? null : "1.10200",
  stopLoss: "1.09900", takeProfit: "1.10200", profit, commission: "-0.70", swap: "0",
  emotion: null, followedPlan: null, exitReason: profit === null ? null : "take",
});
const segment = (trades: BacktestTrade[]): Segment => ({
  from: new Date("2026-01-01T00:00:00Z"), to: new Date("2026-06-01T00:00:00Z"), candles: 100, trades,
});

describe("resultados", () => {
  it("compara los dos tramos lado a lado", () => {
    render(
      <LabResults
        train={segment([trade(1, "20.00"), trade(2, "-10.00")])}
        test={segment([trade(3, "-10.00"), trade(4, null)])}
      />
    );
    const row = (name: RegExp) =>
      within(screen.getByRole("row", { name })).getAllByRole("cell").map((c) => c.textContent);

    // La abierta no cuenta, y la comisión ya está restada.
    expect(row(/Operaciones cerradas/)).toEqual(["2", "1"]);
    expect(row(/Resultado neto/)).toEqual(["+8.60", "-10.70"]);
    expect(row(/Aciertos/)).toEqual(["50.0%", "0.0%"]);
    expect(row(/Caída máxima/)).toEqual(["10.70", "10.70"]);
    expect(screen.getByText("Sigue abierta")).toBeTruthy();
    expect(screen.getByText(/menos de 30 operaciones/)).toBeTruthy();
  });

  it("explica un tramo sin operaciones en lugar de dibujar una curva vacía", () => {
    render(<LabResults train={segment([trade(1, "20.00")])} test={segment([])} />);
    expect(screen.getAllByTestId("curva")).toHaveLength(1);
    expect(screen.getByText(/no cerró ninguna operación/)).toBeTruthy();
  });

  it("limita las filas y lo dice, pero mide todas las operaciones", () => {
    const many = segment(Array.from({ length: 130 }, (_, i) => trade(i, "5.00")));
    const { container } = render(<LabResults train={many} test={many} />);
    expect(container.querySelectorAll("details")[0].querySelectorAll("tbody tr")).toHaveLength(100);
    expect(screen.getAllByText(/100 más recientes de 130/)).toHaveLength(2);
    expect(screen.getAllByText("130")).toHaveLength(2);
    expect(screen.queryByText(/menos de 30 operaciones/)).toBeNull();
  });
});

describe("comparación con operaciones reales", () => {
  const real = (id: number, symbol: string, profit: string | null) => ({ ...trade(id, profit), symbol });

  it("compara solo el mismo par, admite sufijos del broker y no muestra dinero", () => {
    const comparison = compareWithReal(
      [real(1, "EURUSD.m", "20.00"), real(2, "EURUSD", "-5.00"), real(3, "XAUUSD", "9.00"), real(4, "EURUSD", null)],
      "EURUSD"
    );
    expect(comparison).toMatchObject({ otherSymbols: 1, from: trade(1, "1").openedAt, to: trade(2, "1").closedAt });

    render(<LabComparison real={comparison} test={segment([trade(5, "20.00")])} pair="EUR/USD" />);
    const cells = (name: RegExp) =>
      within(screen.getByRole("row", { name })).getAllByRole("cell").map((c) => c.textContent);
    expect(cells(/Operaciones cerradas/)).toEqual(["2", "1"]);
    expect(cells(/Aciertos/)).toEqual(["50.0%", "100.0%"]);
    expect(screen.getByText(/1 operación de este setup en otros pares/)).toBeTruthy();
    expect(screen.queryByText(/Resultado neto/)).toBeNull();
  });

  it("lo dice cuando no hay operaciones de ese par", () => {
    const none = compareWithReal([real(1, "XAUUSD", "9.00")], "EURUSD");
    render(<LabComparison real={none} test={segment([])} pair="EUR/USD" />);
    expect(screen.getByText(/No hay operaciones cerradas de este setup en EUR\/USD/)).toBeTruthy();
  });

  it("el selector solo aparece si hay setups que comparar", () => {
    const { rerender } = render(<LabForm values={values} />);
    expect(screen.queryByLabelText("Comparar con un setup")).toBeNull();
    rerender(<LabForm values={values} compareOptions={[{ value: "a:b", label: "Ruptura: Demo" }]} />);
    expect(input("Comparar con un setup").value).toBe("");
  });
});

describe("estrategias guardadas", () => {
  it("cada una enlaza a su prueba y aguanta datos antiguos o incompletos", () => {
    render(
      <SavedStrategies
        strategies={[
          { id: "1", name: "Oro lento", params: { ...values, symbol: "XAUUSD" } },
          { id: "2", name: "Rara", params: { symbol: "constructor", strategy: "x", interval: "y", otro: "z" } },
        ]}
      />
    );
    const href = screen.getByText("Oro lento").getAttribute("href")!;
    expect(parseLabForm(Object.fromEntries(new URLSearchParams(href.split("?")[1])))).toMatchObject({
      status: "ok",
      request: { symbol: "XAUUSD" },
    });
    expect(screen.getByText("Rara").getAttribute("href")).not.toContain("otro");
  });
});

describe("explicación con IA", () => {
  it("envía la prueba, muestra la respuesta y quita el botón", async () => {
    explainBacktest.mockResolvedValue({
      ok: true,
      model: "claude-sonnet-5-5",
      explanation: {
        summary: "Perdió en los dos tramos.",
        evidence: "consistente",
        observations: [{ title: "Pocos aciertos", detail: "15.4%" }],
        next_checks: ["Mirar otro par"],
        caveats: [],
      },
    });
    render(<LabExplain values={values} remaining={5} />);
    fireEvent.click(screen.getByText("Explicar resultados"));

    expect(await screen.findByText("Perdió en los dos tramos.")).toBeTruthy();
    expect(screen.queryByText("Explicar resultados")).toBeNull();
    expect(screen.queryByText("Límites de esta prueba")).toBeNull();
    const sent = explainBacktest.mock.calls[0][1] as FormData;
    expect(sent.get("slow")).toBe("50");
  });

  it("si falla, muestra el motivo y deja reintentar", async () => {
    explainBacktest.mockResolvedValue({ ok: false, message: "Vuelve mañana." });
    render(<LabExplain values={values} remaining={0} />);
    fireEvent.click(screen.getByText("Explicar resultados"));
    expect((await screen.findByRole("alert")).textContent).toBe("Vuelve mañana.");
    expect(screen.getByText("Explicar resultados")).toBeTruthy();
  });
});
