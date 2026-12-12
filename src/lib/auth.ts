import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

// PÁGINAS (solo lectura): verifica la firma del token en local, sin viaje a
// Supabase cuando el proyecto usa claves de firma asimétricas (el caso por defecto).
export async function requireUser() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();

  if (error || !data?.claims) redirect("/login");
  return { id: data.claims.sub, email: data.claims.email };
}

// SERVER ACTIONS que escriben datos: confirma con el servidor de Auth que la
// sesión sigue activa (por ejemplo, que no fue revocada).
export async function requireUserStrict() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");
  return { id: user.id, email: user.email };
}
