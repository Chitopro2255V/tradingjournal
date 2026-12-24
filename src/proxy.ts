import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// En Next.js 16 el antiguo "middleware.ts" se llama "proxy.ts"
// y la función exportada se llama "proxy".
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // getClaims() verifica la firma del token (en local si el proyecto usa claves
  // asimétricas). Para proteger rutas no uses getSession(): lee la cookie sin verificarla.
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims;

  const isLogin = request.nextUrl.pathname === "/login";

  if (!user && !isLogin) return redirectTo("/login", request, response);
  if (user && isLogin) return redirectTo("/dashboard", request, response);

  return response;
}

// Redirige conservando las cookies de sesión que Supabase haya refrescado.
function redirectTo(path: string, request: NextRequest, source: NextResponse) {
  const url = request.nextUrl.clone();
  url.pathname = path;
  url.search = "";

  const redirect = NextResponse.redirect(url);
  source.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
  return redirect;
}

export const config = {
  matcher: ["/dashboard/:path*", "/trades/:path*", "/accounts/:path*", "/import/:path*", "/reviews/:path*", "/analysis/:path*", "/lab/:path*", "/plan/:path*", "/login"],
};
