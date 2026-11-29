import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { formatBRL, formatMonthLabel, todayISO, toNumber } from "@/lib/format";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Kpi, SectionTitle } from "@/modules/central/kpi";
import { BudgetTable, type BudgetRow } from "@/modules/financeiro/ui/budget-table";

export const metadata: Metadata = { title: "Planejamento financeiro" };
const GROUPS = ["deducao", "despesa_variavel", "despesa_fixa", "despesa_operacional", "despesa_financeira", "custo_mercadoria", "investimento", "retirada_socios"];

export default async function PlanningPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const s = await getSession();
  const { mes } = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(mes ?? "") ? mes! : todayISO().slice(0, 7);
  const [y, m] = month.split("-").map(Number);
  const first = `${month}-01`, end = new Date(Date.UTC(y!, m!, 0)).toISOString().slice(0, 10);
  const prev3 = new Date(Date.UTC(y!, m! - 4, 1)).toISOString().slice(0, 10);
  const shift = (n: number) => new Date(Date.UTC(y!, m! - 1 + n, 1)).toISOString().slice(0, 7);
  const supabase = await createClient();
  const [cats, budgets, entries, goal, dre] = await Promise.all([
    supabase.from("financial_categories").select("id, name, dre_group").eq("org_id", s.org.id).eq("kind", "pagar").eq("active", true).order("name"),
    supabase.from("financial_budgets").select("category_id, amount").eq("org_id", s.org.id).eq("month", first),
    supabase.from("financial_entries").select("category_id, amount, competence_date").eq("org_id", s.org.id).eq("kind", "pagar").neq("status", "cancelado")
      .is("renegotiation_id", null).is("debt_id", null).gte("competence_date", prev3).lte("competence_date", end).limit(20000),
    supabase.from("sales_goals").select("amount").eq("org_id", s.org.id).eq("month", first).is("unit_id", null).maybeSingle(),
    can(s.permissions, "financeiro.dre") ? supabase.rpc("dre_period", { p_org: s.org.id, p_unit: null, p_start: prev3, p_end: new Date(Date.UTC(y!, m! - 1, 0)).toISOString().slice(0, 10), p_regime: "competencia" }) : Promise.resolve({ data: null }),
  ]);
  const rows: BudgetRow[] = (cats.data ?? []).filter((c) => GROUPS.includes(c.dre_group)).map((c) => {
    const es = (entries.data ?? []).filter((e) => e.category_id === c.id);
    return { category_id: c.id, name: c.name, dre_group: c.dre_group,
      budget: (() => { const b = budgets.data?.find((x) => x.category_id === c.id); return b ? Number(b.amount) : null; })(),
      realized: es.filter((e) => e.competence_date >= first).reduce((a, e) => a + Number(e.amount), 0),
      avg3: es.filter((e) => e.competence_date < first).reduce((a, e) => a + Number(e.amount), 0) / 3 };
  });
  const d = dre.data as Record<string, number> | null;
  const mcPct = d && toNumber(d.receita_liquida) > 0 ? toNumber(d.margem_contribuicao) / toNumber(d.receita_bruta) : null;
  const fixedBudget = rows.filter((r) => ["despesa_fixa", "despesa_operacional", "despesa_financeira"].includes(r.dre_group)).reduce((a, r) => a + (r.budget ?? 0), 0);
  const goalAmount = goal.data ? Number(goal.data.amount) : null;

  return (
    <div>
      <div className="mb-3 flex items-center gap-3 text-sm">
        <Link href={`?mes=${shift(-1)}`} className="underline">‹ Anterior</Link>
        <span className="font-medium">{formatMonthLabel(first, "long")}</span>
        <Link href={`?mes=${shift(1)}`} className="underline">Próximo ›</Link>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Meta de faturamento" value={goalAmount ? formatBRL(goalAmount) : "—"} hint={goalAmount ? undefined : "cadastre em Configurações › Metas"} href="/configuracoes/metas" />
        <Kpi label="Margem de contribuição (3 meses)" value={mcPct === null ? "—" : `${(mcPct * 100).toFixed(1).replace(".", ",")}%`} hint="sobre a receita bruta, competência" />
        <Kpi label="Despesas fixas orçadas" value={formatBRL(fixedBudget)} />
        <Kpi label="Resultado esperado" value={goalAmount && mcPct !== null ? formatBRL(goalAmount * mcPct - fixedBudget) : "—"}
          hint="meta × margem de contribuição − fixas orçadas" tone={goalAmount && mcPct !== null && goalAmount * mcPct - fixedBudget < 0 ? "danger" : undefined} />
      </div>
      {goalAmount && mcPct !== null && fixedBudget > 0 && (
        <p className="mt-2 text-[13px] text-muted">Ponto de equilíbrio com o orçamento atual: <strong className="text-foreground">{formatBRL(fixedBudget / mcPct)}</strong> de faturamento no mês.</p>
      )}
      <SectionTitle>Orçamento por categoria</SectionTitle>
      <BudgetTable month={first} rows={rows} canEdit={can(s.permissions, "financeiro", "edit")} />
      <Card className="mt-4"><CardHeader><div><CardTitle>Como usar</CardTitle><CardDescription>O orçamento alimenta o alerta de “despesa acima do orçamento” na Visão financeira.</CardDescription></div></CardHeader>
        <CardContent className="text-[13px] text-muted">O realizado considera a competência (mês a que a despesa pertence), pago ou não. Use a média dos 3 meses como ponto de partida e corte onde a margem não sustenta. Compras de mercadoria têm orçamento próprio: é o seu limite de compras do mês (open-to-buy simplificado).</CardContent></Card>
    </div>
  );
}
