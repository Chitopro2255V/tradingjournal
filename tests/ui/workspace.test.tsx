// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";

const sendChatMessage = vi.fn();
vi.mock("@/app/(app)/analysis/chat/actions", () => ({
  sendChatMessage: (...args: unknown[]) => sendChatMessage(...args),
  deleteChat: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/analysis",
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
  useLinkStatus: () => ({ pending: false }),
}));

import { AnalysisWorkspace } from "@/components/analysis-workspace";

const threads = [
  { id: "t1", title: "¿Qué hace el precio?", symbol: "EURUSD", interval: "1h", updatedAt: "2026-12-15T10:00:00Z" },
  { id: "t2", title: "Sobre el oro", symbol: "XAUUSD", interval: "4h", updatedAt: "2026-12-14T10:00:00Z" },
];

const base = {
  symbol: "EURUSD" as const,
  interval: "1h" as const,
  threads,
  activeThreadId: null as string | null,
  initialMessages: [],
  chatRequested: false,
  remaining: 10,
  enabled: true,
  toolbar: <form><button type="submit">Analizar con IA</button></form>,
};

beforeEach(() => {
  sendChatMessage.mockReset();
  window.history.replaceState(null, "", "/analysis");
});
afterEach(cleanup);

describe("espacio de trabajo", () => {
  it("se dibuja con el chat cerrado", () => {
    render(<AnalysisWorkspace {...base} />);
    expect(screen.getByText("Abrir chat")).toBeTruthy();
    expect(screen.queryByLabelText("Conversaciones")).toBeNull();
  });

  it("abre, amplía y cierra el chat sin errores", () => {
    render(<AnalysisWorkspace {...base} />);
    fireEvent.click(screen.getByText("Abrir chat"));
    expect(screen.getByLabelText("Conversaciones")).toBeTruthy();
    fireEvent.click(screen.getByText("Ampliar"));
    fireEvent.click(screen.getByLabelText("Cerrar chat"));
    expect(screen.queryByLabelText("Conversaciones")).toBeNull();
  });

  it("pantalla completa no rompe cuando el navegador no la soporta", () => {
    render(<AnalysisWorkspace {...base} />);
    fireEvent.click(screen.getByText("Pantalla completa"));
  });

  it("al llegar con ?chat=... (mismo componente, props nuevas) el chat se abre", () => {
    const { rerender } = render(<AnalysisWorkspace {...base} />);
    rerender(<AnalysisWorkspace {...base} chatRequested activeThreadId="t1" initialMessages={[{ id: "m1", role: "user", content: "hola" }]} />);
    expect(screen.getByText("hola")).toBeTruthy();
  });

  it("cambiar de par y temporalidad no rompe nada", () => {
    const { rerender } = render(<AnalysisWorkspace {...base} chatRequested />);
    rerender(<AnalysisWorkspace {...base} chatRequested symbol="XAUUSD" interval="4h" />);
    expect(screen.getAllByText(/XAU\/USD/).length).toBeGreaterThan(0);
  });
});

describe("lista de conversaciones dentro del cuadro", () => {
  it("muestra las conversaciones del usuario con su par y un botón para una nueva", () => {
    render(<AnalysisWorkspace {...base} chatRequested />);
    const sidebar = screen.getByLabelText("Conversaciones");
    expect(sidebar.textContent).toContain("¿Qué hace el precio?");
    expect(sidebar.textContent).toContain("Sobre el oro");
    expect(sidebar.textContent).toContain("XAU/USD (oro) · 4 horas");
    expect(screen.getByText("Nueva").closest("a")?.getAttribute("href")).toBe(
      "/analysis?symbol=EURUSD&interval=1h&chat=new"
    );
  });

  it("cada conversación enlaza a su propio gráfico", () => {
    render(<AnalysisWorkspace {...base} chatRequested />);
    const gold = screen.getByText("Sobre el oro").closest("a");
    expect(gold?.getAttribute("href")).toBe("/analysis?symbol=XAUUSD&interval=4h&chat=t2");
  });

  it("marca la conversación abierta", () => {
    render(<AnalysisWorkspace {...base} chatRequested activeThreadId="t1" />);
    const open = screen.getByLabelText("Conversaciones").querySelector('a[aria-current="true"]');
    expect(open?.textContent).toContain("¿Qué hace el precio?");
  });

  it("sin conversaciones lo explica", () => {
    render(<AnalysisWorkspace {...base} chatRequested threads={[]} />);
    expect(screen.getByText(/Aún no tienes conversaciones/)).toBeTruthy();
  });

  it("cada conversación tiene su botón de borrar", () => {
    render(<AnalysisWorkspace {...base} chatRequested />);
    expect(screen.getAllByText("Borrar conversación")).toHaveLength(2);
  });
});

describe("enviar mensajes", () => {
  const type = (text: string) =>
    fireEvent.change(screen.getByPlaceholderText(/Escribe tu pregunta/), { target: { value: text } });

  it("envía el par y la temporalidad del gráfico, y muestra la respuesta", async () => {
    sendChatMessage.mockResolvedValue({ ok: true, reply: "El precio está lateral.", threadId: "t3", title: "¿Cómo va?", live: true, truncated: false });
    render(<AnalysisWorkspace {...base} chatRequested />);

    type("¿Cómo va?");
    fireEvent.click(screen.getByLabelText("Enviar mensaje"));

    // el mensaje del usuario aparece al instante, antes de la respuesta
    expect(screen.getByText("¿Cómo va?", { selector: "div" })).toBeTruthy();
    expect(sendChatMessage).toHaveBeenCalledWith({ threadId: null, symbol: "EURUSD", interval: "1h", text: "¿Cómo va?" });

    await waitFor(() => expect(screen.getByText("El precio está lateral.")).toBeTruthy());
  });

  it("la conversación nueva aparece arriba de la lista y en la URL, sin recargar", async () => {
    sendChatMessage.mockResolvedValue({ ok: true, reply: "ok", threadId: "t3", title: "¿Cómo va?", live: true, truncated: false });
    render(<AnalysisWorkspace {...base} chatRequested />);

    type("¿Cómo va?");
    fireEvent.click(screen.getByLabelText("Enviar mensaje"));

    await waitFor(() => {
      const items = screen.getByLabelText("Conversaciones").querySelectorAll("li");
      expect(items[0].textContent).toContain("¿Cómo va?");
    });
    expect(window.location.search).toContain("chat=t3");
  });

  it("al continuar una conversación existente la manda con su id", async () => {
    sendChatMessage.mockResolvedValue({ ok: true, reply: "ok", threadId: "t1", title: "¿Qué hace el precio?", live: true, truncated: false });
    render(<AnalysisWorkspace {...base} chatRequested activeThreadId="t1" />);

    type("sigue");
    fireEvent.click(screen.getByLabelText("Enviar mensaje"));
    await waitFor(() => expect(sendChatMessage).toHaveBeenCalled());
    expect(sendChatMessage.mock.calls[0][0]).toMatchObject({ threadId: "t1" });
  });

  it("descuenta un mensaje del contador al responder", async () => {
    sendChatMessage.mockResolvedValue({ ok: true, reply: "ok", threadId: "t3", title: "x", live: true, truncated: false });
    render(<AnalysisWorkspace {...base} chatRequested remaining={10} />);
    expect(screen.getByText(/10 mensajes disponibles hoy/)).toBeTruthy();

    type("hola");
    fireEvent.click(screen.getByLabelText("Enviar mensaje"));
    await waitFor(() => expect(screen.getByText(/9 mensajes disponibles hoy/)).toBeTruthy());
  });

  it("si falla, quita el mensaje, devuelve el texto al cuadro y muestra el error", async () => {
    sendChatMessage.mockResolvedValue({ ok: false, error: "Espera 3 segundos antes de enviar otra." });
    render(<AnalysisWorkspace {...base} chatRequested />);

    type("hola");
    fireEvent.click(screen.getByLabelText("Enviar mensaje"));

    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Espera 3 segundos"));
    expect((screen.getByPlaceholderText(/Escribe tu pregunta/) as HTMLTextAreaElement).value).toBe("hola");
    expect(screen.queryByText("hola", { selector: "div" })).toBeNull();
  });

  it("avisa cuando la respuesta se dio sin datos en vivo", async () => {
    sendChatMessage.mockResolvedValue({ ok: true, reply: "respuesta", threadId: "t3", title: "x", live: false, truncated: false });
    render(<AnalysisWorkspace {...base} chatRequested />);

    type("hola");
    fireEvent.click(screen.getByLabelText("Enviar mensaje"));
    await waitFor(() => expect(screen.getByText(/No se pudieron leer los datos en vivo/)).toBeTruthy());
  });

  it("sin mensajes disponibles hoy el cuadro queda bloqueado", () => {
    render(<AnalysisWorkspace {...base} chatRequested remaining={0} />);
    const box = screen.getByPlaceholderText(/límite de mensajes de hoy/) as HTMLTextAreaElement;
    expect(box.disabled).toBe(true);
  });

  it("con la IA desactivada también queda bloqueado", () => {
    render(<AnalysisWorkspace {...base} chatRequested enabled={false} />);
    expect((screen.getByPlaceholderText(/desactivada/) as HTMLTextAreaElement).disabled).toBe(true);
  });

  it("las sugerencias envían la pregunta", async () => {
    sendChatMessage.mockResolvedValue({ ok: true, reply: "ok", threadId: "t3", title: "x", live: true, truncated: false });
    render(<AnalysisWorkspace {...base} chatRequested />);
    fireEvent.click(screen.getByText("¿Qué está haciendo el precio ahora?"));
    await waitFor(() => expect(sendChatMessage).toHaveBeenCalled());
    expect(sendChatMessage.mock.calls[0][0].text).toBe("¿Qué está haciendo el precio ahora?");
  });

  it("explica que la IA lee los datos en vivo y que no ve lo que se dibuja", () => {
    render(<AnalysisWorkspace {...base} chatRequested />);
    expect(screen.getByText(/lee los datos\s+actuales/)).toBeTruthy();
    expect(screen.getByText(/No ve lo\s+que dibujes/)).toBeTruthy();
  });
});

describe("respuestas largas y con formato", () => {
  const type = (text: string) =>
    fireEvent.change(screen.getByPlaceholderText(/Escribe tu pregunta/), { target: { value: text } });

  it("muestra las negritas y las listas de la IA con formato, sin asteriscos sueltos", async () => {
    sendChatMessage.mockResolvedValue({
      ok: true,
      reply: "**Lo que muestran los datos ahora:**\n- El precio está sobre la EMA 20\n- El RSI está en 45",
      threadId: "t3", title: "x", live: true, truncated: false,
    });
    render(<AnalysisWorkspace {...base} chatRequested />);
    type("hola");
    fireEvent.click(screen.getByLabelText("Enviar mensaje"));

    await waitFor(() => expect(screen.getByText("Lo que muestran los datos ahora:")).toBeTruthy());
    expect(screen.getByText("Lo que muestran los datos ahora:").tagName).toBe("STRONG");
    expect(screen.getAllByRole("listitem").some((li) => li.textContent === "El precio está sobre la EMA 20")).toBe(true);
    expect(document.body.textContent).not.toContain("**");
  });

  it("si la respuesta se cortó, avisa y ofrece Continuar, que pide seguir", async () => {
    sendChatMessage.mockResolvedValueOnce({
      ok: true, reply: "El precio está sobre la EMA 20 (1", threadId: "t3", title: "x", live: true, truncated: true,
    });
    render(<AnalysisWorkspace {...base} chatRequested />);
    type("hola");
    fireEvent.click(screen.getByLabelText("Enviar mensaje"));

    await waitFor(() => expect(screen.getByText("Continuar")).toBeTruthy());
    expect(screen.getByText(/se cortó por su longitud/)).toBeTruthy();

    sendChatMessage.mockResolvedValueOnce({
      ok: true, reply: "...y el RSI sigue neutral.", threadId: "t3", title: "x", live: true, truncated: false,
    });
    fireEvent.click(screen.getByText("Continuar"));

    await waitFor(() => expect(screen.getByText("...y el RSI sigue neutral.")).toBeTruthy());
    expect(sendChatMessage.mock.calls[1][0]).toMatchObject({ threadId: "t3", text: "Continúa desde donde te quedaste." });
    // una vez continuada, el botón desaparece
    expect(screen.queryByText("Continuar")).toBeNull();
  });

  it("una respuesta completa no ofrece Continuar", async () => {
    sendChatMessage.mockResolvedValue({ ok: true, reply: "Listo.", threadId: "t3", title: "x", live: true, truncated: false });
    render(<AnalysisWorkspace {...base} chatRequested />);
    type("hola");
    fireEvent.click(screen.getByLabelText("Enviar mensaje"));
    await waitFor(() => expect(screen.getByText("Listo.")).toBeTruthy());
    expect(screen.queryByText("Continuar")).toBeNull();
  });
});
