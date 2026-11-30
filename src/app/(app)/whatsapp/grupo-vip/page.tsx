import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatDateTime, todayISO } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { VipMaterials } from "@/modules/marketing/ui/vip";
import { CopyButton } from "@/modules/whatsapp/ui/copy-button";

export const metadata: Metadata = { title: "Grupo VIP" };

export default async function WaVipPage() {
  const s = await getSession();
  if (!can(s.permissions, "marketing")) return <EmptyState title="O Grupo VIP é planejado no Marketing Studio" description="Peça acesso ao Marketing para ver o calendário e as mensagens aprovadas." />;
  const supabase = await createClient();
  const today = todayISO();
  const [ready, plan, snap] = await Promise.all([
    supabase.from("vip_messages").select("id, title, planned_at, kind, content, offer_valid_until, status").eq("org_id", s.org.id).eq("status", "aprovado").order("planned_at").limit(30),
    supabase.from("vip_messages").select("id, title, planned_at, status").eq("org_id", s.org.id).in("status", ["rascunho", "em_aprovacao", "reprovado"]).gte("planned_at", today).order("planned_at").limit(20),
    supabase.from("vip_group_snapshots").select("day, members").eq("org_id", s.org.id).order("day", { ascending: false }).limit(1),
  ]);
  return (
    <div className="grid gap-3">
      <p className="rounded-md border border-border bg-surface-2 px-3 py-2 text-[13px]">A API oficial do WhatsApp Business não é usada para administrar grupos nem para enviar mensagens a eles. O Grupo VIP é planejado e aprovado no <Link href="/marketing/grupo-vip" className="underline">Marketing Studio</Link> (ofertas, calendário, materiais, métricas e estratégias). A publicação no grupo é manual: copie o texto, baixe os materiais, poste pelo WhatsApp e marque como enviada no Marketing.
        {snap.data?.[0] ? ` Último registro: ${snap.data[0].members} membros em ${formatDate(snap.data[0].day)}.` : ""}</p>
      <Card><CardHeader><div><CardTitle>Prontas para publicar ({(ready.data ?? []).length})</CardTitle><CardDescription>Mensagens aprovadas, em ordem de data. Oferta vencida não pode ser publicada.</CardDescription></div></CardHeader>
        <CardContent className="pt-2">{(ready.data ?? []).length === 0 ? <p className="text-[13px] text-muted">Nenhuma mensagem aprovada aguardando publicação.</p> : (
          <ul className="divide-y divide-border">{ready.data!.map((m) => { const expired = m.offer_valid_until && m.offer_valid_until < today; return (
            <li key={m.id} className="grid gap-2 py-3 text-[13px]">
              <div className="flex flex-wrap items-center gap-2"><span className="w-36 tabular text-[12px] text-muted">{formatDateTime(m.planned_at)}</span><span className="flex-1 font-medium">{m.title}</span>
                {m.offer_valid_until && <Badge variant={expired ? "danger" : "outline"}>{expired ? "oferta vencida" : `oferta até ${formatDate(m.offer_valid_until)}`}</Badge>}
                <VipMaterials orgId={s.org.id} id={m.id} canEdit={false} />{!expired && <CopyButton text={m.content} />}</div>
              <p className="whitespace-pre-wrap rounded-md bg-surface-2 p-2">{m.content}</p>
            </li>); })}</ul>)}
          <p className="mt-2 text-[12px] text-muted">Depois de postar, marque como enviada e registre membros, cliques, respostas e pedidos em <Link href="/marketing/grupo-vip" className="underline">Marketing › Grupo VIP</Link>.</p></CardContent></Card>
      {(plan.data ?? []).length > 0 && <Card><CardHeader><CardTitle>Em preparação</CardTitle></CardHeader><CardContent className="pt-2">
        <ul className="divide-y divide-border">{plan.data!.map((m) => <li key={m.id} className="flex justify-between py-1.5 text-[13px]"><span>{formatDateTime(m.planned_at)} · {m.title}</span><span className="text-muted">{m.status.replace("_", " ")}</span></li>)}</ul></CardContent></Card>}
    </div>
  );
}
