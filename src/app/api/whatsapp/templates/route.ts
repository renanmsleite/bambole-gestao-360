import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { listTemplates, mapTemplateStatus, waConfig } from "@/lib/whatsapp/cloud";

export const runtime = "nodejs";

/** Sincroniza o status dos templates com a Meta (somente leitura na Meta; atualiza os cadastrados aqui pelo nome e idioma). */
export async function POST() {
  const s = await getSession();
  if (!can(s.permissions, "whatsapp.config", "edit")) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  const c = waConfig();
  if (!c.ready || c.orgId !== s.org.id) return NextResponse.json({ error: "API oficial não configurada." }, { status: 503 });
  const r = await listTemplates();
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  const supabase = await createClient();
  const { data: local } = await supabase.from("wa_templates").select("id, name, language, status").eq("org_id", s.org.id);
  let updated = 0;
  for (const t of local ?? []) {
    const m = r.data.find((x) => x.name === t.name && x.language === t.language);
    const st = m ? mapTemplateStatus(m.status) : null;
    if (!m || !st || st === t.status) continue;
    const { error } = await supabase.from("wa_templates").update({ status: st, meta_template_id: m.id, rejection_reason: m.rejected_reason && m.rejected_reason !== "NONE" ? m.rejected_reason : null }).eq("id", t.id);
    if (!error) updated++;
  }
  return NextResponse.json({ ok: true, updated, meta: r.data.length, sem_cadastro: r.data.filter((m) => !(local ?? []).some((t) => t.name === m.name && t.language === m.language)).map((m) => m.name) });
}
