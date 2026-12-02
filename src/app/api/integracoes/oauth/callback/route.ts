import { NextResponse, type NextRequest } from "next/server";
import { apiSession } from "@/lib/intelligence/session";
import { decryptSecret, encryptionKey } from "@/lib/integrations/crypto";
import { admin, markResult, oauthExchange, setSecret, startRun, finishRun, verify } from "@/lib/integrations/server";

export const runtime = "nodejs";

/** Retorno da autorização: confere estado, pessoa e validade; guarda o refresh token cifrado e verifica a conexão de verdade. */
export async function GET(req: NextRequest) {
  const raw = req.cookies.get("bb_oauth")?.value;
  const key = encryptionKey();
  let st: { org: string; user: string; provider: "google_drive" | "google_calendar" | "canva"; nonce: string; verifier: string; exp: number } | null = null;
  try { if (raw && key) st = JSON.parse(decryptSecret(raw, key)); } catch { st = null; }
  const done = (provider: string, q: string) => { const r = NextResponse.redirect(new URL(`/configuracoes/integracoes/${provider}?${q}`, req.url)); r.cookies.delete({ name: "bb_oauth", path: "/api/integracoes/oauth" }); return r; };
  if (!st || st.exp < Date.now() || req.nextUrl.searchParams.get("state") !== st.nonce) return done(st?.provider ?? "", `erro=${encodeURIComponent("Autorização expirada ou inválida. Tente conectar de novo.")}`);
  const s = await apiSession();
  if (!s || s.user.id !== st.user || s.org.id !== st.org) return done(st.provider, `erro=${encodeURIComponent("A sessão mudou durante a autorização. Tente de novo.")}`);
  const err = req.nextUrl.searchParams.get("error");
  if (err) return done(st.provider, `erro=${encodeURIComponent(err === "access_denied" ? "Autorização recusada na plataforma." : `A plataforma retornou: ${err}`)}`);
  const code = req.nextUrl.searchParams.get("code");
  if (!code) return done(st.provider, `erro=${encodeURIComponent("Código de autorização ausente.")}`);
  const a = admin();
  const runId = await startRun(a, st.org, st.provider, "autorizacao", "manual", st.user);
  try {
    const t = await oauthExchange(st.provider, code, st.verifier);
    if (!t.refresh_token) throw new Error("A plataforma não devolveu autorização permanente (refresh token). Remova o acesso do app na sua conta e conecte de novo.");
    await setSecret(a, st.org, st.provider, "refresh_token", t.refresh_token, st.user);
    const v = await verify(a, st.org, st.provider);
    await markResult(a, st.org, st.provider, v.ok ? { ok: true, label: v.label, connectedBy: st.user } : { ok: false, error: v.error, auth: v.auth });
    await finishRun(a, runId, v.ok ? "sucesso" : "erro", {}, v.ok ? `Conectado: ${v.label}` : null, v.ok ? null : v.error);
    return done(st.provider, v.ok ? "ok=1" : `erro=${encodeURIComponent(v.error)}`);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Falha na autorização.";
    await finishRun(a, runId, "erro", {}, null, msg);
    return done(st.provider, `erro=${encodeURIComponent(msg)}`);
  }
}
