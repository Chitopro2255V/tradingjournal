"use server";

import { and, count, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { labStrategies } from "@/db/schema";
import { AiError, callStructured } from "@/lib/ai/claude";
import {
  buildLabPrompt,
  countClosed,
  LAB_SYSTEM_PROMPT,
  LabExplanationSchema,
  type LabExplanation,
} from "@/lib/ai/lab-explanation";
import { checkLimits, parseLimits } from "@/lib/ai/limits";
import { readUsage, releaseUsage, reserveUsage } from "@/lib/ai/usage";
import { requireUserStrict } from "@/lib/auth";
import { labUrl, parseLabFormData } from "@/lib/backtest/form";
import { runLab } from "@/lib/backtest/run";
import { redirectWithError } from "@/lib/form";
import { MarketDataError } from "@/lib/market/twelvedata";
import { appendQuery } from "@/lib/url";

const MAX_STRATEGIES = 50;

const nameSchema = z
  .string()
  .trim()
  .min(1, "Ponle un nombre a la estrategia")
  .max(60, "El nombre es demasiado largo (máximo 60 caracteres)");

export async function saveStrategy(formData: FormData) {
  const user = await requireUserStrict();

  const form = parseLabFormData(formData);
  if (form.status !== "ok") redirectWithError("/lab", "Prueba la estrategia antes de guardarla");
  const here = labUrl(form.values);

  const name = nameSchema.safeParse(formData.get("name"));
  if (!name.success) redirectWithError(here, name.error.issues[0]?.message ?? "Revisa el nombre");

  const [{ value: total }] = await db
    .select({ value: count() })
    .from(labStrategies)
    .where(eq(labStrategies.userId, user.id));
  if (total >= MAX_STRATEGIES) {
    redirectWithError(here, `Puedes guardar hasta ${MAX_STRATEGIES} estrategias. Borra alguna antes.`);
  }

  const saved = await db
    .insert(labStrategies)
    .values({ userId: user.id, name: name.data, params: form.values })
    .onConflictDoNothing()
    .returning({ id: labStrategies.id });
  if (saved.length === 0) redirectWithError(here, "Ya tienes una estrategia con ese nombre");

  revalidatePath("/lab");
  redirect(appendQuery(here, { ok: "saved" }));
}

export async function deleteStrategy(formData: FormData) {
  const user = await requireUserStrict();

  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return;

  // Solo se borra si es del usuario.
  await db
    .delete(labStrategies)
    .where(and(eq(labStrategies.id, id.data), eq(labStrategies.userId, user.id)));

  revalidatePath("/lab");
}

export type ExplainState =
  | { ok: true; explanation: LabExplanation; model: string }
  | { ok: false; message: string }
  | null;

export async function explainBacktest(_previous: ExplainState, formData: FormData): Promise<ExplainState> {
  const user = await requireUserStrict();

  const limits = parseLimits(process.env);
  if (!limits.enabled) {
    return { ok: false, message: "Las funciones de IA están desactivadas temporalmente." };
  }

  const form = parseLabFormData(formData);
  if (form.status !== "ok") return { ok: false, message: "Prueba la estrategia antes de pedir la explicación." };

  // El servidor repite la prueba: las cifras nunca llegan desde el navegador.
  let result: Awaited<ReturnType<typeof runLab>>;
  try {
    result = await runLab(form.request);
  } catch (error) {
    if (!(error instanceof MarketDataError)) throw error;
    return { ok: false, message: error.message };
  }

  // Se comprueba ANTES de reservar: sin operaciones no hay nada que explicar ni que gastar.
  if (countClosed(result.train.trades) + countClosed(result.test.trades) === 0) {
    return { ok: false, message: "La estrategia no cerró ninguna operación, así que no hay nada que explicar." };
  }

  // Control de gasto: se reserva el intento y luego se cuenta, igual que en revisiones y análisis.
  const reservationId = await reserveUsage(user.id, "lab");
  const usage = await readUsage(user.id, "lab", reservationId);
  const decision = checkLimits(limits, usage, new Date(), "lab");
  if (!decision.ok) {
    await releaseUsage(reservationId);
    return { ok: false, message: decision.message };
  }

  try {
    const { data, model } = await callStructured({
      system: LAB_SYSTEM_PROMPT,
      prompt: buildLabPrompt(form.request, result),
      schema: LabExplanationSchema,
      // El razonamiento interno del modelo cuenta dentro de este límite: se deja margen.
      maxTokens: 6000,
      effort: "medium",
    });
    revalidatePath("/lab"); // actualiza el cupo que se muestra
    return { ok: true, explanation: data, model };
  } catch (error) {
    // Si el fallo ocurrió antes de que la API facturara, se devuelve el cupo.
    const billable = error instanceof AiError && error.billable;
    if (!billable) await releaseUsage(reservationId);
    return {
      ok: false,
      message: error instanceof AiError ? error.message : "No se pudo generar la explicación.",
    };
  }
}
