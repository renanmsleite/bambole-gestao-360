import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, formatDate } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { avgGrowth, bottleneck, monthsToTarget, stageChecks, stageProgress, type Current, type Stage } from "@/lib/partners/growth";
import { requirePartner } from "@/modules/socios/access";
import { DeleteButton, SocForm } from "@/modules/socios/ui/controls";

export const metadata: Metadata = { title: "Plano de crescimento" };
const fmt = (v: number | null, unit: string) => v === null ? "—" : unit === "moeda" ? formatBRL(v) : unit === "percentual" ? `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : v.toLocaleString("pt-BR");
type Growth = { meses: { mes: string; faturamento: number; margem_operacional: number | null }[]; media_3m: number;
  atual: { margem_operacional: number | null; estoque_custo: number; capital_de_giro: number; atendimentos_mes: number; equipe: number; marketing_mes: number; mes_referencia: string } };

export default async function GrowthPage() {
  const s = await requirePartner();
  const supabase = await createClient();
  const [g, st] = await Promise.all([
    supabase.rpc("get_growth_status", { p_org: s.org.id }),
    supabase.from("growth_stages").select("id, position, name, revenue_target, margin_target_pct, stock_target, working_capital_target, capacity_target, team_target, marketing_target, reached_on, notes").eq("org_id", s.org.id).order("position"),
  ]);
  const growth = g.data as Growth | null;
  if (!growth) return <EmptyState title="Não foi possível calcular a jornada" description={g.error?.message ?? "Tente novamente."} />;
  const stages = (st.data ?? []).map((x) => ({ ...x, revenue_target: Number(x.revenue_target) })) as Stage[];
  const cur: Current = { faturamento: Number(growth.media_3m), margem_operacional: growth.atual.margem_operacional === null ? null : Number(growth.atual.margem_operacional),
    estoque_custo: Number(growth.atual.estoque_custo), capital_de_giro: Number(growth.atual.capital_de_giro), atendimentos_mes: Number(growth.atual.atendimentos_mes),
    equipe: Number(growth.atual.equipe), marketing_mes: Number(growth.atual.marketing_mes) };
  const growthPct = avgGrowth(growth.meses.map((m) => Number(m.faturamento)));
  const next = stages.find((x) => x.revenue_target > cur.faturamento);
  const nextPos = stages.length ? Math.max(...stages.map((x) => x.position)) + 1 : 1;
  return (
    <div className="grid gap-3">
      <Card><CardContent className="grid gap-2 py-4 text-[13px] sm:grid-cols-4">
        <div><p className="text-[12px] text-muted">Faturamento médio (3 últimos meses fechados)</p><p className="text-lg font-semibold tabular">{formatBRL(cur.faturamento)}</p></div>
        <div><p className="text-[12px] text-muted">Crescimento médio mensal (6 meses)</p><p className="text-lg font-semibold tabular">{growthPct === null ? "—" : `${growthPct.toLocaleString("pt-BR")}%`}</p></div>
        <div><p className="text-[12px] text-muted">Próxima etapa</p><p className="text-lg font-semibold">{next ? `${next.name} · ${formatBRL(next.revenue_target)}` : "Todas alcançadas"}</p></div>
        <div><p className="text-[12px] text-muted">No ritmo atual chega em</p><p className="text-lg font-semibold">{next ? (() => { const m = growthPct === null ? null : monthsToTarget(cur.faturamento, next.revenue_target, growthPct); return m === null ? "sem crescimento para projetar" : `${m} ${m === 1 ? "mês" : "meses"}`; })() : "—"}</p></div>
        <p className="text-[11px] text-muted sm:col-span-4">Retrato atual: margem, atendimentos e marketing de {growth.atual.mes_referencia.slice(5, 7)}/{growth.atual.mes_referencia.slice(0, 4)}; estoque, capital de giro e equipe de hoje. Atendimentos = vendas da loja + pedidos online + conversas de WhatsApp do mês. Marketing = títulos nas categorias de marketing.</p>
      </CardContent></Card>
      <div className="flex justify-end"><SocForm kind="stage" defaults={{ position: nextPos, name: `Etapa ${nextPos}` }} /></div>
      {stages.map((x) => {
        const checks = stageChecks(x, cur), prog = stageProgress(checks), b = bottleneck(checks);
        const reached = x.reached_on !== null || checks[0]!.ok === true;
        return (
          <Card key={x.id}><CardHeader><CardTitle>{x.name} · {formatBRL(x.revenue_target)}/mês</CardTitle>
            <div className="flex items-center gap-1">{x.reached_on ? <Badge variant="success">Alcançada em {formatDate(x.reached_on)}</Badge> : reached ? <Badge variant="success">Faturamento atingido</Badge> : next?.id === x.id ? <Badge variant="info">Próxima</Badge> : null}
              <SocForm kind="stage" edit row={x} /><DeleteButton kind="stage" id={x.id} what="a etapa" /></div></CardHeader>
            <CardContent className="pt-1 text-[13px]">
              <div className="mb-2 flex items-center gap-2"><div className="h-1.5 flex-1 rounded-full bg-surface-2"><div className={`h-1.5 rounded-full ${prog >= 100 ? "bg-success" : "bg-primary"}`} style={{ width: `${prog}%` }} /></div><span className="tabular text-[11px]">{prog}% das metas da etapa</span></div>
              <table className="w-full"><thead><tr className="text-left text-[12px] text-muted"><th className="py-1 font-normal">Dimensão</th><th className="text-right font-normal">Meta</th><th className="text-right font-normal">Atual</th><th className="text-right font-normal">%</th></tr></thead>
                <tbody>{checks.map((c) => <tr key={c.key} className="border-t border-border"><td className="py-1">{c.label}</td><td className="text-right tabular">{c.target === null ? <span className="text-muted">sem meta</span> : fmt(c.target, c.unit)}</td>
                  <td className={`text-right tabular ${c.ok === false ? "text-danger" : c.ok ? "text-success" : ""}`}>{fmt(c.actual, c.unit)}</td><td className="text-right tabular text-[12px]">{c.pct === null ? "" : `${c.pct.toLocaleString("pt-BR")}%`}</td></tr>)}</tbody></table>
              {b && !reached && <p className="mt-2 text-[12px] text-warning">Gargalo para esta etapa: {b.label.toLowerCase()} ({b.pct?.toLocaleString("pt-BR")}% da meta).</p>}
              {checks.slice(1).every((c) => c.target === null) && <p className="mt-2 text-[12px] text-muted">Defina as metas de rentabilidade, estoque, capital de giro, capacidade, equipe e marketing desta etapa para saber se a estrutura acompanha o faturamento.</p>}
              {x.notes && <p className="mt-2 whitespace-pre-line text-[12px] text-muted">{x.notes}</p>}
            </CardContent></Card>);
      })}
    </div>
  );
}
