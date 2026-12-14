"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { sendChatMessage } from "@/app/(app)/analysis/chat/actions";
import { MAX_MESSAGE_CHARS, MAX_THREAD_MESSAGES } from "@/lib/ai/chat-prompts";
import { inputBase, noticeError, primaryButton } from "@/lib/ui";
import { IconSend } from "./icons";

export type ChatMessage = { id: string; role: "user" | "assistant"; content: string };

const suggestions = [
  "¿Qué significa el sesgo de este análisis?",
  "Explícame el escenario contrario",
  "¿Qué debería vigilar en las próximas velas?",
  "¿Qué riesgos tiene este análisis?",
];

const bubble = "max-w-[88%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-sm leading-relaxed";

export function ChatPanel({
  threadId,
  initialMessages,
  remaining,
  enabled,
  className = "h-[520px]",
}: {
  threadId: string;
  initialMessages: ChatMessage[];
  remaining: number;
  enabled: boolean;
  className?: string;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [left, setLeft] = useState(remaining);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const listRef = useRef<HTMLDivElement>(null);
  // Identificadores temporales para los mensajes que aún no se guardaron.
  const tempId = useRef(0);

  // Mantiene visible el último mensaje.
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, pending]);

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
      const result = await sendChatMessage(threadId, content);
      if (result.ok) {
        tempId.current += 1;
        const replyId = `a-${tempId.current}`;
        setMessages((m) => [...m, { id: replyId, role: "assistant", content: result.reply }]);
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
    <div className={`flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-sm ${className}`}>
      <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
        {messages.length === 0 && (
          <div className="space-y-3">
            <p className="text-sm text-muted">
              Pregunta lo que quieras sobre este análisis y el gráfico. La conversación se guarda
              para que puedas retomarla.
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

        {messages.map((m) => (
          <div key={m.id} className="flex">
            <div
              className={`${bubble} ${
                m.role === "user"
                  ? "ml-auto rounded-br-md bg-linear-to-br from-brand to-brand-2 text-on-brand shadow-sm"
                  : "mr-auto rounded-bl-md bg-surface-2"
              }`}
            >
              {m.content}
            </div>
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
    </div>
  );
}
