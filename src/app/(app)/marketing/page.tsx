import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, formatDate, formatDateTime, todayISO, toNumber } from "@/lib/format";
import { datesInRange, RELEVANCE_LABEL } from "@/lib/marketing/calendar";
import { buildWeeklySuggestions, type MarketingRadar } from "@/lib/marketing/radar";
import { CHANNELS, POST_STATUS, STAGE_LABEL } from "@/lib/marketing/formats";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Kpi, SectionTitle } from "@/modules/central/kpi";
import { AiWeeklySuggestions } from "@/modules/marketing/ui/ai-suggestions";

export const metadata: Metadata = { title: "Marketing Studio" };
type Overview = {
  today: string; campanhas_por_estagio: Record<string, number>; campanhas_ativas: { id: string; name: string; starts_on: string; ends_on: string | null; stage: string; revenue_goal: number | null }[];
  aprovacoes_pendentes: { campanhas: number; pecas: number; posts: number; vip: number }; posts_semana: { planejados: number; publicados: number; sem_aprovacao: number };
  investimento_mes: { trafego: number; influenciadoras: number; verba_campanhas: number }; receita_atribuida_mes: number | null; faturamento_mes: number | null;
  trafego_mes: { gasto: number; receita: number | null }; vip: { membros: number | null; membros_30d_antes: number | null; ultimo_envio: string | null; enviadas_30d: number };
  influenciadoras: { parcerias_ativas: number; entregas_atrasadas: number; entregas_semana: number }; proximos_posts: { id: string; title: string; channel: string; status: string; scheduled_at: string }[]; pecas_mes: number;
};
const PRI = { 1: { l: "Agora", v: "danger" }, 2: { l: "Esta semana", v: "warning" }, 3: { l: "Planejar", v: "outline" } } as const;

export default async function MarketingDashboard() {
  const s = await getSession();
  const supabase = await createClient();
  const today = todayISO();
  const [ov, rad, last, org] = await Promise.all([
    supabase.rpc("get_marketing_overview", { p_org: s.org.id }), supabase.rpc("get_marketing_radar", { p_org: s.org.id }),
    supabase.from("marketing_suggestions").select("content, created_at").eq("org_id", s.org.id).eq("source", "ia").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("organizations").select("store_anniversary").eq("id", s.org.id).single(),
  ]);
  if (ov.error || !ov.data) return <EmptyState title="Não foi possível carregar o marketing" description="Tente novamente em instantes." />;
  const o = ov.data as Overview, r = rad.data as MarketingRadar | null;
  const mc = r?.meta?.margem_pct === null || r?.meta?.margem_pct === undefined ? null : Number(r.meta.margem_pct);
  const sugg = r ? buildWeeklySuggestions(r, mc) : [];
  const pend = o.aprovacoes_pendentes, pendTotal = pend.campanhas + pend.pecas + pend.posts + pend.vip;
  const invest = toNumber(o.investimento_mes.trafego) + toNumber(o.investimento_mes.influenciadoras);
  const in60 = new Date(Date.parse(today + "T12:00:00Z") + 60 * 864e5).toISOString().slice(0, 10);
  const dates = datesInRange(today, in60, org.data?.store_anniversary).filter((d) => (d.end ?? d.date) >= today).slice(0, 6);
  return (
    <div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Campanhas no ar ou agendadas" value={String(o.campanhas_ativas.length)} hint={`${o.campanhas_por_estagio.producao ?? 0} em produção · ${o.campanhas_por_estagio.planejamento ?? 0} em planejamento`} href="/marketing/campanhas" />
        <Kpi label="Aguardando aprovação" value={String(pendTotal)} hint={`${pend.campanhas} campanhas · ${pend.pecas} peças · ${pend.posts} posts · ${pend.vip} VIP`} tone={pendTotal ? "warning" : undefined} />
        <Kpi label="Conteúdos da semana" value={`${o.posts_semana.publicados}/${o.posts_semana.planejados}`} hint={o.posts_semana.sem_aprovacao ? `${o.posts_semana.sem_aprovacao} dos próximos 7 dias ainda sem aprovação` : "publicados / planejados"} href="/marketing/calendario" />
        <Kpi label="Investimento do mês" value={formatBRL(invest)} hint={`tráfego ${formatBRL(o.investimento_mes.trafego)} · influenciadoras ${formatBRL(o.investimento_mes.influenciadoras)}`} />
        <Kpi label="Vendas atribuídas a campanhas (mês)" value={o.receita_atribuida_mes === null ? "—" : formatBRL(o.receita_atribuida_mes)}
          hint={o.faturamento_mes ? `${((toNumber(o.receita_atribuida_mes) / toNumber(o.faturamento_mes)) * 100).toFixed(0)}% do faturamento` : o.receita_atribuida_mes === null ? "sem acesso a vendas" : "marque a campanha nas vendas"} />
        <Kpi label="Tráfego: receita ÷ gasto (mês)" value={toNumber(o.trafego_mes.gasto) > 0 && o.trafego_mes.receita !== null ? (toNumber(o.trafego_mes.receita) / toNumber(o.trafego_mes.gasto)).toFixed(2).replace(".", ",") : "—"}
          hint={mc ? `equilíbrio com margem de ${mc.toFixed(0)}%: ${(100 / mc).toFixed(2).replace(".", ",")}` : "margem indisponível"} href="/marketing/trafego" />
        <Kpi label="Grupo VIP" value={o.vip.membros !== null ? `${o.vip.membros} membros` : "—"} hint={o.vip.ultimo_envio ? `último envio ${formatDateTime(o.vip.ultimo_envio)}` : "nenhum envio registrado"} href="/marketing/grupo-vip" />
        <Kpi label="Influenciadoras" value={`${o.influenciadoras.parcerias_ativas} parceria(s) ativa(s)`} hint={o.influenciadoras.entregas_atrasadas ? `${o.influenciadoras.entregas_atrasadas} entrega(s) atrasada(s)` : `${o.influenciadoras.entregas_semana} entrega(s) nesta semana`}
          tone={o.influenciadoras.entregas_atrasadas ? "danger" : undefined} href="/marketing/influenciadoras" />
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[1fr_400px]">
        <Card><CardHeader><div><CardTitle>Radar da semana</CardTitle><CardDescription>Regras sobre estoque, margem, desconto máximo, público, meta, caixa e calendário. Recalculado a cada visita.</CardDescription></div></CardHeader>
          <CardContent className="pt-2">
            {sugg.length === 0 ? <p className="text-[13px] text-muted">Nada urgente pelas regras atuais.</p> : (
              <ul className="space-y-3">{sugg.map((x) => (
                <li key={x.id} className="text-[13px]"><div className="flex items-center gap-2"><Badge variant={PRI[x.priority].v}>{PRI[x.priority].l}</Badge><span className="font-medium">{x.title}</span></div>
                  <p className="mt-0.5 text-muted">{x.detail}</p><p className="text-[11px] text-subtle">Base: {x.basis}</p></li>))}</ul>
            )}
          </CardContent></Card>
        <Card><CardHeader><div><CardTitle>Sugestões da IA</CardTitle><CardDescription>Campanhas, conteúdos e oportunidades a partir dos dados do radar. Nada é executado ou publicado.</CardDescription></div></CardHeader>
          <CardContent className="pt-2"><AiWeeklySuggestions last={last.data ?? null} canCreate={can(s.permissions, "marketing", "create")} /></CardContent></Card>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-3">
        <Card><CardHeader><CardTitle>Próximas datas comerciais</CardTitle></CardHeader>
          <CardContent className="pt-2">{dates.length === 0 ? <p className="text-[13px] text-muted">Nenhuma nos próximos 60 dias.</p> : (
            <ul className="divide-y divide-border">{dates.map((d) => <li key={d.name + d.date} className="flex items-center gap-2 py-2 text-[13px]"><span className="w-20 tabular text-muted">{formatDate(d.date)}</span>
              <span className="flex-1">{d.name}</span><Badge variant={d.relevance === "muito_alta" ? "warning" : "outline"}>{RELEVANCE_LABEL[d.relevance]}</Badge></li>)}</ul>)}</CardContent></Card>
        <Card><CardHeader><CardTitle>Campanhas no ar</CardTitle></CardHeader>
          <CardContent className="pt-2">{o.campanhas_ativas.length === 0 ? <p className="text-[13px] text-muted">Nenhuma campanha agendada ou no ar.</p> : (
            <ul className="divide-y divide-border">{o.campanhas_ativas.map((c) => <li key={c.id} className="flex items-center gap-2 py-2 text-[13px]"><Link href={`/marketing/campanhas/${c.id}`} className="flex-1 hover:underline">{c.name}</Link>
              <span className="text-muted">{c.ends_on ? `até ${formatDate(c.ends_on)}` : ""}</span><Badge variant="outline">{STAGE_LABEL[c.stage]}</Badge></li>)}</ul>)}</CardContent></Card>
        <Card><CardHeader><CardTitle>Próximos conteúdos</CardTitle></CardHeader>
          <CardContent className="pt-2">{o.proximos_posts.length === 0 ? <p className="text-[13px] text-muted">Nada planejado. <Link href="/marketing/calendario" className="underline">Abrir calendário</Link></p> : (
            <ul className="divide-y divide-border">{o.proximos_posts.map((p) => <li key={p.id} className="flex items-center gap-2 py-2 text-[13px]"><span className="w-28 tabular text-muted">{formatDateTime(p.scheduled_at)}</span>
              <span className="flex-1 truncate">{p.title} <span className="text-muted">· {CHANNELS[p.channel as keyof typeof CHANNELS]}</span></span><Badge variant={POST_STATUS[p.status]?.v}>{POST_STATUS[p.status]?.l}</Badge></li>)}</ul>)}</CardContent></Card>
      </div>
      <SectionTitle>Regras do estúdio</SectionTitle>
      <p className="text-[13px] text-muted">Nada é publicado ou enviado automaticamente. A IA escreve rascunhos; quem tem a permissão de aprovação aprova; a publicação é feita por uma pessoa e registrada aqui. Condições de campanhas encerradas nunca entram nos textos gerados. Imagens não são geradas pela plataforma: artes vêm do designer (briefing pronto no estúdio) ou de uma ferramenta de imagem integrada no futuro.</p>
    </div>
  );
}
