"use client";

import { useRef, useState } from "react";
import type { ReactNode } from "react";
import type { IntervalId, SymbolId } from "@/lib/market/types";
import { secondaryButton } from "@/lib/ui";
import { ChatPanel, type ChatMessage, type ThreadItem } from "./chat-panel";
import { IconChat, IconExpand, IconFullscreen } from "./icons";
import { MarketChart } from "./market-chart";
import { MarketSelect } from "./market-select";

// Tamaños del gráfico y del chat (van parejos).
const normalSize = "h-[520px] lg:h-[640px]";
const wideSize = "h-[85vh] min-h-[560px]";

const active = "!border-brand/60 !bg-brand/10 !text-brand";

export function AnalysisWorkspace({
  symbol,
  interval,
  threads,
  activeThreadId,
  initialMessages,
  chatRequested,
  remaining,
  enabled,
  toolbar,
}: {
  symbol: SymbolId;
  interval: IntervalId;
  threads: ThreadItem[];
  activeThreadId: string | null;
  initialMessages: ChatMessage[];
  chatRequested: boolean; // la URL trae ?chat=... (una conversación o "new")
  remaining: number;
  enabled: boolean;
  toolbar: ReactNode;
}) {
  const [chatOpen, setChatOpen] = useState(chatRequested);
  const [wide, setWide] = useState(false);
  const shellRef = useRef<HTMLDivElement>(null);

  // Si se llega con ?chat=... (por ejemplo desde la lista de conversaciones) el chat se abre.
  const [seenRequest, setSeenRequest] = useState(chatRequested);
  if (chatRequested !== seenRequest) {
    setSeenRequest(chatRequested);
    if (chatRequested) setChatOpen(true);
  }

  const size = wide ? wideSize : normalSize;

  function goFullscreen() {
    const request = shellRef.current?.requestFullscreen?.();
    request?.catch(() => undefined); // algunos navegadores no lo permiten
  }

  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-end gap-4">
          <MarketSelect symbol={symbol} interval={interval} />
          {toolbar}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={chatOpen}
            onClick={() => setChatOpen((open) => !open)}
            className={`${secondaryButton} ${chatOpen ? active : ""}`}
          >
            <IconChat className="size-4" />
            {chatOpen ? "Cerrar chat" : "Abrir chat"}
          </button>
          <button
            type="button"
            aria-pressed={wide}
            onClick={() => setWide((w) => !w)}
            className={`${secondaryButton} ${wide ? active : ""}`}
          >
            <IconExpand className="size-4" />
            {wide ? "Vista normal" : "Ampliar"}
          </button>
          <button type="button" onClick={goFullscreen} className={secondaryButton}>
            <IconFullscreen className="size-4" />
            <span className="hidden sm:inline">Pantalla completa</span>
          </button>
        </div>
      </div>

      <div className={`mt-4 grid gap-4 ${chatOpen ? "lg:grid-cols-[minmax(0,1fr)_600px]" : ""}`}>
        <div ref={shellRef} className="chart-shell min-w-0">
          <MarketChart symbol={symbol} interval={interval} className={size} />
        </div>

        {chatOpen && (
          <ChatPanel
            key={activeThreadId ?? "nueva"}
            symbol={symbol}
            interval={interval}
            threadId={activeThreadId}
            threads={threads}
            initialMessages={initialMessages}
            remaining={remaining}
            enabled={enabled}
            onClose={() => setChatOpen(false)}
            className={size}
          />
        )}
      </div>
    </section>
  );
}
