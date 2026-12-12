"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { accounts } from "@/db/schema";
import { requireUserStrict } from "@/lib/auth";
import { redirectWithError } from "@/lib/form";

const accountSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Ponle un nombre a la cuenta")
    .max(60, "El nombre es demasiado largo"),
  broker: z
    .string()
    .trim()
    .max(60, "El nombre del broker es demasiado largo")
    .transform((v) => v || null),
  platform: z.enum(["MT4", "MT5", "MANUAL"]),
  type: z.enum(["DEMO", "REAL"]),
  currency: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{3}$/, "La moneda debe tener 3 letras (ej. USD)")
    .transform((v) => v.toUpperCase()),
});

export async function createAccount(formData: FormData) {
  const user = await requireUserStrict();

  const parsed = accountSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    redirectWithError(
      "/accounts",
      parsed.error.issues[0]?.message ?? "Revisa los datos"
    );
  }

  // userId sale de la sesión, nunca del formulario.
  await db.insert(accounts).values({ userId: user.id, ...parsed.data });

  revalidatePath("/accounts");
  redirect("/accounts");
}
