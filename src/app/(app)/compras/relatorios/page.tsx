import type { Metadata } from "next";
import { Download } from "lucide-react";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { resolvePeriod } from "@/lib/period";
import { formatDate, todayISO } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Relatórios de compras" };

export default async function PurchasingReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await getSession();
  if (!can(s.permissions, "compras", "export")) return <EmptyState title="Sem permissão para exportar relatórios" />;
  const p = resolvePeriod(await searchParams, todayISO());
  const per = `de=${p.from}&ate=${p.to}`, lbl = `${formatDate(p.from)} a ${formatDate(p.to)}`;
  const reports = [
    { t: "Pedidos de compra", d: `Pedidos emitidos de ${lbl}, com status, frete, desconto e prazos.`, q: `tipo=pedidos&${per}`, show: true },
    { t: "Itens por tamanho e marca", d: `Grade comprada de ${lbl}, com custo líquido, preço de venda e markup.`, q: `tipo=itens&${per}`, show: true },
    { t: "Indicadores por fornecedor", d: `Comprado, vendido, margem, giro, prazo médio e rentabilidade de ${lbl}. Indicadores sem dados saem marcados.`, q: `tipo=fornecedores&${per}`, show: true },
    { t: "Entregas", d: `Recebimentos de ${lbl}, com atraso e divergências de nota.`, q: `tipo=entregas&${per}`, show: true },
    { t: "Obrigações com fornecedores", d: "Todas as contas a pagar em aberto de fornecedores, com o pedido de origem.", q: "tipo=obrigacoes", show: can(s.permissions, "financeiro") },
  ].filter((r) => r.show);
  return (
    <div>
      <p className="mb-4 text-[13px] text-muted">Os relatórios de período usam o seletor do topo ({p.label.toLowerCase()}). Excel sai formatado em R$; CSV usa “;”. Toda exportação respeita suas permissões.</p>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {reports.map((r) => (
          <Card key={r.t}>
            <CardHeader><div><CardTitle>{r.t}</CardTitle><CardDescription>{r.d}</CardDescription></div></CardHeader>
            <CardContent className="flex gap-2 pt-2">
              <Button asChild size="sm"><a href={`/api/compras/relatorio?${r.q}&formato=xlsx`}><Download />Excel</a></Button>
              <Button asChild size="sm" variant="outline"><a href={`/api/compras/relatorio?${r.q}&formato=csv`}>CSV</a></Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
