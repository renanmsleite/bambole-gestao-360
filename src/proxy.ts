import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

// Rotas públicas protegidas por segredo próprio: webhook (assinatura da Meta), feed ICS (token pessoal), cron (CRON_SECRET).
// /api/v1 e /api/mcp: API para IAs, protegida pela chave bmb_… (cada chamada passa pelo RLS com as permissões da chave).
// /api/whatsapp/webhook é chamado pela Meta: protegido pela assinatura X-Hub-Signature-256, não por sessão.
const PUBLIC_PATHS = ["/login", "/cadastro", "/recuperar-senha", "/auth", "/configuracao-pendente", "/api/whatsapp/webhook", "/api/agenda/ics", "/api/cron/daily", "/api/cron/avisos", "/api/ecommerce/tray/webhook", "/api/integracoes/entrada", "/api/integracoes/tick", "/api/v1", "/api/mcp"];

export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const { pathname } = request.nextUrl;
  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"));

  if (!url || !key || url.includes("SEU-PROJETO")) {
    if (pathname === "/configuracao-pendente") return NextResponse.next();
    return NextResponse.redirect(new URL("/configuracao-pendente", request.url));
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet) => {
        toSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // Valida o token junto ao Supabase Auth (não confia apenas no cookie).
  const { data: { user } } = await supabase.auth.getUser();

  if (!user && !isPublic) {
    const login = new URL("/login", request.url);
    if (pathname !== "/") login.searchParams.set("next", pathname);
    return NextResponse.redirect(login);
  }
  if (user && (pathname === "/login" || pathname === "/cadastro")) {
    return NextResponse.redirect(new URL("/", request.url));
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|manifest.webmanifest|sw.js|offline.html|.*\\.(?:png|jpg|jpeg|svg|webp|ico)$).*)"],
};
