// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { ChatText } from "@/components/chat-text";

afterEach(cleanup);

const html = (text: string) => render(<ChatText text={text} />).container.innerHTML;

describe("ChatText", () => {
  it("convierte **negritas** en <strong>", () => {
    expect(html("Esto es **importante** de verdad")).toContain("<strong>importante</strong>");
    expect(html("Esto es **importante** de verdad")).not.toContain("**");
  });

  it("agrupa las líneas con guion en una lista", () => {
    const out = render(<ChatText text={"- uno\n- dos\n- tres"} />).container;
    expect(out.querySelectorAll("ul > li")).toHaveLength(3);
    expect(out.querySelector("li")?.textContent).toBe("uno");
  });

  it("una línea de texto seguida de una lista (sin línea en blanco) las separa bien", () => {
    const out = render(<ChatText text={"**Lo que muestran los datos ahora:**\n- El precio está sobre la EMA 20"} />).container;
    expect(out.querySelector("p strong")?.textContent).toBe("Lo que muestran los datos ahora:");
    expect(out.querySelectorAll("ul > li")).toHaveLength(1);
  });

  it("reconoce listas numeradas", () => {
    const out = render(<ChatText text={"1. primero\n2) segundo"} />).container;
    expect(out.querySelectorAll("ol > li")).toHaveLength(2);
  });

  it("una línea que empieza con ** no se confunde con un punto de lista", () => {
    const out = render(<ChatText text={"**Resumen**"} />).container;
    expect(out.querySelector("ul")).toBeNull();
    expect(out.querySelector("strong")?.textContent).toBe("Resumen");
  });

  it("los títulos con # salen como texto en negrita, sin almohadillas", () => {
    const out = render(<ChatText text={"## Escenarios"} />).container;
    expect(out.textContent).toBe("Escenarios");
    expect(out.querySelector("strong")).toBeTruthy();
  });

  it("las líneas en blanco separan párrafos", () => {
    expect(render(<ChatText text={"uno\n\ndos"} />).container.querySelectorAll("p")).toHaveLength(2);
  });

  it("un salto de línea simple dentro de un párrafo se conserva", () => {
    expect(html("uno\ndos")).toContain("<br>");
  });

  it("los asteriscos sin cerrar se muestran tal cual", () => {
    const out = render(<ChatText text="esto **sin cerrar" />).container;
    expect(out.textContent).toBe("esto **sin cerrar");
    expect(out.querySelector("strong")).toBeNull();
  });

  it("una potencia como 2 ** 3 no se confunde con una negrita", () => {
    const out = render(<ChatText text="calcula 2 ** 3 y luego 4 ** 5" />).container;
    expect(out.querySelector("strong")).toBeNull();
    expect(out.textContent).toBe("calcula 2 ** 3 y luego 4 ** 5");
  });

  it("varias negritas en la misma línea", () => {
    const out = render(<ChatText text="**uno** y **dos**" />).container;
    expect([...out.querySelectorAll("strong")].map((s) => s.textContent)).toEqual(["uno", "dos"]);
  });

  it("una negrita de una sola letra funciona", () => {
    expect(render(<ChatText text="**a**" />).container.querySelector("strong")?.textContent).toBe("a");
  });

  it("nunca ejecuta ni inserta HTML escrito por el modelo", () => {
    const out = render(<ChatText text={'<img src=x onerror="alert(1)"> y <script>alert(2)</script>'} />).container;
    expect(out.querySelector("img")).toBeNull();
    expect(out.querySelector("script")).toBeNull();
    expect(out.textContent).toContain("<img src=x");
  });

  it("un texto vacío no rompe nada", () => {
    expect(() => render(<ChatText text="" />)).not.toThrow();
  });
});
