import type { Metadata } from "next";
import { Download } from "lucide-react";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { resolvePeriod } from "@/lib/period";
import { formatDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Relatórios de marketing" };

export default async function MarketingReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await getSession();
  if (!can(s.permissions, "marketing", "export")) return <EmptyState title="Sem permissão para exportar relatórios" />;
  const p = resolvePeriod(await searchParams);
  const per = `de=${p.from}&ate=${p.to}`, lbl = `${formatDate(p.from)} a ${formatDate(p.to)}`;
  const reports = [
    { t: "Campanhas e resultados", d: `Campanhas do período (${lbl}) com investimento, vendas atribuídas, margem, ROAS e análise.`, q: `tipo=campanhas&${per}` },
    { t: "Tráfego pago", d: `CTR, CPC, CPM, CAC, ROAS, ROAS de equilíbrio e resultado após anúncios (${lbl}).`, q: `tipo=trafego&${per}` },
    { t: "Calendário editorial", d: `Conteúdos planejados e publicados de ${lbl}.`, q: `tipo=conteudos&${per}` },
    { t: "Peças criativas", d: `Copys, roteiros, storyboards e headlines criados de ${lbl}, com status de aprovação.`, q: `tipo=pecas&${per}` },
    { t: "Influenciadoras", d: "Todas as parcerias com investimento, entregas e resultados.", q: "tipo=influenciadoras" },
    { t: "Grupo VIP", d: `Mensagens planejadas e enviadas de ${lbl}, com cliques, pedidos e receita.`, q: `tipo=vip&${per}` },
  ];
  return (
    <div>
      <p className="mb-4 text-[13px] text-muted">Relatórios de período usam o seletor do topo ({p.label.toLowerCase()}). Indicadores sem base (margem sem custo, receita não registrada) saem em branco.</p>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {reports.map((r) => (
          <Card key={r.t}>
            <CardHeader><div><CardTitle>{r.t}</CardTitle><CardDescription>{r.d}</CardDescription></div></CardHeader>
            <CardContent className="flex gap-2 pt-2">
              <Button asChild size="sm"><a href={`/api/marketing/relatorio?${r.q}&formato=xlsx`}><Download />Excel</a></Button>
              <Button asChild size="sm" variant="outline"><a href={`/api/marketing/relatorio?${r.q}&formato=csv`}>CSV</a></Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
