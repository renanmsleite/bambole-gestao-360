import { NextResponse, type NextRequest } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildAuthUrl } from "@/lib/ecommerce/tray";
import { trayAppConfig } from "@/lib/ecommerce/server";

export const runtime = "nodejs";

/** Inicia a autorização na Tray (a loja mostra a tela "Autorizar"). Exige permissão de integração. */
export async function GET(req: NextRequest) {
  const s = await getSession();
  const back = (q: string) => NextResponse.redirect(new URL(`/ecommerce/integracoes?${q}`, req.nextUrl.origin));
  if (!can(s.permissions, "ecommerce.integracoes", "edit")) return back("erro=permissao");
  const app = trayAppConfig(), admin = createAdminClient();
  if (!app || !admin) return back("erro=config");
  let store: URL;
  try { store = new URL(req.nextUrl.searchParams.get("loja") ?? ""); } catch { return back("erro=loja"); }
  if (store.protocol !== "https:") return back("erro=loja");
  const state = randomBytes(32).toString("base64url");
  await admin.from("ecommerce_oauth_states").delete().lt("expires_at", new Date().toISOString());
  await admin.from("ecommerce_oauth_states").insert({ state_hash: createHash("sha256").update(state).digest("hex"), org_id: s.org.id, user_id: s.user.id });
  await admin.from("ecommerce_settings").upsert({ org_id: s.org.id, store_url: store.origin }, { onConflict: "org_id" });
  const res = NextResponse.redirect(buildAuthUrl(store.origin, app.key, `${req.nextUrl.origin}/api/ecommerce/tray/callback`));
  res.cookies.set("tray_state", state, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 900, path: "/api/ecommerce/tray" });
  return res;
}
