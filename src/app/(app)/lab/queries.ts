import { and, asc, count, desc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { accounts, labStrategies, setups, trades } from "@/db/schema";
import type { CompareTarget } from "@/lib/backtest/form";

export function listStrategies(userId: string) {
  return db
    .select({ id: labStrategies.id, name: labStrategies.name, params: labStrategies.params })
    .from(labStrategies)
    .where(eq(labStrategies.userId, userId))
    .orderBy(desc(labStrategies.createdAt));
}

// Setups con operaciones cerradas, separados por cuenta.
export async function listCompareOptions(userId: string) {
  const rows = await db
    .select({
      setupId: setups.id,
      setup: setups.name,
      accountId: accounts.id,
      account: accounts.name,
      type: accounts.type,
      total: count(),
    })
    .from(trades)
    .innerJoin(accounts, eq(trades.accountId, accounts.id))
    .innerJoin(setups, eq(trades.setupId, setups.id))
    .where(
      and(
        eq(accounts.userId, userId),
        eq(setups.userId, userId),
        isNotNull(trades.closedAt),
        isNotNull(trades.profit)
      )
    )
    .groupBy(setups.id, accounts.id)
    .orderBy(asc(setups.name), asc(accounts.name));

  return rows.map((r) => ({
    value: `${r.setupId}:${r.accountId}`,
    label: `${r.setup}: ${r.account} (${r.type === "DEMO" ? "demo" : "real"}, ${r.total} op.)`,
  }));
}

// Operaciones de un setup en una cuenta. Vacío si alguno de los dos no es del usuario.
export async function listSetupTrades(userId: string, { setupId, accountId }: CompareTarget) {
  const rows = await db
    .select({ trade: trades })
    .from(trades)
    .innerJoin(accounts, eq(trades.accountId, accounts.id))
    .innerJoin(setups, eq(trades.setupId, setups.id))
    .where(
      and(
        eq(setups.id, setupId),
        eq(setups.userId, userId),
        eq(accounts.id, accountId),
        eq(accounts.userId, userId)
      )
    );
  return rows.map((r) => r.trade);
}
