import { NextResponse, type NextRequest } from "next/server";
import { randomBytes } from "node:crypto";
import { can } from "@/lib/permissions";
import { apiSession } from "@/lib/intelligence/session";
import { encryptSecret, encryptionKey } from "@/lib/integrations/crypto";
import { missingEnv, PROVIDER_BY_ID } from "@/lib/integrations/catalog";
import { admin, getConnection, newVerifier, oauthStart } from "@/lib/integrations/server";

export const runtime = "nodejs";
const OAUTH = ["google_drive", "google_calendar", "canva"] as const;

/** Inicia a autorização OAuth: o estado (empresa, pessoa, nonce, PKCE) vai cifrado num cookie de curta duração. */
export async function GET(req: NextRequest) {
  const provider = req.nextUrl.searchParams.get("provider") as (typeof OAUTH)[number] | null;
  const back = (msg: string) => NextResponse.redirect(new URL(`/configuracoes/integracoes/${provider ?? ""}?erro=${encodeURIComponent(msg)}`, req.url));
  if (!provider || !OAUTH.includes(provider)) return NextResponse.redirect(new URL("/configuracoes/integracoes", req.url));
  const s = await apiSession();
  if (!s) return NextResponse.redirect(new URL("/login", req.url));
  if (!can(s.permissions, "integracoes", "edit")) return back("Você não tem permissão para conectar integrações.");
  const missing = missingEnv(PROVIDER_BY_ID[provider]);
  if (missing.length) return back(`Faltam variáveis no servidor: ${missing.join(", ")}.`);
  const key = encryptionKey();
  if (!key) return back("Configure INTEGRATIONS_ENCRYPTION_KEY no servidor antes de conectar.");
  const nonce = randomBytes(16).toString("hex"), verifier = newVerifier();
  await getConnection(admin(), s.org.id, provider);
  const res = NextResponse.redirect(oauthStart(provider, nonce, verifier));
  res.cookies.set("bb_oauth", encryptSecret(JSON.stringify({ org: s.org.id, user: s.user.id, provider, nonce, verifier, exp: Date.now() + 10 * 60000 }), key),
    { httpOnly: true, secure: true, sameSite: "lax", path: "/api/integracoes/oauth", maxAge: 600 });
  return res;
}
