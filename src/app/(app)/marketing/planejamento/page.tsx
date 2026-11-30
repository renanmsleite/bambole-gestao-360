import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, formatDate, todayISO, toNumber } from "@/lib/format";
import { datesInRange, RELEVANCE_LABEL, SEASONALITY } from "@/lib/marketing/calendar";
import { STAGE_LABEL } from "@/lib/marketing/formats";
import type { MarketingRadar } from "@/lib/marketing/radar";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { PlanButtons } from "@/modules/marketing/ui/plans";

export const metadata: Metadata = { title: "Planejamento de marketing" };
const PERIOD = { mes: "Mensal", trimestre: "Trimestral", ano: "Anual" } as Record<string, string>;
const STATUS = { rascunho: "Rascunho", aprovado: "Aprovado", em_execucao: "Em execução", concluido: "Concluído" } as Record<string, string>;
const end = (t: string, s: string) => { const d = new Date(Date.parse(s + "T12:00:00Z")); d.setUTCMonth(d.getUTCMonth() + (t === "mes" ? 1 : t === "trimestre" ? 3 : 12)); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };

export default async function PlansPage({ searchParams }: { searchParams: Promise<{ plano?: string }> }) {
  const s = await getSession();
  const { plano } = await searchParams;
  const supabase = await createClient();
  const today = todayISO();
  const [{ data: plans }, org] = await Promise.all([
    supabase.from("marketing_plans").select("*").eq("org_id", s.org.id).order("period_start", { ascending: false }),
    supabase.from("organizations").select("store_anniversary").eq("id", s.org.id).single(),
  ]);
  const list = plans ?? [];
  const sel = list.find((p) => p.id === plano) ?? list.find((p) => p.period_start <= today && end(p.period_type, p.period_start) >= today) ?? list[0];
  const canEdit = can(s.permissions, "marketing", "edit"), canCreate = can(s.permissions, "marketing", "create");
  if (!sel) {
    return (<div>
      <div className="mb-3 flex justify-end"><PlanButtons canEdit={canEdit} canCreate={canCreate} /></div>
      <EmptyState title="Nenhum planejamento ainda" description="Crie um plano mensal, trimestral ou anual. O sistema cruza com datas comerciais, coleções, metas, estoque e verba." />
    </div>);
  }
  const from = sel.period_start, to = end(sel.period_type, sel.period_start);
  const [camps, goals, cols, radar] = await Promise.all([
    supabase.from("campaigns").select("id, name, stage, starts_on, ends_on, budget, revenue_goal, plan_id").eq("org_id", s.org.id).lte("starts_on", to).or(`ends_on.gte.${from},ends_on.is.null`).order("starts_on"),
    can(s.permissions, "comercial") ? supabase.from("commercial_goals").select("period_start, amount").eq("org_id", s.org.id).eq("period_type", "mes").eq("dimension", "geral").is("unit_id", null).gte("period_start", from).lte("period_start", to) : Promise.resolve({ data: null }),
    can(s.permissions, "compras") ? supabase.from("collections").select("name, launch_date, buy_start, budget, status").eq("org_id", s.org.id).neq("status", "cancelada").gte("launch_date", from).lte("launch_date", to) : Promise.resolve({ data: null }),
    supabase.rpc("get_marketing_radar", { p_org: s.org.id }),
  ]);
  const campaigns = (camps.data ?? []).filter((c) => c.stage !== "cancelada");
  const committed = campaigns.reduce((a, c) => a + toNumber(c.budget), 0);
  const goalSum = goals.data ? goals.data.reduce((a, g) => a + Number(g.amount), 0) : null;
  const r = radar.data as MarketingRadar | null;
  const dates = datesInRange(from, to, org.data?.store_anniversary);
  const months = new Set<number>(); for (let d = new Date(Date.parse(from + "T12:00:00Z")); d.toISOString().slice(0, 10) <= to; d.setUTCMonth(d.getUTCMonth() + 1)) months.add(d.getUTCMonth() + 1);
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1">{list.slice(0, 8).map((p) => (
          <Link key={p.id} href={`?plano=${p.id}`} className={cn("rounded-md border px-3 py-1.5 text-[13px]", p.id === sel.id ? "border-primary bg-primary/10 font-medium" : "border-border text-muted hover:bg-surface-2")}>{p.title}</Link>))}</div>
        <PlanButtons canEdit={canEdit} canCreate={canCreate} />
      </div>
      <div className="grid gap-3 lg:grid-cols-[1fr_360px]">
        <Card><CardHeader><div><CardTitle>{sel.title}</CardTitle><CardDescription>{PERIOD[sel.period_type]} · {formatDate(from)} a {formatDate(to)} · {STATUS[sel.status]}</CardDescription></div>
          <PlanButtons plan={{ ...sel, budget: sel.budget === null ? "" : Number(sel.budget), revenue_goal: sel.revenue_goal === null ? "" : Number(sel.revenue_goal) }} canEdit={canEdit} canCreate={false} /></CardHeader>
          <CardContent className="grid gap-3 pt-2 text-sm">
            <div><p className="text-[12px] text-muted">Objetivos</p><p className="whitespace-pre-wrap">{sel.objectives || "—"}</p></div>
            <div><p className="text-[12px] text-muted">Estratégia</p><p className="whitespace-pre-wrap">{sel.strategy || "—"}</p></div>
          </CardContent></Card>
        <div className="grid content-start gap-3">
          <div className="rounded-lg border border-border bg-surface p-4"><p className="text-[12px] text-muted">Orçamento de marketing</p>
            <p className="mt-1 text-lg font-semibold tabular">{sel.budget !== null ? formatBRL(sel.budget) : "Não definido"}</p>
            <p className={cn("text-[12px]", sel.budget !== null && committed > Number(sel.budget) ? "text-danger" : "text-subtle")}>comprometido em campanhas {formatBRL(committed)}{sel.budget !== null ? ` · saldo ${formatBRL(Number(sel.budget) - committed)}` : ""}</p></div>
          <div className="rounded-lg border border-border bg-surface p-4"><p className="text-[12px] text-muted">Meta de faturamento do período</p>
            <p className="mt-1 text-lg font-semibold tabular">{sel.revenue_goal !== null ? formatBRL(sel.revenue_goal) : goalSum ? formatBRL(goalSum) : "Sem meta"}</p>
            <p className="text-[12px] text-subtle">{sel.revenue_goal !== null ? "definida no plano" : goalSum ? "soma das metas mensais do Comercial" : goals.data === null ? "sem acesso ao Comercial" : "cadastre em Comercial › Metas"}</p>
            {sel.budget !== null && (sel.revenue_goal ?? goalSum) ? <p className="mt-1 text-[12px] text-muted">Marketing = {((Number(sel.budget) / Number(sel.revenue_goal ?? goalSum)) * 100).toFixed(1).replace(".", ",")}% da meta</p> : null}</div>
          <div className="rounded-lg border border-border bg-surface p-4 text-[13px]"><p className="mb-1 text-[12px] text-muted">Estoque</p>
            {r?.estoque_disponivel === null || r?.estoque_disponivel === undefined ? "Sem acesso ao estoque." : !r.estoque_disponivel ? "Estoque não cadastrado: promoções de produto ficam sem base." :
              r.marcas_paradas?.length ? <>Parado há {r.stale_days}+ dias: {r.marcas_paradas.slice(0, 5).map((b) => `${b.marca} ${formatBRL(b.valor_custo)}`).join(", ")}.</> : "Nenhuma marca com estoque parado relevante."}</div>
        </div>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Card><CardHeader><div><CardTitle>Calendário comercial do período</CardTitle><CardDescription>Datas do varejo infantil com início recomendado de preparo</CardDescription></div></CardHeader>
          <CardContent className="pt-2">
            {dates.length === 0 ? <p className="text-[13px] text-muted">Nenhuma data relevante no período.</p> : (
              <ul className="divide-y divide-border">{dates.map((d) => {
                const covered = campaigns.some((c) => c.starts_on <= (d.end ?? d.date) && (c.ends_on ?? c.starts_on) >= d.prepStart);
                return (
                  <li key={d.name + d.date} className="py-2 text-[13px]">
                    <div className="flex items-center gap-2"><span className="w-24 tabular text-muted">{formatDate(d.date)}</span><span className="flex-1 font-medium">{d.name}</span>
                      <Badge variant={d.relevance === "muito_alta" ? "warning" : "outline"}>{RELEVANCE_LABEL[d.relevance]}</Badge>{covered ? <Badge variant="success">Com campanha</Badge> : <Badge variant="outline">Sem campanha</Badge>}</div>
                    <p className="mt-0.5 pl-[6.5rem] text-[12px] text-muted">Preparar desde {formatDate(d.prepStart)}. {d.note}</p>
                  </li>);
              })}</ul>
            )}
            <div className="mt-3 border-t border-border pt-2 text-[12px] text-muted">{SEASONALITY.filter((x) => x.months.some((mm) => months.has(mm))).map((x) => <p key={x.text}>Sazonalidade: {x.text}</p>)}</div>
          </CardContent></Card>
        <Card><CardHeader><div><CardTitle>Campanhas no período</CardTitle><CardDescription>{campaigns.length} campanha(s)</CardDescription></div></CardHeader>
          <CardContent className="pt-2">
            {campaigns.length === 0 ? <p className="text-[13px] text-muted">Nenhuma campanha no período.</p> : (
              <ul className="divide-y divide-border">{campaigns.map((c) => (
                <li key={c.id} className="flex items-center gap-2 py-2 text-[13px]"><Link href={`/marketing/campanhas/${c.id}`} className="flex-1 hover:underline">{c.name}</Link>
                  <span className="tabular text-muted">{formatDate(c.starts_on)}</span><Badge variant="outline">{STAGE_LABEL[c.stage]}</Badge><span className="w-24 text-right tabular">{c.budget !== null ? formatBRL(c.budget) : "—"}</span></li>))}</ul>
            )}
            {cols.data && cols.data.length > 0 && <div className="mt-3 border-t border-border pt-2 text-[13px]"><p className="mb-1 text-[12px] text-muted">Lançamentos de coleção</p>
              {cols.data.map((c) => <p key={c.name}>{formatDate(c.launch_date)} · {c.name}</p>)}</div>}
          </CardContent></Card>
      </div>
    </div>
  );
}
