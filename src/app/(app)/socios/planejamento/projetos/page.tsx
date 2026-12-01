import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, formatDate } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePartner } from "@/modules/socios/access";
import { PROJECT_STATUS } from "@/modules/socios/fields";
import { DeleteButton, SocForm } from "@/modules/socios/ui/controls";

export const metadata: Metadata = { title: "Projetos de crescimento e expansão" };

export default async function ProjectsPage() {
  const s = await requirePartner();
  const supabase = await createClient();
  const [projects, stages, sims] = await Promise.all([
    supabase.from("growth_projects").select("id, title, kind, description, stage_id, investment_estimate, expected_monthly_revenue, expected_margin_pct, start_on, due_on, status, simulation_id").eq("org_id", s.org.id).order("status").order("due_on", { nullsFirst: false }),
    supabase.from("growth_stages").select("id, name, revenue_target").eq("org_id", s.org.id).order("position"),
    supabase.from("expansion_simulations").select("id, title").eq("org_id", s.org.id).order("created_at", { ascending: false }),
  ]);
  const stageOpts = (stages.data ?? []).map((x) => [x.id, `${x.name} · ${formatBRL(x.revenue_target)}`] as [string, string]);
  const simOpts = (sims.data ?? []).map((x) => [x.id, x.title] as [string, string]);
  const stageName = new Map(stageOpts), simName = new Map(simOpts);
  const rows = projects.data ?? [];
  const opts = { stages: stageOpts, simulations: simOpts };
  const section = (kind: string, title: string, hint: string) => { const list = rows.filter((p) => p.kind === kind); return (
    <Card><CardHeader><CardTitle>{title}</CardTitle><SocForm kind="project" opts={opts} defaults={{ kind, status: "ideia" }} label={`Novo projeto de ${kind === "crescimento" ? "crescimento" : "expansão"}`} /></CardHeader>
      <CardContent className="pt-1 text-[13px]">
        {list.length === 0 ? <p className="text-muted">{hint}</p> : (
          <table className="w-full"><thead><tr className="text-left text-[12px] text-muted"><th className="py-1 font-normal">Projeto</th><th className="font-normal">Situação</th><th className="text-right font-normal">Investimento</th><th className="text-right font-normal">Faturamento/mês esperado</th><th className="font-normal">Prazo</th><th className="font-normal">Etapa / simulação</th><th /></tr></thead>
            <tbody>{list.map((p) => <tr key={p.id} className="border-t border-border"><td className="py-1.5">{p.title}{p.description && <span className="block max-w-80 truncate text-[11px] text-muted">{p.description}</span>}</td>
              <td><Badge variant={p.status === "concluido" ? "success" : p.status === "em_andamento" ? "info" : "outline"}>{PROJECT_STATUS[p.status]}</Badge></td>
              <td className="text-right tabular">{p.investment_estimate !== null ? formatBRL(p.investment_estimate) : "—"}</td>
              <td className="text-right tabular">{p.expected_monthly_revenue !== null ? formatBRL(p.expected_monthly_revenue) : "—"}{p.expected_margin_pct !== null && <span className="block text-[11px] text-muted">margem {Number(p.expected_margin_pct).toLocaleString("pt-BR")}%</span>}</td>
              <td>{p.due_on ? formatDate(p.due_on) : "—"}</td>
              <td className="text-[12px]">{p.stage_id ? stageName.get(p.stage_id) : ""}{p.simulation_id && <Link href={`/socios/expansao/${p.simulation_id}`} className="block underline">{simName.get(p.simulation_id)}</Link>}</td>
              <td className="whitespace-nowrap text-right"><SocForm kind="project" edit row={p} opts={opts} /><DeleteButton kind="project" id={p.id} what="o projeto" /></td></tr>)}</tbody></table>)}
      </CardContent></Card>); };
  return (
    <div className="grid gap-3">
      {section("crescimento", "Projetos de crescimento", "Iniciativas para vender mais com a estrutura atual: mix, e-commerce, CRM, marketing, novos canais.")}
      {section("expansao", "Planejamento de expansão", "Ampliação, nova unidade, novas frentes de negócio. Apoie cada projeto em uma simulação de cenários em Expansão.")}
    </div>
  );
}
