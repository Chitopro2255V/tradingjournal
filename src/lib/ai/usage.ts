import { and, count, eq, gte, max, ne } from "drizzle-orm";
import { db } from "@/db";
import { aiUsage } from "@/db/schema";
import type { UsageKind, UsageSnapshot } from "./limits";

const DAY_MS = 24 * 60 * 60 * 1000;

// Lee el uso actual. userDay cuenta solo el tipo pedido; los globales cuentan todos
// los tipos juntos. Si se pasa selfId, ese intento no cuenta como "anterior".
export async function readUsage(
  userId: string,
  kind: UsageKind,
  selfId?: string
): Promise<UsageSnapshot> {
  const now = Date.now();
  const since24h = new Date(now - DAY_MS);
  const since30d = new Date(now - 30 * DAY_MS);

  const [userDay, globalDay, globalMonth, prev] = await Promise.all([
    db
      .select({ value: count() })
      .from(aiUsage)
      .where(
        and(eq(aiUsage.userId, userId), eq(aiUsage.kind, kind), gte(aiUsage.createdAt, since24h))
      ),
    db.select({ value: count() }).from(aiUsage).where(gte(aiUsage.createdAt, since24h)),
    db.select({ value: count() }).from(aiUsage).where(gte(aiUsage.createdAt, since30d)),
    db
      .select({ at: max(aiUsage.createdAt) })
      .from(aiUsage)
      .where(
        selfId
          ? and(eq(aiUsage.userId, userId), ne(aiUsage.id, selfId))
          : eq(aiUsage.userId, userId)
      ),
  ]);

  return {
    userDay: userDay[0].value,
    globalDay: globalDay[0].value,
    globalMonth: globalMonth[0].value,
    userPrevAt: prev[0].at,
  };
}

// Reserva el intento ANTES de llamar a la API. Así dos solicitudes simultáneas
// no pueden colarse por debajo del límite.
export async function reserveUsage(userId: string, kind: UsageKind): Promise<string> {
  const [row] = await db.insert(aiUsage).values({ userId, kind }).returning({ id: aiUsage.id });
  return row.id;
}

// Devuelve el intento si no llegó a costar dinero (límite superado o error antes de facturar).
export async function releaseUsage(id: string): Promise<void> {
  await db.delete(aiUsage).where(eq(aiUsage.id, id));
}
