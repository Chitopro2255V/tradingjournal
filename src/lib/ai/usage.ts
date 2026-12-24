import { and, count, eq, gte, inArray, max, ne } from "drizzle-orm";
import { db } from "@/db";
import { aiUsage } from "@/db/schema";
import { budgetKinds, type UsageKind, type UsageSnapshot } from "./limits";

const DAY_MS = 24 * 60 * 60 * 1000;

// Lee el uso actual. userDay cuenta solo el tipo pedido; los globales y la espera
// miden todo el grupo de presupuesto (revisiones+análisis+laboratorio, o chat por separado).
// Si se pasa selfId, ese intento no cuenta como "anterior".
export async function readUsage(
  userId: string,
  kind: UsageKind,
  selfId?: string
): Promise<UsageSnapshot> {
  const now = Date.now();
  const since24h = new Date(now - DAY_MS);
  const since30d = new Date(now - 30 * DAY_MS);
  const group = budgetKinds(kind);

  const [userDay, globalDay, globalMonth, prev] = await Promise.all([
    db
      .select({ value: count() })
      .from(aiUsage)
      .where(
        and(eq(aiUsage.userId, userId), eq(aiUsage.kind, kind), gte(aiUsage.createdAt, since24h))
      ),
    db
      .select({ value: count() })
      .from(aiUsage)
      .where(and(inArray(aiUsage.kind, group), gte(aiUsage.createdAt, since24h))),
    db
      .select({ value: count() })
      .from(aiUsage)
      .where(and(inArray(aiUsage.kind, group), gte(aiUsage.createdAt, since30d))),
    db
      .select({ at: max(aiUsage.createdAt) })
      .from(aiUsage)
      .where(
        and(
          eq(aiUsage.userId, userId),
          inArray(aiUsage.kind, group),
          selfId ? ne(aiUsage.id, selfId) : undefined
        )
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

// Cuántos usos lleva el usuario hoy de un tipo. Una sola consulta: sirve para mostrar
// "te quedan N" sin pedir todos los conteos de readUsage.
export async function countUserToday(userId: string, kind: UsageKind): Promise<number> {
  const since = new Date(Date.now() - DAY_MS);
  const [row] = await db
    .select({ value: count() })
    .from(aiUsage)
    .where(and(eq(aiUsage.userId, userId), eq(aiUsage.kind, kind), gte(aiUsage.createdAt, since)));
  return row.value;
}
