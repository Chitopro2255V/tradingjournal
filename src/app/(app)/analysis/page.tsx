import { and, asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { chatMessages, chatThreads, marketAnalyses } from "@/db/schema";
import { AnalysisCard } from "@/components/analysis-card";
import { AnalysisWorkspace } from "@/components/analysis-workspace";
import type { ChatMessage, ThreadItem } from "@/components/chat-panel";
import { IconSparkles } from "@/components/icons";
import { SubmitButton } from "@/components/submit-button";
import { parseLimits, remainingToday } from "@/lib/ai/limits";
import { countUserToday } from "@/lib/ai/usage";
import { requireUser } from "@/lib/auth";
import { parseSelection } from "@/lib/market/chart";
import {
  badge,
  h1Class,
  h2Class,
  mutedText,
  noticeError,
  noticeOk,
  noticeWarn,
  primaryButton,
} from "@/lib/ui";
import { requestAnalysis } from "./actions";

// Descargar datos y llamar a Claude puede tardar.
export const maxDuration = 60;

type MessageRow = typeof chatMessages.$inferSelect;

export default async function AnalysisPage({
  searchParams,
}: {
  searchParams: Promise<{
    symbol?: string;
    interval?: string;
    chat?: string;
    error?: string;
    ok?: string;
  }>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const limits = parseLimits(process.env);

  let { symbol, interval } = parseSelection(sp.symbol, sp.interval);

  // ?chat=<id> abre esa conversación (y el gráfico se ajusta al suyo); ?chat=new abre una nueva.
  let active: typeof chatThreads.$inferSelect | undefined;
  const requested = z.string().uuid().safeParse(sp.chat);
  if (requested.success) {
    const [row] = await db
      .select()
      .from(chatThreads)
      .where(and(eq(chatThreads.id, requested.data), eq(chatThreads.userId, user.id)));
    if (row) {
      active = row;
      ({ symbol, interval } = parseSelection(row.symbol, row.interval));
    }
  }

  const noMessages: MessageRow[] = [];
  const [analyses, analysisToday, chatToday, threadRows, messageRows] = await Promise.all([
    db
      .select()
      .from(marketAnalyses)
      .where(and(eq(marketAnalyses.symbol, symbol), eq(marketAnalyses.interval, interval)))
      .orderBy(desc(marketAnalyses.createdAt))
      .limit(5),
    countUserToday(user.id, "analysis"),
    countUserToday(user.id, "chat"),
    db
      .select()
      .from(chatThreads)
      .where(eq(chatThreads.userId, user.id))
      .orderBy(desc(chatThreads.updatedAt))
      .limit(30),
    active
      ? db
          .select()
          .from(chatMessages)
          .where(eq(chatMessages.threadId, active.id))
          .orderBy(asc(chatMessages.createdAt))
      : Promise.resolve(noMessages),
  ]);

  const [latest, ...older] = analyses;

  const threads: ThreadItem[] = threadRows.map((t) => ({
    id: t.id,
    title: t.title,
    symbol: t.symbol,
    interval: t.interval,
    updatedAt: t.updatedAt.toISOString(),
  }));

  const initialMessages: ChatMessage[] = messageRows.map((m) => ({
    id: m.id,
    role: m.role === "assistant" ? "assistant" : "user",
    content: m.content,
  }));

  const analysisRemaining = remainingToday(limits, analysisToday, "analysis");
  const chatRemaining = remainingToday(limits, chatToday, "chat");

  return (
    <main className="mx-auto w-full max-w-[1600px] px-4 py-8 sm:py-10">
      <div className="fade-up flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className={h1Class}>Análisis de mercado</h1>
          <p className={`${mutedText} mt-1 max-w-xl`}>
            Mira el gráfico, pide un análisis con IA y abre el chat para hablar de lo que ves.
          </p>
        </div>
        {limits.enabled && (
          <span className={analysisRemaining > 0 ? badge.brand : badge.warn}>
            {analysisRemaining} de {limits.analysisUserDaily} análisis hoy
          </span>
        )}
      </div>

      <p className={`${noticeWarn} mt-5`}>
        Análisis técnico automático con fines educativos. No es asesoría financiera ni una
        recomendación de comprar o vender, y no puede predecir el precio. Operar forex y oro
        conlleva un riesgo alto de pérdida.
      </p>

      {sp.error && (
        <p role="alert" className={`${noticeError} mt-4`}>
          {sp.error}
        </p>
      )}
      {sp.ok === "new" && (
        <p role="status" className={`${noticeOk} mt-4`}>
          Análisis listo. Aparece abajo del gráfico, y el chat ya puede comentarlo.
        </p>
      )}
      {sp.ok === "reused" && (
        <p role="status" className={`${noticeOk} mt-4`}>
          Ya había un análisis reciente de este par y temporalidad: es el que ves abajo y no gastó
          tu cupo.
        </p>
      )}

      <div className="fade-up mt-5" style={{ "--i": 1 } as React.CSSProperties}>
        <AnalysisWorkspace
          symbol={symbol}
          interval={interval}
          threads={threads}
          activeThreadId={active?.id ?? null}
          initialMessages={initialMessages}
          chatRequested={sp.chat !== undefined}
          remaining={chatRemaining}
          enabled={limits.enabled}
          toolbar={
            <form action={requestAnalysis}>
              <input type="hidden" name="symbol" value={symbol} />
              <input type="hidden" name="interval" value={interval} />
              <SubmitButton
                pendingText="Descargando datos y analizando, puede tardar un poco..."
                className={primaryButton}
              >
                <IconSparkles className="size-4" />
                Analizar con IA
              </SubmitButton>
            </form>
          }
        />
      </div>

      <div className="mx-auto max-w-4xl">
        <h2 className={`${h2Class} mt-10`}>Análisis con IA</h2>
        {latest ? (
          <div className="mt-3 space-y-3">
            <AnalysisCard row={latest} open index={2} />
            {older.length > 0 && (
              <>
                <h3 className="pt-4 font-display text-base font-semibold">
                  Análisis anteriores de este par
                </h3>
                {older.map((row, i) => (
                  <AnalysisCard key={row.id} row={row} index={i + 3} />
                ))}
              </>
            )}
          </div>
        ) : (
          <p className={`${mutedText} mt-3`}>
            Aún no hay análisis de este par y temporalidad. Pulsa &quot;Analizar con IA&quot; para
            generar el primero. Los datos se descargan al momento; si ya hay uno reciente, se reutiliza.
          </p>
        )}
      </div>
    </main>
  );
}
