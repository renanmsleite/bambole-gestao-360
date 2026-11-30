import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { AUTO_SEGMENTS } from "@/lib/crm";
import { CAMPAIGN_KINDS, CAMPAIGN_STATUS } from "@/lib/whatsapp";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NewWaCampaign } from "@/modules/whatsapp/ui/campaigns";

export const metadata: Metadata = { title: "Campanhas de WhatsApp" };

export default async function WaCampaignsPage() {
  const s = await getSession();
  const supabase = await createClient();
  const [camps, tpls, segs, mk] = await Promise.all([
    supabase.from("wa_campaigns").select("id, name, kind, status, created_at, excluded_no_consent, wa_campaign_recipients(status)").eq("org_id", s.org.id).order("created_at", { ascending: false }).limit(100),
    supabase.from("wa_templates").select("id, name").eq("org_id", s.org.id).eq("status", "aprovado").eq("category", "marketing").order("name"),
    supabase.from("crm_segments").select("id, name").eq("org_id", s.org.id).order("name"),
    supabase.from("campaigns").select("id, name").eq("org_id", s.org.id).in("stage", ["planejamento", "producao", "aprovacao", "agendada", "em_andamento"]).order("starts_on", { ascending: false }).limit(50),
  ]);
  return (
    <Card><CardHeader><div><CardTitle>Campanhas de reativação e relacionamento</CardTitle>
      <CardDescription>Público montado pelos segmentos do CRM e filtrado no banco: só entram clientes com consentimento atual para WhatsApp. Precisa de aprovação. Os envios são feitos por pessoas: manualmente, cliente a cliente, ou pela API com template de marketing aprovado.</CardDescription></div>
      {can(s.permissions, "whatsapp.campanhas", "create") && <NewWaCampaign templates={tpls.data ?? []} segments={segs.data ?? []} autos={Object.entries(AUTO_SEGMENTS).map(([k, v]) => [k, v.l])} campaigns={mk.data ?? []} />}</CardHeader>
      <CardContent className="pt-2">{(camps.data ?? []).length === 0 ? <p className="text-[13px] text-muted">Nenhuma campanha.</p> : (
        <ul className="divide-y divide-border">{camps.data!.map((c) => { const r = (c.wa_campaign_recipients ?? []) as { status: string }[]; return (
          <li key={c.id} className="flex flex-wrap items-center gap-3 py-2 text-[13px]">
            <Link href={`/whatsapp/campanhas/${c.id}`} className="flex-1 font-medium hover:underline">{c.name}<span className="block text-[12px] font-normal text-muted">{CAMPAIGN_KINDS[c.kind]} · {formatDateTime(c.created_at)}</span></Link>
            <span className="text-[12px] text-muted">{r.length} no público · {r.filter((x) => x.status.startsWith("enviado")).length} enviados · {r.filter((x) => x.status === "respondeu").length} responderam</span>
            <Badge variant={CAMPAIGN_STATUS[c.status]?.v}>{CAMPAIGN_STATUS[c.status]?.l}</Badge></li>); })}</ul>)}</CardContent></Card>
  );
}
