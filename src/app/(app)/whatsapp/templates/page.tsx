import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { TEMPLATE_CATEGORY, TEMPLATE_STATUS } from "@/lib/whatsapp";
import { waConfig } from "@/lib/whatsapp/cloud";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EditTemplate, NewTemplate, SyncTemplates, TemplateStatus } from "@/modules/whatsapp/ui/manage";

export const metadata: Metadata = { title: "Templates de WhatsApp" };

export default async function TemplatesPage() {
  const s = await getSession();
  const supabase = await createClient();
  const { data } = await supabase.from("wa_templates").select("*").eq("org_id", s.org.id).order("name");
  const canConfig = can(s.permissions, "whatsapp.config", "edit");
  const c = waConfig();
  return (
    <Card><CardHeader><div><CardTitle>Templates (modelos de mensagem)</CardTitle>
      <CardDescription>Obrigatórios para falar com o cliente fora da janela de 24 horas. Crie aqui, envie o mesmo texto para aprovação no Gerenciador do WhatsApp (Meta) e marque o resultado. Template de marketing só vai para quem consentiu; aprovado não pode ser editado.</CardDescription></div>
      <div className="flex gap-2">{canConfig && c.ready && c.orgId === s.org.id && <SyncTemplates />}{canConfig && <NewTemplate />}</div></CardHeader>
      <CardContent className="pt-2">{(data ?? []).length === 0 ? <p className="text-[13px] text-muted">Nenhum template. Sugestões para começar: agradecimento pós-compra (utilidade), pedido pronto para retirada (utilidade) e novidades no seu tamanho (marketing).</p> : (
        <ul className="divide-y divide-border">{data!.map((t) => <li key={t.id} className="grid gap-1 py-3 text-[13px]">
          <div className="flex flex-wrap items-center gap-2"><span className="flex-1 font-mono font-medium">{t.name}</span><span className="text-[12px] text-muted">{TEMPLATE_CATEGORY[t.category]?.split(" (")[0]} · {t.language}</span>
            <Badge variant={TEMPLATE_STATUS[t.status]?.v}>{TEMPLATE_STATUS[t.status]?.l}</Badge>{canConfig && t.status !== "aprovado" && <EditTemplate row={t} />}<TemplateStatus id={t.id} status={t.status} canConfig={canConfig} /></div>
          {t.header_text && <p className="font-medium">{t.header_text}</p>}<p className="whitespace-pre-wrap text-muted">{t.body}</p>{t.footer_text && <p className="text-[12px] text-subtle">{t.footer_text}</p>}
          <p className="text-[11px] text-subtle">{t.meta_template_id ? `ID Meta ${t.meta_template_id}` : ""}{t.approved_at ? ` · aprovado em ${formatDateTime(t.approved_at)}` : ""}{t.rejection_reason ? ` · motivo: ${t.rejection_reason}` : ""}</p>
        </li>)}</ul>)}</CardContent></Card>
  );
}
