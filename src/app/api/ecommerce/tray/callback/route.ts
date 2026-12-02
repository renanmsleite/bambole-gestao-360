import { NextResponse, type NextRequest } from "next/server";
import { createHash } from "node:crypto";
import { getSession } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { sealToken } from "@/lib/integrations/crypto";
import { normalizeApiAddress, parseTokenResponse } from "@/lib/ecommerce/tray";
import { trayAppConfig } from "@/lib/ecommerce/server";

export const runtime = "nodejs";

/** Retorno da autorização: troca o code pelo access_token no servidor. O token nunca vai ao navegador. */
export async function GET(req: NextRequest) {
  const s = await getSession();
  const back = (q: string) => { const r = NextResponse.redirect(new URL(`/ecommerce/integracoes?${q}`, req.nextUrl.origin)); r.cookies.delete({ name: "tray_state", path: "/api/ecommerce/tray" }); return r; };
  const app = trayAppConfig(), admin = createAdminClient();
  if (!app || !admin) return back("erro=config");
  const state = req.cookies.get("tray_state")?.value;
  if (!state) return back("erro=estado");
  const hash = createHash("sha256").update(state).digest("hex");
  const { data: st } = await admin.from("ecommerce_oauth_states").select("org_id, user_id, expires_at").eq("state_hash", hash).maybeSingle();
  await admin.from("ecommerce_oauth_states").delete().eq("state_hash", hash);
  if (!st || st.user_id !== s.user.id || st.org_id !== s.org.id || Date.parse(st.expires_at) < Date.now()) return back("erro=estado");
  const code = req.nextUrl.searchParams.get("code");
  const api = normalizeApiAddress(req.nextUrl.searchParams.get("api_address") ?? "");
  if (!code || !api) return back("erro=retorno");
  const { data: settings } = await admin.from("ecommerce_settings").select("store_url").eq("org_id", s.org.id).maybeSingle();
  const host = new URL(api).hostname, storeHost = settings?.store_url ? new URL(settings.store_url).hostname : "";
  const sameStore = host.replace(/^www\./, "") === storeHost.replace(/^www\./, "") || /\.(commercesuite|tray)\.com\.br$/.test(host);
  if (!sameStore) return back("erro=loja");
  const r = await fetch(`${api}/auth`, { method: "POST", cache: "no-store", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ consumer_key: app.key, consumer_secret: app.secret, code }) });
  const j = await r.json().catch(() => ({}));
  const t = parseTokenResponse(j as Record<string, unknown>);
  if (!r.ok || !t) {
    await admin.from("ecommerce_connections").upsert({ org_id: s.org.id, status: "erro", api_address: api, last_error: `Troca do código falhou (${r.status}).` }, { onConflict: "org_id" });
    return back("erro=token");
  }
  await admin.from("ecommerce_credentials").upsert({ org_id: s.org.id, access_token: sealToken(t.access_token), refresh_token: sealToken(t.refresh_token), updated_at: new Date().toISOString() }, { onConflict: "org_id" });
  await admin.from("ecommerce_connections").upsert({ org_id: s.org.id, status: "conectado", api_address: api, store_id: t.store_id ?? req.nextUrl.searchParams.get("store"),
    store_host: req.nextUrl.searchParams.get("store_host"), token_expires_at: t.expires_at, refresh_expires_at: t.refresh_expires_at, connected_by: s.user.id,
    connected_at: new Date().toISOString(), last_error: null }, { onConflict: "org_id" });
  await admin.from("ecommerce_sync_runs").insert({ org_id: s.org.id, kind: "conexao", status: "ok", finished_at: new Date().toISOString(), triggered_by: s.user.id, stats: { loja: t.store_id } });
  return back("ok=conectado");
}
