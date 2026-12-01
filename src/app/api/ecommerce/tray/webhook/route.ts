import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseNotification } from "@/lib/ecommerce/tray";
import { importOrder } from "@/lib/ecommerce/server";

export const runtime = "nodejs";
export const maxDuration = 30;

/**
 * Notificações da Tray (POST form-urlencoded: seller_id, scope_name, scope_id, act).
 * Protegida por token na URL configurada no aplicativo; a loja é identificada pelo seller_id.
 * Responde 200 para não gerar reenvios; falhas ficam registradas e a sincronização periódica corrige.
 */
export async function POST(req: NextRequest) {
  const expected = process.env.TRAY_WEBHOOK_TOKEN;
  if (!expected) return NextResponse.json({ error: "Webhook não configurado" }, { status: 503 });
  const got = Buffer.from(req.nextUrl.searchParams.get("token") ?? req.headers.get("x-tray-webhook-token") ?? ""), exp = Buffer.from(expected);
  if (got.length !== exp.length || !timingSafeEqual(got, exp)) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  const n = parseNotification(new URLSearchParams(await req.text()));
  if (!n) return NextResponse.json({ error: "Notificação inválida" }, { status: 400 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Service role ausente" }, { status: 503 });
  const { data: conn } = await admin.from("ecommerce_connections").select("org_id").eq("store_id", n.seller_id).eq("status", "conectado").maybeSingle();
  if (!conn) return NextResponse.json({ ok: true, ignorado: "loja desconhecida" });
  const { data: ev } = await admin.from("ecommerce_webhook_events").insert({ org_id: conn.org_id, scope_name: n.scope_name, scope_id: n.scope_id, act: n.act }).select("id").single();
  let error: string | null = null;
  if (n.scope_name.startsWith("order") && n.act !== "delete") {
    try { await importOrder(conn.org_id, n.scope_id); } catch (e) { error = e instanceof Error ? e.message.slice(0, 300) : "erro"; }
  }
  await admin.from("ecommerce_webhook_events").update({ processed_at: new Date().toISOString(), error }).eq("id", ev!.id);
  return NextResponse.json({ ok: true });
}
