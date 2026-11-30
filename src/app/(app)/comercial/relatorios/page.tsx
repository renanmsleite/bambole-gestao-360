import type { Metadata } from "next";
import { Download } from "lucide-react";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { resolvePeriod } from "@/lib/period";
import { formatDate, todayISO } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Relatórios comerciais" };
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

export default async function CommercialReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await getSession();
  if (!can(s.permissions, "comercial", "export")) return <EmptyState title="Sem permissão para exportar relatórios" description="Peça a permissão de exportação do Comercial." />;
  const p = resolvePeriod(await searchParams);
  const today = todayISO(), t = Date.parse(today + "T12:00:00Z");
  const dow = (new Date(t).getUTCDay() + 6) % 7;
  const weekStart = iso(t - dow * 864e5), lastWeekStart = iso(t - (dow + 7) * 864e5), lastWeekEnd = iso(t - (dow + 1) * 864e5);
  const y = today.slice(0, 4);
  const reports = [
    { t: "Diário · hoje", d: `Fechamento de ${formatDate(today)}: vendas, ticket, peças, desconto, margem e conversão, mais canal, vendedor e marca.`, q: `tipo=periodo&escala=dia&de=${today}&ate=${today}` },
    { t: "Diário · período selecionado", d: `Uma linha por dia de ${formatDate(p.from)} a ${formatDate(p.to)}.`, q: `tipo=periodo&escala=dia&de=${p.from}&ate=${p.to}` },
    { t: "Semanal · esta semana", d: `De ${formatDate(weekStart)} até hoje.`, q: `tipo=periodo&escala=semana&de=${weekStart}&ate=${today}` },
    { t: "Semanal · semana passada", d: `De ${formatDate(lastWeekStart)} a ${formatDate(lastWeekEnd)}.`, q: `tipo=periodo&escala=semana&de=${lastWeekStart}&ate=${lastWeekEnd}` },
    { t: `Mensal · ${y}`, d: "Uma linha por mês do ano, com totais por canal, vendedor, marca e categoria.", q: `tipo=periodo&escala=mes&de=${y}-01-01&ate=${today}` },
    { t: "Vendas detalhadas", d: `Todas as vendas de ${formatDate(p.from)} a ${formatDate(p.to)}, inclusive canceladas.`, q: `tipo=vendas&de=${p.from}&ate=${p.to}` },
    { t: "Itens vendidos", d: `Uma linha por item, com marca, categoria, tamanho, custo e margem bruta, de ${formatDate(p.from)} a ${formatDate(p.to)}.`, q: `tipo=itens&de=${p.from}&ate=${p.to}` },
    { t: "Devoluções e trocas", d: `Registradas de ${formatDate(p.from)} a ${formatDate(p.to)}, com reembolsos e vales.`, q: `tipo=devolucoes&de=${p.from}&ate=${p.to}` },
  ];
  return (
    <div>
      <p className="mb-4 text-[13px] text-muted">Relatórios de período usam o seletor do topo ({p.label.toLowerCase()}). O Excel traz abas de resumo, canal, vendedor, marca, categoria e dia da semana; o CSV traz só a primeira aba. Indicadores sem base (margem sem custo, conversão sem fluxo) saem em branco, não como zero.</p>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {reports.map((r) => (
          <Card key={r.t}>
            <CardHeader><div><CardTitle>{r.t}</CardTitle><CardDescription>{r.d}</CardDescription></div></CardHeader>
            <CardContent className="flex gap-2 pt-2">
              <Button asChild size="sm"><a href={`/api/comercial/relatorio?${r.q}&formato=xlsx`}><Download />Excel</a></Button>
              <Button asChild size="sm" variant="outline"><a href={`/api/comercial/relatorio?${r.q}&formato=csv`}>CSV</a></Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
