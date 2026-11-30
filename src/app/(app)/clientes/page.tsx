import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, formatNumber, toNumber } from "@/lib/format";
import { AUTO_SEGMENTS, RFM_SEGMENTS } from "@/lib/crm";
import { EmptyState } from "@/components/ui/empty-state";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Kpi, SectionTitle } from "@/modules/central/kpi";

export const metadata: Metadata = { title: "Clientes e CRM" };
type Overview = {
  clientes: number; com_compra: number; com_consentimento: number; segmentos: Record<string, number> | null; rfm: Record<string, { clientes: number; valor: number }>;
  recorrencia: number | null; ltv_medio: number | null; ticket_medio: number | null; intervalo_medio: number | null; novos_30d: number;
  tarefas: { hoje: number; atrasadas: number; feitas_7d: number }; vendas_com_cliente_pct: number | null; faixas_gasto: { faixa: string; clientes: number; valor: number }[];
};
const RFM_ORDER = ["Campeões", "Leais", "Potenciais leais", "Novos/Promissores", "Não pode perder", "Em risco", "Hibernando", "Perdidos", "Sem compras"];

export default async function CrmDashboard() {
  const s = await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_crm_overview", { p_org: s.org.id });
  if (error || !data) return <EmptyState title="Não foi possível carregar o CRM" description="Tente novamente em instantes." />;
  const o = data as Overview;
  if (o.clientes === 0) return (
    <EmptyState title="Nenhum cliente cadastrado ainda" description="Cadastre clientes, importe a base por planilha ou registre vendas com cliente no Comercial. As métricas aparecem a partir dos dados reais."
      action={<div className="flex gap-2"><Link href="/clientes/lista" className="underline">Cadastrar</Link><Link href="/clientes/importacao" className="underline">Importar planilha</Link></div>} />
  );
  const seg = o.segmentos ?? {}, totalRfmValue = Object.values(o.rfm).reduce((a, r) => a + toNumber(r.valor), 0);
  return (
    <div>
      {o.vendas_com_cliente_pct !== null && o.vendas_com_cliente_pct < 60 && (
        <p className="mb-3 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-[13px]">
          Só {String(o.vendas_com_cliente_pct).replace(".", ",")}% das vendas dos últimos 90 dias têm cliente identificado. Sem isso, recompra, inatividade e RFM ficam incompletos: peça o telefone em toda venda.
        </p>)}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Clientes cadastrados" value={formatNumber(o.clientes)} hint={`${formatNumber(o.com_compra)} com compra · ${o.novos_30d} novos em 30 dias`} href="/clientes/lista" />
        <Kpi label="Aceitam ofertas" value={formatNumber(o.com_consentimento)} hint={o.clientes ? `${Math.round((100 * o.com_consentimento) / o.clientes)}% da base · só estes recebem ofertas` : undefined} />
        <Kpi label="Taxa de recompra" value={o.recorrencia === null ? "—" : `${String(o.recorrencia).replace(".", ",")}%`} hint="clientes com 2+ compras ÷ clientes com compra" />
        <Kpi label="Valor médio por cliente" value={o.ltv_medio === null ? "—" : formatBRL(o.ltv_medio)} hint={`ticket ${o.ticket_medio === null ? "—" : formatBRL(o.ticket_medio)} · intervalo médio ${o.intervalo_medio ?? "—"} dias`} />
        <Kpi label="Contatos para hoje" value={String(o.tarefas.hoje)} hint={o.tarefas.atrasadas ? `${o.tarefas.atrasadas} atrasado(s)` : "fila do dia"} tone={o.tarefas.atrasadas ? "warning" : undefined} href="/clientes/fila" />
        <Kpi label="Contatos feitos (7 dias)" value={String(o.tarefas.feitas_7d)} hint="registrados na fila e no pós-venda" />
        <Kpi label="VIP" value={String(seg.vip ?? 0)} hint="gasto em 12 meses acima do mínimo" href="/clientes/lista?seg=vip" />
        <Kpi label="Inativos 90+ dias" value={String(seg.inativos_90 ?? 0)} hint={`${seg.inativos_180 ?? 0} há mais de 180 dias`} tone={(seg.inativos_90 ?? 0) > 0 ? "warning" : undefined} href="/clientes/lista?seg=inativos_90" />
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[1fr_380px]">
        <Card><CardHeader><div><CardTitle>Análise RFM</CardTitle><CardDescription>Recência, frequência e valor em quintis sobre quem já comprou. Recalculada a cada visita.</CardDescription></div></CardHeader>
          <CardContent className="pt-2">
            <table className="w-full text-[13px]"><thead className="text-left text-[12px] text-muted"><tr><th className="py-1.5 font-medium">Grupo</th><th className="py-1.5 text-right font-medium">Clientes</th><th className="py-1.5 text-right font-medium">Receita</th><th className="hidden py-1.5 pl-4 font-medium md:table-cell">O que fazer</th></tr></thead>
              <tbody className="divide-y divide-border">{RFM_ORDER.filter((k) => o.rfm[k]).map((k) => (
                <tr key={k}><td className="py-2"><Link href={`/clientes/lista?rfm=${encodeURIComponent(k)}`} className="font-medium hover:underline">{k}</Link><div className="text-[11px] text-muted">{RFM_SEGMENTS[k]?.d}</div></td>
                  <td className="py-2 text-right tabular">{o.rfm[k]!.clientes}</td>
                  <td className="py-2 text-right tabular">{formatBRL(o.rfm[k]!.valor)}{totalRfmValue > 0 && <div className="text-[11px] text-muted">{Math.round((100 * toNumber(o.rfm[k]!.valor)) / totalRfmValue)}%</div>}</td>
                  <td className="hidden py-2 pl-4 text-muted md:table-cell">{RFM_SEGMENTS[k]?.acao}</td></tr>))}</tbody></table>
          </CardContent></Card>
        <div className="grid gap-3">
          <Card><CardHeader><CardTitle>Segmentos automáticos</CardTitle></CardHeader>
            <CardContent className="pt-2"><ul className="divide-y divide-border">{Object.entries(AUTO_SEGMENTS).map(([k, v]) => (
              <li key={k} className="flex items-center justify-between py-1.5 text-[13px]"><Link href={`/clientes/lista?seg=${k}`} className="hover:underline" title={v.d}>{v.l}</Link><span className="tabular">{seg[k] ?? 0}</span></li>))}</ul></CardContent></Card>
          <Card><CardHeader><CardTitle>Faixas de gasto (total)</CardTitle></CardHeader>
            <CardContent className="pt-2">{o.faixas_gasto.length === 0 ? <p className="text-[13px] text-muted">Sem compras com cliente identificado.</p> : (
              <ul className="divide-y divide-border">{o.faixas_gasto.map((f) => (
                <li key={f.faixa} className="flex items-center justify-between py-1.5 text-[13px]"><span>{f.faixa}</span><span className="tabular text-muted">{f.clientes} · {formatBRL(f.valor)}</span></li>))}</ul>)}</CardContent></Card>
        </div>
      </div>
      <SectionTitle>Regras do CRM</SectionTitle>
      <p className="text-[13px] text-muted">Nenhuma mensagem sai sozinha: a fila e o pós-venda abrem o WhatsApp da vendedora com o texto pronto, e ela decide enviar. Ofertas só para quem consentiu no canal; recusas ficam registradas como prova. Dados de crianças são opcionais e mínimos (apelido, mês/ano de nascimento e tamanho), com consentimento específico do responsável. Benefícios financeiros da fidelidade só valem depois que um proprietário ativa.</p>
    </div>
  );
}
