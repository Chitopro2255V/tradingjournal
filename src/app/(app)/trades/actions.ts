"use server";

import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { accounts, trades } from "@/db/schema";
import { requireUserStrict } from "@/lib/auth";
import { redirectWithError } from "@/lib/form";
import { resolveSetupId, SETUP_MAX } from "@/lib/setups";

// Precios y dinero se mantienen como texto: la columna es `numeric`
// y así nunca pasan por un float de JavaScript.
const positive = (label: string) =>
  z
    .string()
    .trim()
    .regex(/^\d+(\.\d+)?$/, `${label}: escribe un número positivo (ej. 1.08500)`);

const signed = (label: string) =>
  z
    .string()
    .trim()
    .regex(/^-?\d+(\.\d+)?$/, `${label}: escribe un número (ej. -2.50)`);

const optionalPositive = (label: string) =>
  z
    .union([z.literal(""), positive(label)])
    .transform((v) => (v === "" ? null : v));

const optionalSigned = (label: string) =>
  z
    .union([z.literal(""), signed(label)])
    .transform((v) => (v === "" ? null : v));

const requiredDate = (label: string) =>
  z
    .string()
    .refine(
      (v) => v !== "" && !Number.isNaN(Date.parse(v)),
      `${label}: elige una fecha y hora`
    )
    .transform((v) => new Date(v));

const optionalDate = (label: string) =>
  z
    .union([z.literal(""), requiredDate(label)])
    .transform((v) => (v === "" ? null : v));

const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} es demasiado largo`)
    .transform((v) => v || null);

const emotionField = z
  .enum(["", "CALM", "ANXIOUS", "FOMO", "REVENGE", "OVERCONFIDENT", "BORED"])
  .transform((v) => (v === "" ? null : v));

const followedPlanField = z
  .enum(["", "yes", "no"])
  .transform((v) => (v === "" ? null : v === "yes"));

const setupField = optionalText(SETUP_MAX, "El nombre del setup");

const tradeSchema = z.object({
  accountId: z.string().uuid("Elige una cuenta válida"),
  symbol: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9._]{1,20}$/, "El símbolo solo admite letras y números (ej. EURUSD)")
    .transform((v) => v.toUpperCase()),
  side: z.enum(["BUY", "SELL"]),
  volume: positive("Los lotes").refine(
    (v) => Number(v) > 0,
    "Los lotes deben ser mayores que 0"
  ),
  openedAt: requiredDate("Apertura"),
  entryPrice: positive("El precio de entrada"),
  stopLoss: optionalPositive("El stop loss"),
  takeProfit: optionalPositive("El take profit"),
  closedAt: optionalDate("Cierre"),
  exitPrice: optionalPositive("El precio de salida"),
  profit: optionalSigned("El resultado"),
  commission: optionalSigned("La comisión"),
  swap: optionalSigned("El swap"),
  reason: optionalText(2000, "El motivo de entrada"),
  notes: optionalText(2000, "El texto de notas"),
  emotion: emotionField,
  followedPlan: followedPlanField,
  setup: setupField,
});

export async function createTrade(formData: FormData) {
  const user = await requireUserStrict();

  const parsed = tradeSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    redirectWithError(
      "/trades/new",
      parsed.error.issues[0]?.message ?? "Revisa los datos"
    );
  }
  const d = parsed.data;

  if (d.closedAt && d.closedAt < d.openedAt) {
    redirectWithError("/trades/new", "El cierre no puede ser anterior a la apertura");
  }

  // Seguridad: la base de datos se consulta con un usuario que se salta RLS,
  // así que verificamos nosotros que la cuenta pertenece a quien la usa.
  const [account] = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(and(eq(accounts.id, d.accountId), eq(accounts.userId, user.id)));

  if (!account) {
    redirectWithError("/trades/new", "Esa cuenta no existe o no es tuya");
  }

  await db.insert(trades).values({
    accountId: d.accountId,
    setupId: await resolveSetupId(user.id, d.setup),
    symbol: d.symbol,
    side: d.side,
    volume: d.volume,
    openedAt: d.openedAt,
    closedAt: d.closedAt,
    entryPrice: d.entryPrice,
    exitPrice: d.exitPrice,
    stopLoss: d.stopLoss,
    takeProfit: d.takeProfit,
    profit: d.profit,
    commission: d.commission ?? "0",
    swap: d.swap ?? "0",
    reason: d.reason,
    notes: d.notes,
    emotion: d.emotion,
    followedPlan: d.followedPlan,
  });

  revalidatePath("/trades");
  redirect("/trades");
}

export async function deleteTrade(formData: FormData) {
  const user = await requireUserStrict();

  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) return;

  // Solo se borra si la operación pertenece a una cuenta del usuario.
  await db.delete(trades).where(
    and(
      eq(trades.id, id.data),
      inArray(
        trades.accountId,
        db
          .select({ id: accounts.id })
          .from(accounts)
          .where(eq(accounts.userId, user.id))
      )
    )
  );

  revalidatePath("/trades");
}

// Campos del diario: lo único que se edita después de crear u importar una operación.
// Los datos del broker (precios, lotes, fechas) no se tocan: son la fuente de verdad.
const journalSchema = z.object({
  reason: optionalText(2000, "El motivo de entrada"),
  notes: optionalText(2000, "El texto de notas"),
  emotion: emotionField,
  followedPlan: followedPlanField,
  setup: setupField,
});

export async function updateTradeJournal(formData: FormData) {
  const user = await requireUserStrict();

  const idParsed = z.string().uuid().safeParse(formData.get("id"));
  if (!idParsed.success) redirect("/trades");
  const id = idParsed.data;

  const parsed = journalSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    redirectWithError(
      `/trades/${id}`,
      parsed.error.issues[0]?.message ?? "Revisa los datos"
    );
  }
  const d = parsed.data;

  // Solo se actualiza si la operación pertenece a una cuenta del usuario.
  const updated = await db
    .update(trades)
    .set({
      setupId: await resolveSetupId(user.id, d.setup),
      reason: d.reason,
      notes: d.notes,
      emotion: d.emotion,
      followedPlan: d.followedPlan,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(trades.id, id),
        inArray(
          trades.accountId,
          db
            .select({ id: accounts.id })
            .from(accounts)
            .where(eq(accounts.userId, user.id))
        )
      )
    )
    .returning({ id: trades.id });

  if (updated.length === 0) redirect("/trades");

  revalidatePath("/trades");
  redirect(`/trades/${id}?saved=1`);
}
