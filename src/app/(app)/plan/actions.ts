"use server";

import { desc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { tradingPlans } from "@/db/schema";
import { requireUserStrict } from "@/lib/auth";
import { redirectWithError } from "@/lib/form";

const planSchema = z.object({
  content: z
    .string()
    .trim()
    .min(20, "Escribe tu plan con un poco más de detalle (mínimo 20 caracteres)")
    .max(10000, "El plan es demasiado largo (máximo 10 000 caracteres)"),
});

// Cada cambio crea una versión nueva y deja activa solo la última,
// así la revisión con IA siempre usa tu plan vigente.
export async function savePlan(formData: FormData) {
  const user = await requireUserStrict();

  const parsed = planSchema.safeParse({ content: formData.get("content") });
  if (!parsed.success) {
    redirectWithError("/plan", parsed.error.issues[0]?.message ?? "Revisa el plan");
  }
  const { content } = parsed.data;

  const [current] = await db
    .select()
    .from(tradingPlans)
    .where(eq(tradingPlans.userId, user.id))
    .orderBy(desc(tradingPlans.version))
    .limit(1);

  // Sin cambios no se crea otra versión.
  if (current && current.isActive && current.content === content) {
    redirect("/plan?saved=1");
  }

  await db.transaction(async (tx) => {
    await tx
      .update(tradingPlans)
      .set({ isActive: false })
      .where(eq(tradingPlans.userId, user.id));

    await tx.insert(tradingPlans).values({
      userId: user.id,
      version: (current?.version ?? 0) + 1,
      content,
      isActive: true,
    });
  });

  revalidatePath("/plan");
  redirect("/plan?saved=1");
}
