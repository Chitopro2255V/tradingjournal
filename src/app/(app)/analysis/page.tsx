import Link from "next/link";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { chatThreads, marketAnalyses } from "@/db/schema";
import { AnalysisCard } from "@/components/analysis-card";
import { IconChat, IconSparkles } from "@/components/icons";
import { MarketChart } from "@/components/market-chart";
import { MarketSelect } from "@/components/market-select";
import { SubmitButton } from "@/components/submit-button";
import { parseLimits, remainingToday } from "@/lib/ai/limits";
import { readUsage } from "@/lib/ai/usage";
import { requireUser } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { parseSelection } from "@/lib/market/chart";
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
import { startChat } from "./chat/actions";

// Descargar datos y llamar a Claude puede tardar.
export const maxDuration = 60;

export default async function AnalysisPage({
  searchParams,
}: {
  searchParams: Promise<{ symbol?: string; interval?: string; error?: string; ok?: string }>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const { symbol, interval } = parseSelection(sp.symbol, sp.interval);

  const limits = parseLimits(process.env);

  const [analyses, usage, chats] = await Promise.all([
    db
      .select()
      .from(marketAnalyses)
      .where(and(eq(marketAnalyses.symbol, symbol), eq(marketAnalyses.interval, interval)))
      .orderBy(desc(marketAnalyses.createdAt))
      .limit(5),
    readUsage(user.id, "analysis"),
    db
      .select()
      .from(chatThreads)
      .where(eq(chatThreads.userId, user.id))
      .orderBy(desc(chatThreads.updatedAt))
      .limit(8),
  ]);

  const [latest, ...older] = analyses;
  const remaining = remainingToday(limits, usage.userDay, "analysis");

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:py-10">
      <div className="fade-up flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className={h1Class}>Análisis de mercado</h1>
          <p className={`${mutedText} mt-1 max-w-xl`}>
            Mira el gráfico, pide un análisis con IA y conversa sobre él. El análisis usa
            indicadores calculados por código.
          </p>
        </div>
        {limits.enabled && (
          <span className={remaining > 0 ? badge.brand : badge.warn}>
            {remaining} de {limits.analysisUserDaily} análisis hoy
          </span>
        )}
      </div>

      <p className={`${noticeWarn} mt-6`}>
        Análisis técnico automático con fines educativos. No es asesoría financiera ni una
        recomendación de comprar o vender, y no puede predecir el precio. Operar forex y oro
        conlleva un riesgo alto de pérdida.
      </p>

      <div className="fade-up mt-6 flex flex-wrap items-end justify-between gap-4" style={{ "--i": 1 } as React.CSSProperties}>
        <MarketSelect symbol={symbol} interval={interval} />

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
      </div>

      {sp.error && (
        <p role="alert" className={`${noticeError} mt-4`}>
          {sp.error}
        </p>
      )}
      {sp.ok === "new" && (
        <p role="status" className={`${noticeOk} mt-4`}>
          Análisis listo. Aparece abajo del gráfico.
        </p>
      )}
      {sp.ok === "reused" && (
        <p role="status" className={`${noticeOk} mt-4`}>
          Ya había un análisis reciente de este par y temporalidad: es el que ves abajo y no gastó
          tu cupo.
        </p>
      )}

      <div className="fade-up mt-4" style={{ "--i": 2 } as React.CSSProperties}>
        <MarketChart symbol={symbol} interval={interval} className="h-[380px] sm:h-[520px]" />
      </div>

      <h2 className={`${h2Class} mt-10`}>Análisis con IA</h2>
      {latest ? (
        <div className="mt-3 space-y-3">
          <AnalysisCard row={latest} open index={3} startChat={startChat} />
          {older.length > 0 && (
            <>
              <h3 className="pt-4 font-display text-base font-semibold">
                Análisis anteriores de este par
              </h3>
              {older.map((row, i) => (
                <AnalysisCard key={row.id} row={row} index={i + 4} startChat={startChat} />
              ))}
            </>
          )}
        </div>
      ) : (
        <p className={`${mutedText} mt-3`}>
          Aún no hay análisis de este par y temporalidad. Pulsa &quot;Analizar con IA&quot; para generar
          el primero. Los datos se descargan al momento; si ya hay uno reciente, se reutiliza.
        </p>
      )}

      <h2 className={`${h2Class} mt-12`}>Mis conversaciones</h2>
      {chats.length === 0 ? (
        <p className={`${mutedText} mt-3`}>
          Aún no tienes conversaciones. Abre una desde cualquier análisis con &quot;Conversar sobre este
          análisis&quot;.
        </p>
      ) : (
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {chats.map((t, i) => (
            <li key={t.id} className="fade-up" style={{ "--i": i + 1 } as React.CSSProperties}>
              <Link
                href={`/analysis/chat/${t.id}`}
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
    </main>
  );
}
