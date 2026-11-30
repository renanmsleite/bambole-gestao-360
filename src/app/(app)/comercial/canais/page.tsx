import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { resolvePeriod } from "@/lib/period";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, formatDate, formatNumber, toNumber } from "@/lib/format";
import { CHANNEL_KIND, variation, type ChannelKind } from "@/lib/commercial/types";
import { EmptyState } from "@/components/ui/empty-state";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { SectionTitle } from "@/modules/central/kpi";
import { RankingBars } from "@/modules/central/charts";
import { loadOverview } from "@/modules/comercial/queries";
import { CompareKpi } from "@/modules/comercial/ui/compare-kpi";
import { ChannelKindSelect } from "@/modules/comercial/ui/channel-kind-select";

export const metadata: Metadata = { title: "Canais comerciais" };

export default async function ChannelsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await getSession();
  const p = resolvePeriod(await searchParams);
  const supabase = await createClient();
  const [o, chans] = await Promise.all([loadOverview(s.org.id, s.unitId, p.from, p.to),
    supabase.from("sales_channels").select("id, name, kind, active").eq("org_id", s.org.id).order("sort_order")]);
  if (!o) return <EmptyState title="Não foi possível carregar os canais" />;
  const total = o.canais.reduce((a, c) => a + toNumber(c.faturamento), 0);
  const canEdit = can(s.permissions, "comercial", "edit");
  return (
    <div>
      <p className="mb-3 text-[12px] text-subtle">{p.label}: {formatDate(p.from)} a {formatDate(p.to)} · comparação com {formatDate(o.reference.prev_from)} a {formatDate(o.reference.prev_to)}</p>
      <div className="grid gap-3 lg:grid-cols-2">
        {o.canais.map((c) => (
          <Card key={c.kind}>
            <CardHeader><div><CardTitle>{CHANNEL_KIND[c.kind]}</CardTitle><CardDescription>{total > 0 ? ((toNumber(c.faturamento) / total) * 100).toFixed(1).replace(".", ",") : "0"}% do faturamento</CardDescription></div></CardHeader>
            <CardContent className="grid grid-cols-2 gap-2 pt-2">
              <CompareKpi label="Faturamento líquido" value={formatBRL(c.faturamento)} change={variation(c.faturamento as number, c.faturamento_anterior as number)} />
              <CompareKpi label="Vendas" value={formatNumber(c.vendas)} />
              <CompareKpi label="Ticket médio" value={c.ticket_medio === null ? null : formatBRL(c.ticket_medio)} reason="sem vendas" />
              <CompareKpi label="Peças por atendimento" value={c.vendas ? (toNumber(c.pecas) / c.vendas).toFixed(2).replace(".", ",") : null} reason="sem vendas" />
              {c.canais.length > 1 && <div className="col-span-2 mt-1"><RankingBars items={c.canais.map((x) => ({ name: x.name, total: x.faturamento ?? 0 }))} /></div>}
            </CardContent>
          </Card>
        ))}
      </div>
      <SectionTitle>Classificação dos canais</SectionTitle>
      <p className="mb-3 text-[13px] text-muted">Cada canal cadastrado entra em um dos quatro grupos. O Grupo VIP foi classificado como WhatsApp e o Instagram como outros canais; ajuste se a operação for diferente.</p>
      {(chans.data ?? []).length === 0 ? <EmptyState compact title="Nenhum canal cadastrado" /> : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-surface-2/60 text-left text-[12px] text-muted"><tr><th className="px-3 py-2.5 font-medium">Canal</th><th className="px-3 py-2.5 font-medium">Grupo</th><th className="px-3 py-2.5 text-right font-medium">Vendas no período</th></tr></thead>
            <tbody className="divide-y divide-border bg-surface">
              {(chans.data ?? []).map((c) => {
                const row = o.canais.flatMap((k) => k.canais).find((x) => x.id === c.id);
                return (
                  <tr key={c.id}><td className="px-3 py-2">{c.name}{!c.active && <span className="ml-2 text-[11px] text-subtle">inativo</span>}</td>
                    <td className="px-3 py-2">{canEdit ? <ChannelKindSelect id={c.id} name={c.name} kind={c.kind as ChannelKind} /> : CHANNEL_KIND[c.kind as ChannelKind]}</td>
                    <td className="px-3 py-2 text-right tabular">{row && row.vendas > 0 ? `${row.vendas} · ${formatBRL(row.faturamento)}` : "—"}</td></tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
