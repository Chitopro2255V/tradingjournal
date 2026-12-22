"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { deleteChat, sendChatMessage } from "@/app/(app)/analysis/chat/actions";
import { MAX_MESSAGE_CHARS, MAX_THREAD_MESSAGES } from "@/lib/ai/chat-prompts";
import { formatDay } from "@/lib/format";
import { INTERVALS, SYMBOLS, type IntervalId, type SymbolId } from "@/lib/market/types";
import { badge, inputBase, noticeError, primaryButton } from "@/lib/ui";
import { chatUrl } from "@/lib/url";
import { ChatText } from "./chat-text";
import { ConfirmButton } from "./confirm-button";
import { IconChat, IconList, IconPlus, IconSend, IconTrash, IconX } from "./icons";

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  note?: string; // aviso bajo la respuesta (por ejemplo, que no hubo datos en vivo)
  truncated?: boolean; // la respuesta se cortó por su longitud: se puede pedir que continúe
};

export type ThreadItem = {
  id: string;
  title: string;
  symbol: string;
  interval: string;
  updatedAt: string; // ISO
};

const suggestions = [
  "¿Qué está haciendo el precio ahora?",
  "¿Se cumplió o se anuló el análisis anterior?",
  "¿Qué debería vigilar en las próximas velas?",
  "Explícame el RSI actual",
];

const NO_LIVE = "No se pudieron leer los datos en vivo; esta respuesta usa solo el análisis guardado.";
const CUT = "La respuesta se cortó por su longitud.";
const CONTINUE = "Continúa desde donde te quedaste.";

const bubble = "max-w-[90%] break-words rounded-2xl px-4 py-2.5 text-sm leading-relaxed";

const pairLabel = (symbol: string, interval: string) =>
  `${SYMBOLS[symbol as SymbolId]?.label ?? symbol} · ${INTERVALS[interval as IntervalId]?.label ?? interval}`;

export function ChatPanel({
  symbol,
  interval,
  threadId,
  threads,
  initialMessages,
  remaining,
  enabled,
  onClose,
  className,
}: {
  symbol: SymbolId;
  interval: IntervalId;
  threadId: string | null; // conversación abierta; null = conversación nueva
  threads: ThreadItem[];
  initialMessages: ChatMessage[];
  remaining: number;
  enabled: boolean;
  onClose: () => void;
  className: string;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [thread, setThread] = useState<string | null>(threadId);
  const [list, setList] = useState<ThreadItem[]>(threads);
  const [left, setLeft] = useState(remaining);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState(false); // la lista como panel flotante en pantallas angostas
  const [pending, startTransition] = useTransition();
  const listRef = useRef<HTMLDivElement>(null);
  // Identificadores temporales para los mensajes que aún no se guardaron.
  const tempId = useRef(0);

  // Mantiene visible el último mensaje.
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, pending]);

  const active = list.find((t) => t.id === thread);
  const full = messages.length >= MAX_THREAD_MESSAGES;
  const blocked = !enabled || full || left <= 0;

  function send(raw: string) {
    const content = raw.trim();
    if (!content || pending || blocked) return;

    tempId.current += 1;
    const optimistic: ChatMessage = { id: `tmp-${tempId.current}`, role: "user", content };
    setError(null);
    setText("");
    setMessages((m) => [...m, optimistic]);

    startTransition(async () => {
      const result = await sendChatMessage({ threadId: thread, symbol, interval, text: content });

      if (result.ok) {
        tempId.current += 1;
        const replyId = `a-${tempId.current}`;
        const notes = [result.truncated ? CUT : null, result.live ? null : NO_LIVE].filter(Boolean);
        setMessages((m) => [
          ...m,
          {
            id: replyId,
            role: "assistant",
            content: result.reply,
            note: notes.length ? notes.join(" ") : undefined,
            truncated: result.truncated,
          },
        ]);

        // La conversación recién creada pasa a la lista y a la URL, sin recargar.
        if (thread === null) {
          window.history.replaceState(null, "", chatUrl(symbol, interval, result.threadId));
        }
        setThread(result.threadId);
        setList((l) => [
          {
            id: result.threadId,
            title: result.title,
            symbol,
            interval,
            updatedAt: new Date().toISOString(),
          },
          ...l.filter((t) => t.id !== result.threadId),
        ]);
        setLeft((n) => Math.max(0, n - 1));
      } else {
        // Si falla, se quita el mensaje y se devuelve el texto al cuadro para reintentar.
        setMessages((m) => m.filter((x) => x.id !== optimistic.id));
        setText(content);
        setError(result.error);
      }
    });
  }

  return (
    <div
      className={`@container relative flex overflow-hidden rounded-2xl border border-line bg-surface shadow-sm ${className}`}
    >
      {/* Lista de conversaciones: al lado y dentro del cuadro */}
      <aside
        aria-label="Conversaciones"
        className={`${
          listOpen ? "absolute inset-y-0 left-0 z-10 flex shadow-xl" : "hidden"
        } w-60 shrink-0 flex-col border-r border-line bg-surface @lg:static @lg:flex @lg:w-56 @lg:shadow-none`}
      >
        <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2.5">
          <p className="font-display text-sm font-semibold">Conversaciones</p>
          <Link
            href={chatUrl(symbol, interval, "new")}
            className="inline-flex items-center gap-1 rounded-lg bg-brand/10 px-2 py-1 text-xs font-semibold text-brand transition hover:bg-brand/20"
          >
            <IconPlus className="size-3.5" />
            Nueva
          </Link>
        </div>

        <ul className="flex-1 space-y-1 overflow-y-auto p-2">
          {list.length === 0 && (
            <li className="px-2 py-3 text-xs text-muted">
              Aún no tienes conversaciones. Escribe tu primera pregunta.
            </li>
          )}
          {list.map((t) => (
            <li key={t.id} className="group relative">
              <Link
                href={chatUrl(t.symbol, t.interval, t.id)}
                aria-current={t.id === thread ? "true" : undefined}
                className={`block rounded-xl px-3 py-2 pr-9 transition ${
                  t.id === thread ? "bg-brand/10" : "hover:bg-surface-2"
                }`}
              >
                <span className="block truncate text-sm font-medium">{t.title}</span>
                <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                  <span className={`${badge.muted} !px-1.5 !py-0`}>{pairLabel(t.symbol, t.interval)}</span>
                  {formatDay(new Date(t.updatedAt))}
                </span>
              </Link>
              <form action={deleteChat} className="absolute right-1.5 top-2">
                <input type="hidden" name="threadId" value={t.id} />
                <ConfirmButton
                  message="¿Borrar esta conversación? No se puede deshacer."
                  className="grid size-7 place-items-center rounded-lg text-muted/70 transition hover:bg-loss/10 hover:text-loss"
                >
                  <IconTrash className="size-3.5" />
                  <span className="sr-only">Borrar conversación</span>
                </ConfirmButton>
              </form>
            </li>
          ))}
        </ul>
      </aside>

      {/* Conversación */}
      <section className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setListOpen((o) => !o)}
              aria-expanded={listOpen}
              aria-label="Mostrar conversaciones"
              className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand/10 text-brand @lg:hidden"
            >
              <IconList className="size-4" />
            </button>
            <span className="hidden size-8 shrink-0 place-items-center rounded-lg bg-brand/10 text-brand @lg:grid">
              <IconChat className="size-4" />
            </span>
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-semibold leading-tight">
                {active?.title ?? "Nueva conversación"}
              </p>
              <p className="flex items-center gap-1.5 truncate text-xs text-muted">
                <span aria-hidden className="size-1.5 shrink-0 animate-pulse rounded-full bg-gain" />
                {pairLabel(symbol, interval)}, datos en vivo
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar chat"
            className="grid size-8 shrink-0 place-items-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-fg"
          >
            <IconX className="size-4" />
          </button>
        </div>

        <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
          {messages.length === 0 && (
            <div className="space-y-3">
              <p className="text-sm text-muted">
                Pregunta lo que quieras sobre este gráfico. En cada mensaje la IA lee los datos
                actuales de {pairLabel(symbol, interval)} (precio, velas e indicadores). No ve lo
                que dibujes en el gráfico: si quieres hablar de eso, descríbelo.
              </p>
              <div className="flex flex-wrap gap-2">
                {suggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    disabled={blocked}
                    onClick={() => send(s)}
                    className="rounded-full border border-line bg-surface-2/60 px-3 py-1.5 text-left text-xs transition hover:border-brand/50 hover:bg-brand/10 disabled:opacity-50"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m, index) => (
            <div key={m.id} className="flex flex-col gap-1">
              <div
                className={`${bubble} ${
                  m.role === "user"
                    ? "ml-auto whitespace-pre-wrap rounded-br-md bg-linear-to-br from-brand to-brand-2 text-on-brand shadow-sm"
                    : "mr-auto rounded-bl-md bg-surface-2"
                }`}
              >
                {m.role === "user" ? m.content : <ChatText text={m.content} />}
              </div>
              {m.note && <p className="mr-auto max-w-[90%] text-xs text-warn">{m.note}</p>}
              {m.truncated && index === messages.length - 1 && !pending && !blocked && (
                <button
                  type="button"
                  onClick={() => send(CONTINUE)}
                  className="mr-auto rounded-full border border-brand/40 bg-brand/10 px-3 py-1 text-xs font-semibold text-brand transition hover:bg-brand/20"
                >
                  Continuar
                </button>
              )}
            </div>
          ))}

          {pending && (
            <div
              className="mr-auto flex w-fit items-center gap-1 rounded-2xl rounded-bl-md bg-surface-2 px-4 py-3"
              aria-label="La IA está escribiendo"
            >
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="size-2 animate-bounce rounded-full bg-muted"
                  style={{ animationDelay: `${i * 150}ms` }}
                />
              ))}
            </div>
          )}
        </div>

        {error && (
          <p role="alert" className={`${noticeError} mx-3 mb-2`}>
            {error}
          </p>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(text);
          }}
          className="border-t border-line p-3"
        >
          <div className="flex items-end gap-2">
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send(text);
                }
              }}
              rows={2}
              maxLength={MAX_MESSAGE_CHARS}
              disabled={blocked}
              placeholder={
                !enabled
                  ? "La IA está desactivada temporalmente"
                  : full
                    ? "Conversación completa: abre una nueva"
                    : left <= 0
                      ? "Llegaste al límite de mensajes de hoy"
                      : "Escribe tu pregunta (Enter envía, Shift+Enter salta de línea)"
              }
              className={`${inputBase} resize-none disabled:opacity-60`}
            />
            <button
              type="submit"
              disabled={pending || blocked || !text.trim()}
              aria-label="Enviar mensaje"
              className={`${primaryButton} h-11 shrink-0 px-3 disabled:pointer-events-none disabled:opacity-60`}
            >
              <IconSend className="size-4" />
            </button>
          </div>
          <p className="mt-2 text-xs text-muted">
            {left} mensajes disponibles hoy. La IA puede equivocarse; es educativa y no es asesoría
            financiera. Tus mensajes se envían a la API de Claude.
          </p>
        </form>
      </section>
    </div>
  );
}
