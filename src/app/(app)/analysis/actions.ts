"use server";

import { and, desc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { marketAnalyses } from "@/db/schema";
import { buildAnalysisPrompt, isReusable, sanitizeAnalysis } from "@/lib/ai/analysis-payload";
import { ANALYSIS_SYSTEM_PROMPT } from "@/lib/ai/analysis-prompts";
import { AnalysisSchema } from "@/lib/ai/analysis-schema";
import { AiError, callStructured } from "@/lib/ai/claude";
import { checkLimits, parseLimits } from "@/lib/ai/limits";
import { readUsage, releaseUsage, reserveUsage } from "@/lib/ai/usage";
import { requireUserStrict } from "@/lib/auth";
import { redirectWithError } from "@/lib/form";
import { summarizeTechnicals } from "@/lib/market/technicals";
import { fetchCandles, isStale, MarketDataError } from "@/lib/market/twelvedata";
import { appendQuery } from "@/lib/url";

// Solo se aceptan estos valores: nada de símbolos arbitrarios que gasten créditos de datos.
const requestSchema = z.object({
  symbol: z.enum(["EURUSD", "XAUUSD"]),
  interval: z.enum(["1h", "4h", "1day"]),
});

export async function requestAnalysis(formData: FormData) {
  const user = await requireUserStrict();

  const parsed = requestSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    redirectWithError("/analysis", "Elige un par y una temporalidad válidos");
  }
  const { symbol, interval } = parsed.data;
  // Todas las redirecciones conservan el par y la temporalidad que el usuario estaba viendo.
  const here = appendQuery("/analysis", { symbol, interval });

  const limits = parseLimits(process.env);
  if (!limits.enabled) {
    redirectWithError(here, "Las funciones de IA están desactivadas temporalmente.");
  }

  // 1) Si ya hay un análisis reciente de este par, se reutiliza: sin gasto y sin gastar cupo.
  const [recent] = await db
    .select({ createdAt: marketAnalyses.createdAt })
    .from(marketAnalyses)
    .where(and(eq(marketAnalyses.symbol, symbol), eq(marketAnalyses.interval, interval)))
    .orderBy(desc(marketAnalyses.createdAt))
    .limit(1);
  if (recent && isReusable(recent.createdAt, interval, new Date())) {
    redirect(appendQuery(here, { ok: "reused" }));
  }

  // 2) Control de gasto: se reserva el intento y luego se cuenta.
  const reservationId = await reserveUsage(user.id, "analysis");
  const usage = await readUsage(user.id, "analysis", reservationId);
  const decision = checkLimits(limits, usage, new Date(), "analysis");
  if (!decision.ok) {
    await releaseUsage(reservationId);
    redirectWithError(here, decision.message);
  }

  // 3) Datos de mercado. Si fallan, no se llegó a gastar IA: se devuelve el cupo.
  let candles: Awaited<ReturnType<typeof fetchCandles>>;
  try {
    candles = await fetchCandles(symbol, interval);
  } catch (error) {
    await releaseUsage(reservationId);
    redirectWithError(
      here,
      error instanceof MarketDataError
        ? error.message
        : "No se pudieron obtener los datos de mercado."
    );
  }

  const now = new Date();
  const technicals = summarizeTechnicals(candles);
  const stale = isStale(technicals.lastTime, interval, now);

  // 4) Análisis con IA.
  const prompt = buildAnalysisPrompt({ symbol, interval, candles, technicals, stale, now });

  let result: Awaited<ReturnType<typeof callStructured<typeof AnalysisSchema>>>;
  try {
    result = await callStructured({
      system: ANALYSIS_SYSTEM_PROMPT,
      prompt,
      schema: AnalysisSchema,
      // El razonamiento interno del modelo cuenta dentro de este límite: se deja margen.
      maxTokens: 6000,
      effort: "medium",
    });
  } catch (error) {
    const billable = error instanceof AiError && error.billable;
    if (!billable) await releaseUsage(reservationId);
    redirectWithError(
      here,
      error instanceof AiError ? error.message : "No se pudo generar el análisis."
    );
  }

  // 5) Se depura lo que devolvió el modelo y se guarda.
  const stored = sanitizeAnalysis(result.data, {
    lastClose: technicals.lastClose,
    atr: technicals.atr14,
    stale,
  });

  await db.insert(marketAnalyses).values({
    userId: user.id,
    symbol,
    interval,
    lastCandleAt: technicals.lastTime,
    lastPrice: technicals.lastClose.toFixed(5),
    atr: technicals.atr14 === null ? null : technicals.atr14.toFixed(5),
    bias: stored.bias,
    stale,
    result: stored,
    model: result.model,
  });

  revalidatePath("/analysis");
  redirect(appendQuery(here, { ok: "new" }));
}
