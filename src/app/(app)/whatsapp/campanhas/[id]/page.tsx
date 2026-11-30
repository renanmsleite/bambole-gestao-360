import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { AUTO_SEGMENTS } from "@/lib/crm";
import { CAMPAIGN_KINDS, CAMPAIGN_STATUS } from "@/lib/whatsapp";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CampaignActions, RecipientRow } from "@/modules/whatsapp/ui/campaigns";

export const metadata: Metadata = { title: "Campanha de WhatsApp" };

export default async function WaCampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await getSession();
  const supabase = await createClient();
  const { data: c } = await supabase.from("wa_campaigns").select("*, wa_templates(name, body)").eq("id", id).eq("org_id", s.org.id).maybeSingle();
  if (!c) notFound();
  const { data: rec } = await supabase.from("wa_campaign_recipients").select("status, customers(id, name, phone)").eq("campaign_id", id).limit(2000);
  const a = c.audience as { auto?: string | null; segment_id?: string | null; min_days?: number | null };
  const { data: seg } = a.segment_id ? await supabase.from("crm_segments").select("name").eq("id", a.segment_id).single() : { data: null };
  const rows = (rec ?? []) as unknown as { status: string; customers: { id: string; name: string; phone: string | null } }[];
  const tpl = c.wa_templates as { name: string; body: string } | null;
  const active = ["aprovada", "em_execucao"].includes(c.status);
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><Link href="/whatsapp/campanhas" className="text-[12px] text-muted hover:underline">← Campanhas</Link>
          <h2 className="flex items-center gap-2 text-lg font-semibold">{c.name} <Badge variant={CAMPAIGN_STATUS[c.status]?.v}>{CAMPAIGN_STATUS[c.status]?.l}</Badge></h2>
          <p className="text-[13px] text-muted">{CAMPAIGN_KINDS[c.kind]} · público: {[a.auto && AUTO_SEGMENTS[a.auto]?.l, seg?.name, a.min_days && `sem comprar há ${a.min_days}+ dias`].filter(Boolean).join(" + ") || "todos os clientes"}{c.approved_at ? ` · aprovada em ${formatDateTime(c.approved_at)}` : ""}</p></div>
        <CampaignActions id={id} status={c.status} canCreate={can(s.permissions, "whatsapp.campanhas", "create")} canApprove={can(s.permissions, "whatsapp.campanhas", "edit")} hasRecipients={rows.length > 0} />
      </div>
      <div className="grid gap-3 lg:grid-cols-[380px_1fr]">
        <Card><CardHeader><CardTitle>Mensagem</CardTitle></CardHeader><CardContent className="grid gap-2 pt-2 text-[13px]">
          {c.message_text && <div><p className="text-[12px] font-medium text-muted">Envio manual</p><p className="whitespace-pre-wrap rounded-md bg-surface-2 p-2">{c.message_text}</p></div>}
          {tpl && <div><p className="text-[12px] font-medium text-muted">Template pela API: {tpl.name}</p><p className="whitespace-pre-wrap rounded-md bg-surface-2 p-2">{tpl.body}</p></div>}
          <p className="text-[12px] text-muted">{c.excluded_no_consent ? `${c.excluded_no_consent} cliente(s) do segmento ficaram fora por não terem consentimento ou telefone válido.` : ""} Clientes que respondem “SAIR” passam a ter recusa registrada e não entram em campanhas futuras.</p>
        </CardContent></Card>
        <Card><CardHeader><CardTitle>Público ({rows.length}) · {rows.filter((r) => r.status.startsWith("enviado")).length} enviados</CardTitle></CardHeader>
          <CardContent className="pt-2">{rows.length === 0 ? <p className="text-[13px] text-muted">Monte o público para ver quem tem consentimento.</p> : (
            <ul className="max-h-[60vh] divide-y divide-border overflow-y-auto">{rows.sort((x, y) => x.customers.name.localeCompare(y.customers.name, "pt-BR")).map((r) =>
              <RecipientRow key={r.customers.id} campaignId={id} customer={r.customers} phone={r.customers.phone} text={c.message_text ?? tpl?.body ?? ""} status={r.status} active={active && can(s.permissions, "whatsapp", "create")} />)}</ul>)}
            {!active && rows.length > 0 && <p className="mt-2 text-[12px] text-muted">Os envios ficam liberados depois da aprovação.</p>}
          </CardContent></Card>
      </div>
    </div>
  );
}
