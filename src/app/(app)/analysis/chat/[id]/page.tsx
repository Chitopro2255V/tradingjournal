import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { chatMessages, chatThreads, marketAnalyses } from "@/db/schema";
import { AnalysisCard } from "@/components/analysis-card";
import { ChatPanel, type ChatMessage } from "@/components/chat-panel";
import { ConfirmButton } from "@/components/confirm-button";
import { IconTrash } from "@/components/icons";
import { MarketChart } from "@/components/market-chart";
import { parseLimits, remainingToday } from "@/lib/ai/limits";
import { readUsage } from "@/lib/ai/usage";
import { requireUser } from "@/lib/auth";
import { parseSelection } from "@/lib/market/chart";
import { dangerButton, h1Class, mutedText } from "@/lib/ui";
import { deleteChat } from "../actions";

// Responder con IA puede tardar.
export const maxDuration = 60;

export default async function ChatPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;

  if (!z.string().uuid().safeParse(id).success) notFound();

  // Solo se muestra si la conversación es del usuario.
  const [row] = await db
    .select({ thread: chatThreads, analysis: marketAnalyses })
    .from(chatThreads)
    .innerJoin(marketAnalyses, eq(chatThreads.analysisId, marketAnalyses.id))
    .where(and(eq(chatThreads.id, id), eq(chatThreads.userId, user.id)));
  if (!row) notFound();

  const [messages, usage] = await Promise.all([
    db
      .select()
      .from(chatMessages)
      .where(eq(chatMessages.threadId, row.thread.id))
      .orderBy(asc(chatMessages.createdAt)),
    readUsage(user.id, "chat"),
  ]);

  const limits = parseLimits(process.env);
  const selection = parseSelection(row.analysis.symbol, row.analysis.interval);

  const initial: ChatMessage[] = messages.map((m) => ({
    id: m.id,
    role: m.role === "assistant" ? "assistant" : "user",
    content: m.content,
  }));

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:py-10">
      <Link
        href={`/analysis?symbol=${selection.symbol}&interval=${selection.interval}`}
        className="text-sm text-muted underline-offset-4 hover:text-fg hover:underline"
      >
        Volver a análisis
      </Link>

      <div className="fade-up mt-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className={h1Class}>Conversación</h1>
          <p className={`${mutedText} mt-1`}>{row.thread.title}</p>
        </div>
        <form action={deleteChat}>
          <input type="hidden" name="threadId" value={row.thread.id} />
          <ConfirmButton
            message="¿Borrar esta conversación? No se puede deshacer."
            className={dangerButton}
          >
            <IconTrash className="size-4" />
            Borrar conversación
          </ConfirmButton>
        </form>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <MarketChart
            symbol={selection.symbol}
            interval={selection.interval}
            className="h-[360px] sm:h-[520px]"
          />
        </div>
        <div className="lg:col-span-2">
          <ChatPanel
            threadId={row.thread.id}
            initialMessages={initial}
            remaining={remainingToday(limits, usage.userDay, "chat")}
            enabled={limits.enabled}
            className="h-[520px]"
          />
        </div>
      </div>

      <h2 className="mt-8 font-display text-lg font-semibold tracking-tight">Análisis de referencia</h2>
      <div className="mt-3">
        <AnalysisCard row={row.analysis} />
      </div>
    </main>
  );
}
