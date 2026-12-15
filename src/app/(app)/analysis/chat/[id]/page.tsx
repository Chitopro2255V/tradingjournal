import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { chatThreads, marketAnalyses } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { appendQuery } from "@/lib/url";

// El chat ahora vive dentro de la pantalla de análisis. Esta ruta solo redirige,
// para que los enlaces guardados sigan funcionando.
export default async function LegacyChatRoute({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;

  const parsed = z.string().uuid().safeParse(id);
  if (!parsed.success) redirect("/analysis");

  const [row] = await db
    .select({ analysis: marketAnalyses })
    .from(chatThreads)
    .innerJoin(marketAnalyses, eq(chatThreads.analysisId, marketAnalyses.id))
    .where(and(eq(chatThreads.id, parsed.data), eq(chatThreads.userId, user.id)));
  if (!row) redirect("/analysis");

  redirect(
    appendQuery("/analysis", {
      symbol: row.analysis.symbol,
      interval: row.analysis.interval,
      analysis: row.analysis.id,
      chat: "1",
    })
  );
}
