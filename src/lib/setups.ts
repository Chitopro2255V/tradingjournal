import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { setups } from "@/db/schema";

export const SETUP_MAX = 60;

export async function listSetupNames(userId: string): Promise<string[]> {
  const rows = await db
    .select({ name: setups.name })
    .from(setups)
    .where(eq(setups.userId, userId))
    .orderBy(asc(setups.name));
  return rows.map((r) => r.name);
}

// Convierte el nombre escrito en el setup del usuario, y lo crea si no existe.
// No distingue mayúsculas: "Retroceso" y "retroceso" son el mismo.
export async function resolveSetupId(userId: string, name: string | null): Promise<string | null> {
  if (name === null) return null;

  const find = async () => {
    const [row] = await db
      .select({ id: setups.id })
      .from(setups)
      .where(and(eq(setups.userId, userId), sql`lower(${setups.name}) = lower(${name})`))
      .limit(1);
    return row?.id;
  };

  const existing = await find();
  if (existing) return existing;

  const [created] = await db
    .insert(setups)
    .values({ userId, name })
    .onConflictDoNothing()
    .returning({ id: setups.id });
  // Sin fila nueva, otra solicitud lo creó a la vez: se usa ese.
  return created?.id ?? (await find()) ?? null;
}
