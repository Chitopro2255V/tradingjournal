// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

const reloadPage = vi.fn();
vi.mock("@/lib/reload", () => ({ reloadPage: () => reloadPage() }));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));

import { ErrorView } from "@/components/error-view";

beforeEach(() => {
  reloadPage.mockReset();
  sessionStorage.clear();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("pantalla de error", () => {
  it("muestra el error real en los detalles técnicos y las tres salidas", () => {
    const error = Object.assign(new TypeError("Cannot read properties of undefined"), { digest: "abc123" });
    render(<ErrorView error={error} reset={vi.fn()} />);

    expect(screen.getByText(/Cannot read properties of undefined/)).toBeTruthy();
    expect(screen.getByText(/código abc123/)).toBeTruthy();
    expect(screen.getByText("Reintentar")).toBeTruthy();
    expect(screen.getByText("Recargar la página")).toBeTruthy();
    expect(screen.getByText("Ir al inicio").closest("a")?.getAttribute("href")).toBe("/");
  });

  it("Reintentar llama a reset", () => {
    const reset = vi.fn();
    render(<ErrorView error={new Error("x")} reset={reset} />);
    fireEvent.click(screen.getByText("Reintentar"));
    expect(reset).toHaveBeenCalled();
  });

  it("un error normal no recarga la página por sí solo", () => {
    render(<ErrorView error={new Error("algo raro")} reset={vi.fn()} />);
    expect(reloadPage).not.toHaveBeenCalled();
  });

  it("un archivo que ya no existe (página de una versión anterior) recarga una vez", () => {
    const error = Object.assign(new Error("Loading chunk 123 failed."), { name: "ChunkLoadError" });
    const { unmount } = render(<ErrorView error={error} reset={vi.fn()} />);
    expect(reloadPage).toHaveBeenCalledTimes(1);
    unmount();

    // si vuelve a pasar enseguida, no entra en un bucle de recargas
    render(<ErrorView error={error} reset={vi.fn()} />);
    expect(reloadPage).toHaveBeenCalledTimes(1);
  });

  it("una acción de servidor inexistente también cuenta como versión anterior", () => {
    render(<ErrorView error={new Error("Failed to find Server Action abc")} reset={vi.fn()} />);
    expect(reloadPage).toHaveBeenCalledTimes(1);
  });
});
