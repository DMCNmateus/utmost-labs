import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isAllowedEmail } from "@/lib/auth";

// Rotas que abrem sem login: a tela de login, a troca do link mágico
// e os webhooks/sincronização (que têm a própria validação por segredo/assinatura).
const MACHINE_PREFIXES = ["/api/webhooks/", "/api/sync", "/api/quiz-events", "/t.js"];
const PUBLIC_PREFIXES = ["/login", "/auth/"];

export async function updateSession(request: NextRequest) {
  const path = request.nextUrl.pathname;
  // Webhook, sincronização e script de rastreio: nunca passam pelo login.
  if (MACHINE_PREFIXES.some((p) => path.startsWith(p))) {
    return NextResponse.next({ request });
  }

  // Só no computador (next dev): permite abrir as telas sem link mágico pra testar.
  // Nunca vale na Vercel, onde NODE_ENV é sempre "production".
  if (process.env.NODE_ENV === "development" && process.env.DEV_AUTH_BYPASS === "1") {
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // Não coloque código entre createServerClient e getClaims.
  const { data } = await supabase.auth.getClaims();
  const email = (data?.claims?.email as string | undefined) ?? null;
  const loggedIn = !!data?.claims && isAllowedEmail(email);

  const isPublic = PUBLIC_PREFIXES.some((p) => path.startsWith(p));

  if (!loggedIn && !isPublic) {
    if (path.startsWith("/api/")) {
      return NextResponse.json({ error: "não autenticado" }, { status: 401 });
    }
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    if (data?.claims && !isAllowedEmail(email)) url.searchParams.set("erro", "nao-autorizado");
    return NextResponse.redirect(url);
  }

  if (loggedIn && path === "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return response;
}
