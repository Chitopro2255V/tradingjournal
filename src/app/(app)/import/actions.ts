"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { accounts, imports, trades } from "@/db/schema";
import { requireUserStrict } from "@/lib/auth";
import { redirectWithError } from "@/lib/form";
import { decodeReport, parseMt5Html } from "@/lib/importers/mt5Html";

const MAX_FILE_BYTES = 4 * 1024 * 1024; // debe quedar por debajo de bodySizeLimit (5mb)
const CHUNK = 200; // filas por INSERT

const importSchema = z.object({
  accountId: z.string().uuid("Elige una cuenta válida"),
  serverOffsetHours: z
    .string()
    .trim()
    .regex(
      /^[+-]?\d{1,2}(\.5)?$/,
      "El desfase debe ser un número de horas, como 2 o 3 (admite .5)"
    )
    .transform(Number)
    .refine((n) => n >= -12 && n <= 14, "El desfase debe estar entre -12 y 14 horas"),
});

export async function importMt5Report(formData: FormData) {
  const user = await requireUserStrict();

  const parsed = importSchema.safeParse({
    accountId: formData.get("accountId"),
    serverOffsetHours: formData.get("serverOffsetHours"),
  });
  if (!parsed.success) {
    redirectWithError("/import", parsed.error.issues[0]?.message ?? "Revisa los datos");
  }
  const { accountId, serverOffsetHours } = parsed.data;

  const file = formData.get("report");
  if (!(file instanceof File) || file.size === 0) {
    redirectWithError("/import", "Elige el archivo del informe (.html)");
  }
  if (file.size > MAX_FILE_BYTES) {
    redirectWithError("/import", "El archivo es demasiado grande (máximo 4 MB)");
  }

  // Seguridad: la cuenta debe pertenecer al usuario con sesión.
  const [account] = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(and(eq(accounts.id, accountId), eq(accounts.userId, user.id)));
  if (!account) {
    redirectWithError("/import", "Esa cuenta no existe o no es tuya");
  }

  const html = decodeReport(await file.arrayBuffer());
  const found = parseMt5Html(html, {
    serverUtcOffsetMinutes: Math.round(serverOffsetHours * 60),
  });

  if (found.length === 0) {
    redirectWithError(
      "/import",
      "No encontré posiciones cerradas en este archivo. Exporta el informe en HTML desde la pestaña Historial de MT5."
    );
  }

  // Registro del lote importado.
  const [importRow] = await db
    .insert(imports)
    .values({
      accountId,
      filename: file.name.slice(0, 200),
      tradesFound: found.length,
      tradesInserted: 0,
    })
    .returning({ id: imports.id });

  // Inserción por lotes. El índice único (cuenta, ticket) evita duplicados:
  // si reimportas el mismo informe, las operaciones repetidas se omiten.
  let inserted = 0;
  for (let i = 0; i < found.length; i += CHUNK) {
    const batch = found.slice(i, i + CHUNK).map((t) => ({
      accountId,
      importId: importRow.id,
      externalTicket: t.externalTicket,
      symbol: t.symbol,
      side: t.side,
      volume: t.volume,
      openedAt: t.openedAt,
      closedAt: t.closedAt,
      entryPrice: t.entryPrice,
      exitPrice: t.exitPrice,
      stopLoss: t.stopLoss,
      takeProfit: t.takeProfit,
      commission: t.commission,
      swap: t.swap,
      profit: t.profit,
    }));

    const rows = await db
      .insert(trades)
      .values(batch)
      .onConflictDoNothing({ target: [trades.accountId, trades.externalTicket] })
      .returning({ id: trades.id });

    inserted += rows.length;
  }

  await db
    .update(imports)
    .set({ tradesInserted: inserted })
    .where(eq(imports.id, importRow.id));

  revalidatePath("/trades");
  redirect(`/import?found=${found.length}&inserted=${inserted}`);
}
