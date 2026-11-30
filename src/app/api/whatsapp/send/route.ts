import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { renderTemplate, templateVars } from "@/lib/whatsapp";
import { sendMessage, templatePayload, textPayload, waConfig } from "@/lib/whatsapp/cloud";

export const runtime = "nodejs";
const body = z.object({ conversation_id: z.uuid(), text: z.string().trim().min(1).max(4096).optional(), template_id: z.uuid().optional(), params: z.array(z.string().max(500)).max(10).default([]) })
  .refine((b) => Boolean(b.text) !== Boolean(b.template_id), "Envie texto OU template.");

/** Envio pela API oficial, sempre iniciado por uma pessoa. Regras de janela, template e consentimento checadas no banco antes de chamar a Meta. */
export async function POST(req: NextRequest) {
  const s = await getSession();
  if (!can(s.permissions, "whatsapp", "create")) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  const c = waConfig();
  if (!c.ready || c.orgId !== s.org.id) return NextResponse.json({ error: "A API oficial do WhatsApp ainda não está configurada. Use o envio manual pelo link e registre a mensagem." }, { status: 503 });
  const p = body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: p.error.issues[0]?.message ?? "Parâmetros inválidos." }, { status: 400 });
  const supabase = await createClient();
  const { data: conv } = await supabase.from("wa_conversations").select("id, phone_digits").eq("id", p.data.conversation_id).maybeSingle();
  if (!conv?.phone_digits) return NextResponse.json({ error: "Atendimento sem telefone ou sem acesso." }, { status: 404 });
  const { data: chk } = await supabase.rpc("wa_can_send", { p_conversation: conv.id, p_template: p.data.template_id ?? null });
  const check = chk as { ok: boolean; reason?: string } | null;
  if (!check?.ok) return NextResponse.json({ error: check?.reason ?? "Envio não permitido." }, { status: 422 });
  let payload: object, text: string;
  if (p.data.template_id) {
    const { data: t } = await supabase.from("wa_templates").select("name, language, body").eq("id", p.data.template_id).single();
    if (!t) return NextResponse.json({ error: "Template não encontrado." }, { status: 404 });
    if (p.data.params.length < templateVars(t.body)) return NextResponse.json({ error: `Preencha as ${templateVars(t.body)} variáveis do template.` }, { status: 400 });
    payload = templatePayload(conv.phone_digits, t.name, t.language, p.data.params); text = renderTemplate(t.body, p.data.params);
  } else { payload = textPayload(conv.phone_digits, p.data.text!); text = p.data.text!; }
  const r = await sendMessage(payload);
  const { error } = await supabase.rpc("wa_record_outbound", { p_conversation: conv.id, p_body: text, p_template: p.data.template_id ?? null,
    p_wamid: r.ok ? r.wamid : null, p_status: r.ok ? "enviada" : "falhou", p_error: r.ok ? null : r.error });
  if (error) console.error("[whatsapp] record", error.message);
  return r.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: r.error }, { status: r.status });
}
