import type { Metadata } from "next";
import { Download } from "lucide-react";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { resolvePeriod } from "@/lib/period";
import { formatDate, todayISO } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Relatórios financeiros" };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await getSession();
  if (!can(s.permissions, "financeiro", "export")) return <EmptyState title="Sem permissão para exportar relatórios" />;
  const sp = await searchParams;
  const today = todayISO();
  const p = resolvePeriod(sp, today);
  const year = today.slice(0, 4);
  const reports = [
    { t: "Contas a pagar em aberto", d: "Todos os títulos pendentes e parciais, com valor atualizado.", q: "tipo=pagar&status=em_aberto", show: true },
    { t: "Contas a pagar pagas no período", d: `Vencimentos de ${formatDate(p.from)} a ${formatDate(p.to)}, status paga.`, q: `tipo=pagar&status=paga&de=${p.from}&ate=${p.to}`, show: true },
    { t: "Contas a receber em aberto", d: "Inclui recebíveis de cartão e crediário.", q: "tipo=receber&status=em_aberto", show: true },
    { t: "Fluxo de caixa realizado", d: `Entradas e saídas efetivas de ${formatDate(p.from)} a ${formatDate(p.to)}, com encargos e conta.`, q: `tipo=fluxo&de=${p.from}&ate=${p.to}`, show: true },
    { t: `DRE ${year} · competência`, d: "Mês a mês, com movimentos fora do resultado.", q: `tipo=dre&ano=${year}&regime=competencia`, show: can(s.permissions, "financeiro.dre") },
    { t: `DRE ${year} · caixa`, d: "Mês a mês pelo regime de caixa.", q: `tipo=dre&ano=${year}&regime=caixa`, show: can(s.permissions, "financeiro.dre") },
    { t: "Endividamento", d: "Dívidas, saldo devedor, parcelas e atrasos.", q: "tipo=endividamento", show: can(s.permissions, "financeiro.endividamento") },
  ].filter((r) => r.show);
  return (
    <div>
      <p className="mb-4 text-[13px] text-muted">Os relatórios de período usam o seletor do topo ({p.label.toLowerCase()}). Excel sai formatado em R$; CSV usa “;” e abre direto no Excel em português. Toda exportação respeita suas permissões.</p>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {reports.map((r) => (
          <Card key={r.t}>
            <CardHeader><div><CardTitle>{r.t}</CardTitle><CardDescription>{r.d}</CardDescription></div></CardHeader>
            <CardContent className="flex gap-2 pt-2">
              <Button asChild size="sm"><a href={`/api/financeiro/relatorio?${r.q}&formato=xlsx`}><Download />Excel</a></Button>
              <Button asChild size="sm" variant="outline"><a href={`/api/financeiro/relatorio?${r.q}&formato=csv`}>CSV</a></Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
