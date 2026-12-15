import Link from "next/link";
import { and, asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { chatMessages, chatThreads, marketAnalyses } from "@/db/schema";
import { AnalysisCard, type AnalysisRow } from "@/components/analysis-card";
import { AnalysisWorkspace } from "@/components/analysis-workspace";
import type { ChatMessage } from "@/components/chat-panel";
import { IconChat, IconSparkles } from "@/components/icons";
import { SubmitButton } from "@/components/submit-button";
import { parseLimits, remainingToday } from "@/lib/ai/limits";
import { readUsage } from "@/lib/ai/usage";
import { requireUser } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { parseSelection } from "@/lib/market/chart";
import { INTERVALS, SYMBOLS } from "@/lib/market/types";
import { appendQuery } from "@/lib/url";
import {
  badge,
  card,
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

export default async function AnalysisPage({
  searchParams,
}: {
  searchParams: Promise<{
    symbol?: string;
    interval?: string;
    analysis?: string;
    chat?: string;
    error?: string;
    ok?: string;
  }>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const limits = parseLimits(process.env);

  // Si llega ?analysis=..., se muestra ese análisis y el gráfico se ajusta a su par.
  let { symbol, interval } = parseSelection(sp.symbol, sp.interval);
  let selected: AnalysisRow | undefined;
  const requested = z.string().uuid().safeParse(sp.analysis);
  if (requested.success) {
    const [row] = await db.select().from(marketAnalyses).where(eq(marketAnalyses.id, requested.data));
    if (row) {
      selected = row;
      ({ symbol, interval } = parseSelection(row.symbol, row.interval));
    }
  }

  const [history, analysisUsage, chatUsage, chats] = await Promise.all([
    db
      .select()
      .from(marketAnalyses)
      .where(and(eq(marketAnalyses.symbol, symbol), eq(marketAnalyses.interval, interval)))
      .orderBy(desc(marketAnalyses.createdAt))
      .limit(5),
    readUsage(user.id, "analysis"),
    readUsage(user.id, "chat"),
    db
      .select({ thread: chatThreads, analysis: marketAnalyses })
      .from(chatThreads)
      .innerJoin(marketAnalyses, eq(chatThreads.analysisId, marketAnalyses.id))
      .where(eq(chatThreads.userId, user.id))
      .orderBy(desc(chatThreads.updatedAt))
      .limit(8),
  ]);

  selected = selected ?? history[0];
  const older = history.filter((row) => row.id !== selected?.id);

  // La conversación del usuario sobre el análisis que se está viendo, si ya existe.
  const [thread] = selected
    ? await db
        .select()
        .from(chatThreads)
        .where(and(eq(chatThreads.userId, user.id), eq(chatThreads.analysisId, selected.id)))
        .limit(1)
    : [];
  const messages = thread
    ? await db
        .select()
        .from(chatMessages)
        .where(eq(chatMessages.threadId, thread.id))
        .orderBy(asc(chatMessages.createdAt))
    : [];

  const initialMessages: ChatMessage[] = messages.map((m) => ({
    id: m.id,
    role: m.role === "assistant" ? "assistant" : "user",
    content: m.content,
  }));

  const analysisRemaining = remainingToday(limits, analysisUsage.userDay, "analysis");
  const chatRemaining = remainingToday(limits, chatUsage.userDay, "chat");
  const label = `${SYMBOLS[symbol].label} · ${INTERVALS[interval].label}`;
  const hrefFor = (row: AnalysisRow) =>
    appendQuery("/analysis", {
      symbol: row.symbol,
      interval: row.interval,
      analysis: row.id,
      chat: "1",
    });

  return (
    <main className="mx-auto w-full max-w-[1600px] px-4 py-8 sm:py-10">
      <div className="fade-up flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className={h1Class}>Análisis de mercado</h1>
          <p className={`${mutedText} mt-1 max-w-xl`}>
            Mira el gráfico, pide un análisis con IA y abre el chat para opinar sobre él.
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
          Análisis listo. Aparece abajo del gráfico, y ya puedes abrir el chat para hablar de él.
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
          analysis={selected ? { id: selected.id, label } : null}
          threadId={thread?.id ?? null}
          initialMessages={initialMessages}
          chatRequested={sp.chat === "1"}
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
        {selected ? (
          <div className="mt-3 space-y-3">
            <AnalysisCard row={selected} open index={2} />
            {older.length > 0 && (
              <>
                <h3 className="pt-4 font-display text-base font-semibold">
                  Análisis anteriores de este par
                </h3>
                {older.map((row, i) => (
                  <AnalysisCard key={row.id} row={row} index={i + 3} chatHref={hrefFor(row)} />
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

        <h2 className={`${h2Class} mt-12`}>Mis conversaciones</h2>
        {chats.length === 0 ? (
          <p className={`${mutedText} mt-3`}>
            Aún no tienes conversaciones. Abre el chat junto al gráfico y haz tu primera pregunta
            sobre un análisis.
          </p>
        ) : (
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {chats.map(({ thread: t, analysis: a }, i) => (
              <li key={t.id} className="fade-up" style={{ "--i": i + 1 } as React.CSSProperties}>
                <Link
                  href={hrefFor(a)}
                  className={`${card} flex items-center gap-3 p-4 transition hover:-translate-y-0.5 hover:border-brand/50 hover:shadow-md`}
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand">
                    <IconChat className="size-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{t.title}</span>
                    <span className="block text-sm text-muted">
                      Última actividad: {formatDateTime(t.updatedAt)}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
