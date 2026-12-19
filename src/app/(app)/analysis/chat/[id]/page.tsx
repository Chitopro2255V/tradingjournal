import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { chatThreads } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { appendQuery } from "@/lib/url";

// El chat vive dentro de la pantalla de análisis. Esta ruta solo redirige,
// para que los enlaces guardados sigan funcionando.
export default async function LegacyChatRoute({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;

  const parsed = z.string().uuid().safeParse(id);
  if (!parsed.success) redirect("/analysis");

  const [thread] = await db
    .select()
    .from(chatThreads)
    .where(and(eq(chatThreads.id, parsed.data), eq(chatThreads.userId, user.id)));
  if (!thread) redirect("/analysis");

  redirect(
    appendQuery("/analysis", { symbol: thread.symbol, interval: thread.interval, chat: thread.id })
  );
}
