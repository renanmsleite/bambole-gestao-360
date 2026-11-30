import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Info } from "lucide-react";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, formatDate, todayISO } from "@/lib/format";
import { PIECE_KINDS, PIECE_STATUS, STAGE_LABEL } from "@/lib/marketing/formats";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AttachmentsDialog, MEDIA_TYPES } from "@/modules/financeiro/ui/attachments-dialog";
import { loadMkOptions, opts } from "@/modules/marketing/queries";
import { CampaignHeaderActions, CampaignLinks, CampaignResultsForm, CampaignTasks, StudioLink } from "@/modules/marketing/ui/campaign-detail";

export const metadata: Metadata = { title: "Campanha" };
const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));

function Stat({ label, value, reason, hint }: { label: string; value: string | null; reason?: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-border bg-surface p-3">
      <p className="text-[12px] text-muted">{label}</p>
      {value === null ? <p className="mt-1 flex gap-1 text-[12px] text-subtle"><Info className="mt-0.5 size-3.5 shrink-0" />Indisponível{reason ? `: ${reason}` : ""}</p>
        : <p className="mt-1 text-lg font-semibold tabular">{value}</p>}
      {hint && value !== null && <p className="text-[11px] text-subtle">{hint}</p>}
    </div>
  );
}

export default async function CampaignDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const s = await getSession();
  const supabase = await createClient();
  const { data: c } = await supabase.from("campaigns").select("*").eq("id", id).eq("org_id", s.org.id).maybeSingle();
  if (!c) notFound();
  const today = todayISO();
  const [o, brands, prods, tasks, pieces, results, ads, partners] = await Promise.all([
    loadMkOptions(s.org.id),
    supabase.from("campaign_brands").select("brand_id").eq("campaign_id", id),
    supabase.from("campaign_products").select("product_id, promo_price").eq("campaign_id", id),
    supabase.from("campaign_tasks").select("id, kind, title, format, due_date, assignee_name, status, notes").eq("campaign_id", id).order("due_date", { nullsFirst: false }),
    supabase.from("creative_pieces").select("id, kind, title, status, created_at").eq("campaign_id", id).order("created_at", { ascending: false }),
    supabase.rpc("get_campaign_results", { p_campaign: id }),
    supabase.from("ad_campaigns").select("id, name, platform, status").eq("campaign_id", id),
    supabase.from("influencer_partnerships").select("id, kind, status, fee, barter_value, influencers(name, instagram)").eq("campaign_id", id),
  ]);
  const r = (results.data ?? {}) as Record<string, unknown> & { indisponivel?: Record<string, string> };
  const canEdit = can(s.permissions, "marketing", "edit"), canApprove = can(s.permissions, "marketing.aprovacao", "edit");
  const ended = (c.ends_on ?? c.starts_on) < today;
  const goal = n(c.revenue_goal), fat = n(r.faturamento);
  return (
    <div>
      <Link href="/marketing/campanhas" className="mb-3 inline-flex items-center gap-1 text-[13px] text-muted hover:text-foreground"><ArrowLeft className="size-3.5" />Campanhas</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{c.name}</h2>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
            <span>{formatDate(c.starts_on)}{c.ends_on ? ` a ${formatDate(c.ends_on)}` : ""}</span>
            <Badge variant="outline">{STAGE_LABEL[c.stage]}</Badge>
            <Badge variant={c.approval_status === "aprovada" ? "success" : c.approval_status === "reprovada" ? "danger" : "outline"}>{c.approval_status === "aprovada" ? "Aprovada" : c.approval_status === "reprovada" ? "Reprovada" : "Aguardando aprovação"}</Badge>
            {ended && c.commercial_conditions && <Badge variant="warning">Condições encerradas</Badge>}
          </p>
          {c.approval_status === "reprovada" && c.approval_notes && <p className="mt-2 text-[13px] text-danger">Motivo da reprovação: {c.approval_notes}</p>}
        </div>
        <CampaignHeaderActions c={{ ...c, budget: c.budget === null ? "" : Number(c.budget), revenue_goal: c.revenue_goal === null ? "" : Number(c.revenue_goal), max_discount_pct: c.max_discount_pct === null ? "" : Number(c.max_discount_pct) }}
          canEdit={canEdit} canApprove={canApprove} plans={opts(o.plans)} channels={opts(o.channels)} />
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-[1fr_380px]">
        <Card><CardHeader><CardTitle>Briefing</CardTitle></CardHeader>
          <CardContent className="grid gap-3 pt-2 text-sm sm:grid-cols-2">
            {[["Objetivo", c.objective], ["Público-alvo", c.audience], ["Condições comerciais", c.commercial_conditions ? `${c.commercial_conditions}${ended ? " (encerradas: não usar mais)" : ""}` : null],
              ["Desconto máximo", c.max_discount_pct !== null ? `${String(c.max_discount_pct).replace(".", ",")}%` : null], ["Investimento previsto", c.budget !== null ? formatBRL(c.budget) : null],
              ["Meta de faturamento", goal !== null ? formatBRL(goal) : null], ["Responsáveis", c.owner_names], ["Planejamento", o.plans.find((p) => p.id === c.plan_id)?.title],
              ["Observações", c.notes]].map(([l, v]) => <div key={l as string}><p className="text-[12px] text-muted">{l}</p><p className="whitespace-pre-wrap">{v || "—"}</p></div>)}
            <div className="sm:col-span-2"><CampaignLinks id={id} brands={opts(o.brands)} products={o.products} selectedBrands={(brands.data ?? []).map((b) => b.brand_id)}
              selectedProducts={(prods.data ?? []).map((p) => ({ product_id: p.product_id, promo_price: n(p.promo_price) }))} canEdit={canEdit} /></div>
          </CardContent></Card>
        <Card><CardHeader><div><CardTitle>Resultados</CardTitle><CardDescription>Vendas marcadas com esta campanha no Comercial</CardDescription></div></CardHeader>
          <CardContent className="grid grid-cols-2 gap-2 pt-2">
            <Stat label="Faturamento atribuído" value={fat === null ? null : formatBRL(fat)} reason={r.indisponivel?.vendas} hint={goal && fat !== null ? `${((fat / goal) * 100).toFixed(0)}% da meta` : undefined} />
            <Stat label="Vendas" value={r.vendas === null || r.vendas === undefined ? null : String(r.vendas)} reason={r.indisponivel?.vendas} hint={n(r.ticket) ? `ticket ${formatBRL(r.ticket)}` : undefined} />
            <Stat label="Margem de contribuição" value={n(r.margem_contribuicao) === null ? null : formatBRL(r.margem_contribuicao)} reason={r.indisponivel?.margem} />
            <Stat label="Investimento considerado" value={formatBRL(r.investimento_considerado ?? 0)} hint={`tráfego ${formatBRL(r.gasto_trafego ?? 0)} · influenciadoras ${formatBRL(r.custo_influenciadoras ?? 0)}`} />
            <Stat label="ROAS" value={n(r.roas) === null ? null : String(n(r.roas)!.toFixed(2)).replace(".", ",")} reason="sem investimento ou vendas" />
            <Stat label="Resultado após marketing" value={n(r.resultado_apos_marketing) === null ? null : formatBRL(r.resultado_apos_marketing)} reason={r.indisponivel?.margem} hint="margem − investimento" />
          </CardContent></Card>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Card><CardHeader><CardTitle>Cronograma e materiais</CardTitle></CardHeader>
          <CardContent className="pt-2"><CampaignTasks campaignId={id} rows={tasks.data ?? []} canEdit={canEdit} today={today} /></CardContent></Card>
        <Card><CardHeader><div><CardTitle>Copys, roteiros e peças</CardTitle><CardDescription>Criadas no estúdio e vinculadas a esta campanha</CardDescription></div>{can(s.permissions, "marketing", "create") && <StudioLink campaignId={id} />}</CardHeader>
          <CardContent className="pt-2">
            {(pieces.data ?? []).length === 0 ? <p className="text-[13px] text-muted">Nenhuma peça ainda.</p> : (
              <ul className="divide-y divide-border">{(pieces.data ?? []).map((p) => (
                <li key={p.id} className="flex items-center gap-2 py-2 text-[13px]"><Link href={`/marketing/estudio?peca=${p.id}`} className="flex-1 hover:underline">{p.title}</Link>
                  <span className="text-[12px] text-muted">{PIECE_KINDS[p.kind as keyof typeof PIECE_KINDS]?.label}</span><Badge variant={PIECE_STATUS[p.status]?.v}>{PIECE_STATUS[p.status]?.l}</Badge></li>))}</ul>
            )}
          </CardContent></Card>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Card><CardHeader><div><CardTitle>Artes e arquivos</CardTitle><CardDescription>Artes finais, fotos e vídeos da campanha (armazenamento privado). A plataforma não gera imagens.</CardDescription></div></CardHeader>
          <CardContent className="p-0"><AttachmentsDialog orgId={s.org.id} entryId={id} entityType="campaign" canEdit={can(s.permissions, "marketing", "create")} extraTypes={MEDIA_TYPES} maxMb={20}
            categories={[["arte", "Arte"], ["foto", "Foto"], ["video", "Vídeo"], ["documento", "Documento"]]} /></CardContent></Card>
        <Card><CardHeader><CardTitle>Mídia e parcerias</CardTitle></CardHeader>
          <CardContent className="grid gap-3 pt-2 text-[13px]">
            <div><p className="mb-1 font-medium">Tráfego pago</p>{(ads.data ?? []).length === 0 ? <p className="text-muted">Nenhuma campanha de anúncios vinculada.</p>
              : <ul>{(ads.data ?? []).map((a) => <li key={a.id}><Link href="/marketing/trafego" className="hover:underline">{a.name}</Link> <span className="text-muted">· {a.platform} · {a.status}</span></li>)}</ul>}</div>
            <div><p className="mb-1 font-medium">Influenciadoras</p>{(partners.data ?? []).length === 0 ? <p className="text-muted">Nenhuma parceria vinculada.</p>
              : <ul>{(partners.data ?? []).map((p) => { const inf = (Array.isArray(p.influencers) ? p.influencers[0] : p.influencers) as { name: string; instagram: string | null } | null;
                  return <li key={p.id}><Link href="/marketing/influenciadoras" className="hover:underline">{inf?.name}</Link> <span className="text-muted">· {p.kind} · {p.status} · {formatBRL(Number(p.fee) + Number(p.barter_value))}</span></li>; })}</ul>}</div>
          </CardContent></Card>
      </div>

      <Card className="mt-3"><CardHeader><div><CardTitle>Análise da campanha</CardTitle><CardDescription>Ao concluir a análise a campanha passa para “Analisada”.</CardDescription></div></CardHeader>
        <CardContent className="pt-2"><CampaignResultsForm id={id} notes={c.results_notes} canEdit={canEdit} stage={c.stage} /></CardContent></Card>
    </div>
  );
}
