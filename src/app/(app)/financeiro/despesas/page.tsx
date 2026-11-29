import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { formatBRL, formatMonthLabel, todayISO } from "@/lib/format";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Kpi, SectionTitle } from "@/modules/central/kpi";
import { RankingBars } from "@/modules/central/charts";
import { NamedManager } from "@/modules/financeiro/ui/named-manager";
import { DRE_GROUP_LABEL } from "@/modules/financeiro/ui/status";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Despesas" };
const EXPENSE_GROUPS = ["deducao", "despesa_variavel", "despesa_fixa", "despesa_operacional", "despesa_financeira"];

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const s = await getSession();
  const { mes } = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(mes ?? "") ? mes! : todayISO().slice(0, 7);
  const [y, m] = month.split("-").map(Number);
  const months = [3, 2, 1, 0].map((k) => new Date(Date.UTC(y!, m! - 1 - k, 1)).toISOString().slice(0, 10));
  const end = new Date(Date.UTC(y!, m!, 0)).toISOString().slice(0, 10);
  const supabase = await createClient();
  const [{ data }, sup, cc] = await Promise.all([
    supabase.from("v_financial_entries").select("amount, competence_date, category_name, dre_group, cost_center_name, status")
      .eq("org_id", s.org.id).eq("kind", "pagar").gte("competence_date", months[0]!).lte("competence_date", end)
      .neq("status", "cancelado").is("renegotiation_id", null).is("debt_id", null).limit(20000),
    supabase.from("suppliers").select("id, name, active, document, phone, email").eq("org_id", s.org.id).order("name"),
    supabase.from("cost_centers").select("id, name, active").eq("org_id", s.org.id).order("name"),
  ]);
  const rows = (data ?? []).filter((r) => EXPENSE_GROUPS.includes(r.dre_group ?? "despesa_fixa") || r.dre_group === null);
  const mk = (d: string) => d.slice(0, 7) + "-01";
  const byCat = new Map<string, { group: string; values: Record<string, number> }>();
  const byCc = new Map<string, number>();
  for (const r of rows) {
    const k = r.category_name ?? "Sem categoria";
    const cur = byCat.get(k) ?? { group: r.dre_group ?? "despesa_fixa", values: {} as Record<string, number> };
    cur.values[mk(r.competence_date)] = (cur.values[mk(r.competence_date)] ?? 0) + Number(r.amount);
    byCat.set(k, cur);
    if (mk(r.competence_date) === months[3]) byCc.set(r.cost_center_name ?? "Sem centro de custo", (byCc.get(r.cost_center_name ?? "Sem centro de custo") ?? 0) + Number(r.amount));
  }
  const total = (mo: string) => [...byCat.values()].reduce((a, c) => a + (c.values[mo] ?? 0), 0);
  const cur = total(months[3]!), avg = (total(months[0]!) + total(months[1]!) + total(months[2]!)) / 3;
  const sorted = [...byCat.entries()].sort((a, b) => (b[1].values[months[3]!] ?? 0) - (a[1].values[months[3]!] ?? 0));
  const shift = (n: number) => new Date(Date.UTC(y!, m! - 1 + n, 1)).toISOString().slice(0, 7);
  const canEdit = can(s.permissions, "financeiro", "edit");

  return (
    <div>
      <div className="mb-3 flex items-center gap-3 text-sm">
        <Link href={`?mes=${shift(-1)}`} className="underline">‹ Anterior</Link>
        <span className="font-medium">{formatMonthLabel(months[3]!, "long")}</span>
        <Link href={`?mes=${shift(1)}`} className="underline">Próximo ›</Link>
        <span className="text-[12px] text-subtle">Regime de competência · exclui compras de mercadoria, investimentos, retiradas e principal de dívidas</span>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Despesas do mês" value={formatBRL(cur)} />
        <Kpi label="Média dos 3 meses anteriores" value={formatBRL(avg)} />
        <Kpi label="Variação" value={avg > 0 ? `${(((cur - avg) / avg) * 100).toFixed(1).replace(".", ",")}%` : "—"} tone={avg > 0 && cur > avg * 1.1 ? "danger" : undefined} />
        <Kpi label="Fixas no mês" value={formatBRL(sorted.filter(([, v]) => ["despesa_fixa", "despesa_operacional"].includes(v.group)).reduce((a, [, v]) => a + (v.values[months[3]!] ?? 0), 0))} />
      </div>

      <SectionTitle>Por categoria</SectionTitle>
      {sorted.length === 0 ? <EmptyState compact title="Nenhuma despesa no período" description="Despesas entram por Contas a pagar ou importação de planilha." /> : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-surface-2/60 text-left text-[12px] text-muted"><tr><th className="px-3 py-2.5 font-medium">Categoria</th><th className="px-3 py-2.5 font-medium">Grupo</th>
              {months.map((mo) => <th key={mo} className="px-3 py-2.5 text-right font-medium">{formatMonthLabel(mo)}</th>)}<th className="px-3 py-2.5 text-right font-medium">vs. média</th></tr></thead>
            <tbody className="divide-y divide-border bg-surface">
              {sorted.map(([name, v]) => {
                const a3 = ((v.values[months[0]!] ?? 0) + (v.values[months[1]!] ?? 0) + (v.values[months[2]!] ?? 0)) / 3, c = v.values[months[3]!] ?? 0;
                return (
                  <tr key={name}><td className="px-3 py-2.5 font-medium">{name}</td><td className="px-3 py-2.5 text-[12px] text-muted">{DRE_GROUP_LABEL[v.group] ?? v.group}</td>
                    {months.map((mo) => <td key={mo} className="px-3 py-2.5 text-right tabular">{v.values[mo] ? formatBRL(v.values[mo]) : "—"}</td>)}
                    <td className={cn("px-3 py-2.5 text-right tabular", a3 > 0 && c > a3 * 1.3 ? "text-danger" : "text-muted")}>{a3 > 0 ? `${(((c - a3) / a3) * 100).toFixed(0)}%` : "—"}</td></tr>
                );
              })}
              <tr className="bg-surface-2/40 font-semibold"><td className="px-3 py-2.5" colSpan={2}>Total</td>{months.map((mo) => <td key={mo} className="px-3 py-2.5 text-right tabular">{formatBRL(total(mo))}</td>)}<td /></tr>
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-6 grid gap-3 lg:grid-cols-3">
        <Card>
          <CardHeader><div><CardTitle>Por centro de custo</CardTitle><CardDescription>{formatMonthLabel(months[3]!, "long")}</CardDescription></div></CardHeader>
          <CardContent>{byCc.size === 0 ? <p className="text-[13px] text-muted">Sem despesas no mês.</p> : <RankingBars items={[...byCc.entries()].map(([name, total]) => ({ name, total }))} color="var(--chart-4)" />}</CardContent>
        </Card>
        <NamedManager table="suppliers" title="Fornecedores" description="Usados em contas a pagar, endividamento e, futuramente, Compras." items={sup.data ?? []} canEdit={canEdit} />
        <NamedManager table="cost_centers" title="Centros de custo" description="Separe despesas da loja, e-commerce, marketing e administrativo." items={cc.data ?? []} canEdit={canEdit} />
      </div>
    </div>
  );
}
