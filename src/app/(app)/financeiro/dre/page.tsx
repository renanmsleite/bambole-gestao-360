import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { formatBRL, formatMonthLabel, todayISO, toNumber } from "@/lib/format";
import { DRE_LINES, DRE_MEMO, type DreMonth } from "@/lib/finance/dre";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { TwoSeriesBars } from "@/modules/financeiro/ui/charts";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "DRE gerencial" };

export default async function DrePage({ searchParams }: { searchParams: Promise<{ ano?: string; regime?: string }> }) {
  const s = await getSession();
  if (!can(s.permissions, "financeiro.dre")) return <EmptyState title="Sem acesso ao DRE" />;
  const sp = await searchParams;
  const today = todayISO();
  const year = /^\d{4}$/.test(sp.ano ?? "") ? Number(sp.ano) : Number(today.slice(0, 4));
  const regime = sp.regime === "caixa" ? "caixa" : "competencia";
  const lastMonth = year === Number(today.slice(0, 4)) ? today.slice(0, 7) + "-01" : `${year}-12-01`;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_dre", { p_org: s.org.id, p_unit: s.unitId, p_from_month: `${year}-01-01`, p_to_month: lastMonth, p_regime: regime });
  if (error || !data) return <EmptyState title="Não foi possível calcular o DRE" description={error?.message} />;
  const months = (data as { months: DreMonth[]; total: DreMonth }).months;
  const total = (data as { total: DreMonth }).total;
  const rl = toNumber(total.receita_liquida);
  const q = (o: Record<string, string>) => `?${new URLSearchParams({ ano: String(year), regime, ...o }).toString()}`;
  const exp = (fmt: string) => `/api/financeiro/relatorio?tipo=dre&formato=${fmt}&ano=${year}&regime=${regime}`;
  const coverage = total.cmv_cobertura === null ? null : toNumber(total.cmv_cobertura);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Link href={q({ ano: String(year - 1) })} className="underline">‹ {year - 1}</Link>
          <span className="text-base font-semibold">{year}</span>
          <Link href={q({ ano: String(year + 1) })} className="underline">{year + 1} ›</Link>
          <div className="ml-3 inline-flex rounded-md border border-border-strong p-0.5" role="tablist" aria-label="Regime">
            {(["competencia", "caixa"] as const).map((r) => (
              <Link key={r} href={q({ regime: r })} role="tab" aria-selected={regime === r}
                className={cn("rounded px-3 py-1 text-[13px]", regime === r ? "bg-primary text-primary-foreground" : "text-muted hover:text-foreground")}>
                {r === "competencia" ? "Competência" : "Caixa"}
              </Link>
            ))}
          </div>
        </div>
        {can(s.permissions, "financeiro", "export") && (
          <div className="flex gap-2">
            <Button asChild variant="outline" size="sm"><a href={exp("xlsx")}><Download />Excel</a></Button>
            <Button asChild variant="outline" size="sm"><a href={exp("csv")}><Download />CSV</a></Button>
          </div>
        )}
      </div>

      <p className="mb-3 max-w-4xl text-[13px] text-muted">
        {regime === "competencia"
          ? "Competência: receitas pela data da venda e despesas pelo mês a que pertencem, pagas ou não. O custo é o das mercadorias efetivamente vendidas (não as compras do período). Parcelas de empréstimos entram só pelos juros."
          : "Caixa: somente o que entrou e saiu, pela data do pagamento. Cartão entra quando a operadora deposita. A linha de custo mostra as compras de mercadoria pagas no mês, que não equivalem ao custo das vendas."}
      </p>
      {regime === "competencia" && coverage !== null && coverage < 80 && (
        <p className="mb-3 rounded-md border border-warning/30 bg-warning/6 px-3 py-2 text-[13px] text-warning">Só {coverage.toLocaleString("pt-BR")}% do valor vendido no período tem custo informado. O CMV está subestimado e o lucro, superestimado.</p>
      )}
      {toNumber(total.sem_categoria) > 0 && (
        <p className="mb-3 rounded-md border border-info/30 bg-info/6 px-3 py-2 text-[13px] text-info">{formatBRL(total.sem_categoria)} em despesas sem categoria foram tratados como despesa fixa. <Link href="/financeiro/contas-a-pagar?status=todos" className="underline">Categorize os lançamentos</Link>.</p>
      )}

      <div className="overflow-x-auto rounded-lg border border-border bg-surface">
        <table className="w-full text-[13px]">
          <thead className="bg-surface-2/60 text-left text-[12px] text-muted">
            <tr><th className="sticky left-0 bg-surface-2 px-3 py-2.5 font-medium">Linha</th>
              {months.map((m) => <th key={m.month} className="px-3 py-2.5 text-right font-medium">{formatMonthLabel(String(m.month))}</th>)}
              <th className="px-3 py-2.5 text-right font-semibold text-foreground">{year}</th><th className="px-3 py-2.5 text-right font-medium">% RL</th></tr>
          </thead>
          <tbody className="divide-y divide-border">
            {DRE_LINES.map((l) => {
              const v = toNumber(total[l.key]);
              const isTotal = l.kind === "total";
              return (
                <tr key={l.key} className={cn(isTotal && "bg-surface-2/30 font-semibold", l.kind === "sub" && "text-subtle")}>
                  <td className="sticky left-0 whitespace-pre bg-surface px-3 py-2">{regime === "caixa" && l.caixaLabel ? l.caixaLabel : l.label}</td>
                  {months.map((m) => {
                    const x = toNumber(m[l.key]);
                    return <td key={String(m.month)} className={cn("px-3 py-2 text-right tabular", isTotal && x < 0 && "text-danger")}>{x === 0 ? "—" : formatBRL(l.kind === "minus" ? -x : x)}</td>;
                  })}
                  <td className={cn("px-3 py-2 text-right tabular", isTotal && v < 0 && "text-danger")}>{formatBRL(l.kind === "minus" ? -v : v)}</td>
                  <td className="px-3 py-2 text-right tabular text-muted">{rl !== 0 ? `${((v / rl) * 100).toFixed(1).replace(".", ",")}%` : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[1fr_380px]">
        <Card>
          <CardHeader><div><CardTitle>Receita líquida x resultado líquido</CardTitle><CardDescription>{regime === "competencia" ? "Competência" : "Caixa"} · {year}</CardDescription></div></CardHeader>
          <CardContent><TwoSeriesBars data={months.map((m) => ({ month: String(m.month), rl: toNumber(m.receita_liquida), res: toNumber(m.resultado_liquido) }))}
            a={{ key: "rl", label: "Receita líquida", color: "var(--chart-2)" }} b={{ key: "res", label: "Resultado líquido", color: "var(--chart-1)" }} /></CardContent>
        </Card>
        <Card className="h-fit">
          <CardHeader><div><CardTitle>Fora do resultado</CardTitle><CardDescription>Movimentos que afetam o caixa mas não são receita nem despesa</CardDescription></div></CardHeader>
          <CardContent className="pt-2">
            <ul className="divide-y divide-border text-sm">
              {DRE_MEMO.filter((x) => regime === "competencia" || x.key !== "compras_mercadoria").map((x) => (
                <li key={x.key} className="flex justify-between gap-3 py-2"><span className="text-muted">{x.label}</span><span className="tabular">{formatBRL(total.fora_do_resultado[x.key])}</span></li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
