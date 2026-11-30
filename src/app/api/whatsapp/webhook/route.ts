import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifySignature, waConfig } from "@/lib/whatsapp/cloud";

export const runtime = "nodejs";

/** Verificação do webhook pela Meta (hub.challenge). */
export async function GET(req: NextRequest) {
  const c = waConfig();
  const sp = req.nextUrl.searchParams;
  if (!c.verifyToken) return new NextResponse("Webhook não configurado", { status: 503 });
  if (sp.get("hub.mode") === "subscribe" && sp.get("hub.verify_token") === c.verifyToken) {
    const admin = createAdminClient();
    if (admin && c.orgId) await admin.from("wa_settings").upsert({ org_id: c.orgId, webhook_verified_at: new Date().toISOString() });
    return new NextResponse(sp.get("hub.challenge") ?? "", { status: 200, headers: { "content-type": "text/plain" } });
  }
  return new NextResponse("Token inválido", { status: 403 });
}

/** Eventos de mensagens e status. Só aceita corpo assinado com o App Secret. */
export async function POST(req: NextRequest) {
  const c = waConfig();
  if (!c.ready) return new NextResponse("Integração não configurada", { status: 503 });
  const raw = await req.text();
  if (!verifySignature(raw, req.headers.get("x-hub-signature-256"), c.appSecret)) return new NextResponse("Assinatura inválida", { status: 401 });
  let payload: { object?: string; entry?: { changes?: { value?: { metadata?: { phone_number_id?: string } } }[] }[] };
  try { payload = JSON.parse(raw); } catch { return new NextResponse("JSON inválido", { status: 400 }); }
  if (payload.object !== "whatsapp_business_account") return NextResponse.json({ ignored: true });
  // Só eventos do número configurado
  const ids = (payload.entry ?? []).flatMap((e) => (e.changes ?? []).map((ch) => ch.value?.metadata?.phone_number_id)).filter(Boolean);
  if (ids.some((id) => id !== c.phoneNumberId)) return NextResponse.json({ ignored: "outro número" });
  const admin = createAdminClient();
  if (!admin) return new NextResponse("Service role ausente", { status: 503 });
  const { error } = await admin.rpc("wa_ingest_webhook", { p_org: c.orgId, p: payload });
  if (error) { console.error("[whatsapp] ingest", error.message); return new NextResponse("Erro ao registrar", { status: 500 }); }
  return NextResponse.json({ ok: true });
}
