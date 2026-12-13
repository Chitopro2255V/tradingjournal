"use server";

import { and, desc, eq, gte, isNotNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { accounts, aiReviews, tradingPlans, trades } from "@/db/schema";
import { buildReviewInput, resolveRefs } from "@/lib/ai/payload";
import { checkLimits, parseLimits } from "@/lib/ai/limits";
import { generateReview, ReviewError } from "@/lib/ai/review";
import type { StoredFindings } from "@/lib/ai/types";
import { readUsage, releaseUsage, reserveUsage } from "@/lib/ai/usage";
import { requireUserStrict } from "@/lib/auth";
import { redirectWithError } from "@/lib/form";

const MIN_TRADES = 3;

const PERIODS = {
  "7": { days: 7, label: "últimos 7 días" },
  "30": { days: 30, label: "últimos 30 días" },
  "90": { days: 90, label: "últimos 90 días" },
  all: { days: null, label: "todo el historial" },
} as const;

const requestSchema = z.object({
  accountId: z.string().uuid("Elige una cuenta válida"),
  period: z.enum(["7", "30", "90", "all"]),
});

export async function requestReview(formData: FormData) {
  const user = await requireUserStrict();

  const parsed = requestSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    redirectWithError("/reviews", parsed.error.issues[0]?.message ?? "Revisa los datos");
  }
  const { accountId, period } = parsed.data;
  const periodInfo = PERIODS[period];

  // Interruptor general: si está apagado, ni se consulta nada.
  const limits = parseLimits(process.env);
  if (!limits.enabled) {
    redirectWithError("/reviews", "La revisión con IA está desactivada temporalmente.");
  }

  // Seguridad: la cuenta debe ser del usuario con sesión.
  const [account] = await db
    .select()
    .from(accounts)
    .where(and(eq(accounts.id, accountId), eq(accounts.userId, user.id)));
  if (!account) {
    redirectWithError("/reviews", "Esa cuenta no existe o no es tuya");
  }

  const since =
    periodInfo.days === null
      ? null
      : new Date(Date.now() - periodInfo.days * 24 * 60 * 60 * 1000);

  const rows = await db
    .select()
    .from(trades)
    .where(
      and(
        eq(trades.accountId, account.id),
        isNotNull(trades.closedAt),
        since ? gte(trades.closedAt, since) : undefined
      )
    );

  // Se valida ANTES de reservar: pedir una revisión sin datos no gasta cupo.
  const closed = rows.filter((r) => r.profit !== null && r.closedAt !== null);
  if (closed.length < MIN_TRADES) {
    redirectWithError(
      "/reviews",
      `Necesitas al menos ${MIN_TRADES} operaciones cerradas en el periodo para una revisión útil (hay ${closed.length}).`
    );
  }

  // Control de gasto: se reserva el intento y luego se cuenta. Si dos solicitudes
  // llegan a la vez, ambas ven el conteo completo y la que sobra se rechaza.
  const reservationId = await reserveUsage(user.id, "review");
  const usage = await readUsage(user.id, "review", reservationId);
  const decision = checkLimits(limits, usage, new Date(), "review");
  if (!decision.ok) {
    await releaseUsage(reservationId);
    redirectWithError("/reviews", decision.message);
  }

  const [plan] = await db
    .select()
    .from(tradingPlans)
    .where(and(eq(tradingPlans.userId, user.id), eq(tradingPlans.isActive, true)))
    .orderBy(desc(tradingPlans.version))
    .limit(1);

  const built = buildReviewInput({
    account: { type: account.type, platform: account.platform, currency: account.currency },
    periodLabel: periodInfo.label,
    trades: rows,
    plan: plan ? { version: plan.version, content: plan.content } : null,
  });

  let result: Awaited<ReturnType<typeof generateReview>>;
  try {
    result = await generateReview(built.prompt);
  } catch (error) {
    // Si el fallo ocurrió antes de que la API facturara, se devuelve el cupo.
    const billable = error instanceof ReviewError && error.billable;
    if (!billable) await releaseUsage(reservationId);
    redirectWithError(
      "/reviews",
      error instanceof ReviewError ? error.message : "No se pudo generar la revisión."
    );
  }

  const { review } = result;
  const findings: StoredFindings = {
    strengths: review.strengths,
    patterns: review.patterns.map((p) => ({
      title: p.title,
      detail: p.detail,
      severity: p.severity,
      trades: resolveRefs(p.trade_refs, built.refToTradeId),
    })),
    suggestions: review.suggestions,
    caveats: review.caveats,
    tradeCount: built.total,
  };

  const earliest = Math.min(...closed.map((r) => (r.closedAt as Date).getTime()));
  const periodStart = (since ?? new Date(earliest)).toISOString().slice(0, 10);
  const periodEnd = new Date().toISOString().slice(0, 10);

  await db.insert(aiReviews).values({
    userId: user.id,
    accountId: account.id,
    periodStart,
    periodEnd,
    summary: review.summary,
    findings,
    model: result.model,
    planId: plan?.id ?? null,
  });

  revalidatePath("/reviews");
  redirect("/reviews?ok=1");
}
