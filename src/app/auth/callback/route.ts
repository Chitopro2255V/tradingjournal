// src/app/auth/callback/route.ts
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Supabase redirige aquí desde el correo de confirmación con ?code=...
// Canjeamos ese código por una sesión y mandamos al usuario al dashboard.
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}/dashboard`);
    }
  }

  // Código ausente o inválido (por ejemplo, abrió el enlace en otro navegador)
  return NextResponse.redirect(`${origin}/login`);
}