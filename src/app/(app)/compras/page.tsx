import type { Metadata } from "next";
import Link from "next/link";
import { Sparkles } from "lucide-react";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { formatBRL, todayISO, toNumber } from "@/lib/format";
import { buildPurchaseInsights } from "@/lib/purchasing/insights";
import { brlOrNull, daysOrNull, pctOrNull, turnOrNull } from "@/lib/purchasing/format";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Kpi, SectionTitle } from "@/modules/central/kpi";
import { loadOtb, loadSupplierMetrics } from "@/modules/compras/queries";
import { OtbCard } from "@/modules/compras/ui/otb-card";

export const metadata: Metadata = { title: "Compras e Fornecedores" };
const KIND_LABEL: Record<string, string> = { reposicao: "Reposição", reducao: "Reduzir compras", renegociacao: "Renegociar", redistribuicao: "Redistribuir verba", caixa: "Caixa" };

function Cell({ v, reason }: { v: string | null; reason?: string }) {
  return v === null ? <span className="text-[12px] text-subtle" title={reason ?? "Dados insuficientes"}>indisp.</span> : <span className="tabular">{v}</span>;
}

export default async function PurchasingDashboard() {
  const s = await getSession();
  const today = todayISO();
  const from = new Date(Date.UTC(+today.slice(0, 4) - 1, +today.slice(5, 7) - 1, +today.slice(8, 10) + 1)).toISOString().slice(0, 10);
  const supabase = await createClient();
  const [metrics, otb, pos] = await Promise.all([
    loadSupplierMetrics(s.org.id, from, today), loadOtb(s.org.id, 3),
    supabase.from("purchase_orders").select("id, status, total, expected_delivery_date").eq("org_id", s.org.id).in("status", ["rascunho", "aguardando_aprovacao", "aprovado", "parcialmente_recebido"]),
  ]);
  const open = pos.data ?? [];
  const sum = (f: (p: (typeof open)[number]) => boolean) => open.filter(f).reduce((a, p) => a + Number(p.total), 0);
  const suppliers = [...(metrics?.suppliers ?? [])].sort((a, b) => toNumber(b.total_comprado) - toNumber(a.total_comprado));
  const insights = buildPurchaseInsights(suppliers, otb);
  const totalOpen = suppliers.reduce((a, x) => a + toNumber(x.valor_em_aberto), 0), totalOverdue = suppliers.reduce((a, x) => a + toNumber(x.valor_vencido), 0);
  return (
    <div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Aguardando aprovação" value={String(open.filter((p) => p.status === "aguardando_aprovacao").length)} hint={formatBRL(sum((p) => p.status === "aguardando_aprovacao"))} href="/compras/pedidos?status=aguardando_aprovacao" tone={open.some((p) => p.status === "aguardando_aprovacao") ? "warning" : undefined} />
        <Kpi label="Aprovado a receber" value={formatBRL(sum((p) => p.status === "aprovado" || p.status === "parcialmente_recebido"))} hint={`${open.filter((p) => p.expected_delivery_date && p.expected_delivery_date < today && p.status !== "rascunho" && p.status !== "aguardando_aprovacao").length} entrega(s) atrasada(s)`} href="/compras/entregas" />
        <Kpi label="Em aberto com fornecedores" value={metrics ? formatBRL(totalOpen) : "—"} hint={totalOverdue > 0 ? `${formatBRL(totalOverdue)} vencido` : "nada vencido"} tone={totalOverdue > 0 ? "danger" : undefined} href="/compras/obrigacoes" />
        <Kpi label="Comprado em 12 meses" value={metrics ? formatBRL(suppliers.reduce((a, x) => a + toNumber(x.total_comprado), 0)) : "—"} hint={`${suppliers.length} fornecedor(es)`} />
      </div>
      <div className="mt-3 grid gap-3 lg:grid-cols-[1fr_420px]">
        {otb ? <OtbCard otb={otb} compact /> : <EmptyState compact title="Open to Buy indisponível" />}
        <Card>
          <CardHeader>
            <div><CardTitle>Sugestões de compra</CardTitle><CardDescription>Regras objetivas sobre os indicadores. Nada é aprovado ou pago automaticamente.</CardDescription></div>
            {can(s.permissions, "ia") && <Button asChild size="sm" variant="outline"><Link href="/inteligencia?tema=compras"><Sparkles />Perguntar à IA</Link></Button>}
          </CardHeader>
          <CardContent className="pt-2">
            {insights.length === 0 ? <p className="text-[13px] text-muted">Nenhum sinal relevante. As sugestões aparecem quando houver vendas, custo e estoque registrados por fornecedor.</p> : (
              <ul className="space-y-3">{insights.slice(0, 8).map((i) => (
                <li key={i.id} className="text-[13px]">
                  <div className="flex items-center gap-2"><Badge variant={i.level === "atencao" ? "warning" : "info"}>{KIND_LABEL[i.kind]}</Badge>
                    {i.supplierId ? <Link href={`/compras/fornecedores/${i.supplierId}`} className="font-medium hover:underline">{i.title}</Link> : <span className="font-medium">{i.title}</span>}</div>
                  <p className="mt-0.5 text-muted">{i.detail}</p><p className="text-[11px] text-subtle">Critério: {i.criterion}</p>
                </li>
              ))}</ul>
            )}
          </CardContent>
        </Card>
      </div>
      <SectionTitle aside={<span className="text-[12px] text-subtle">últimos 12 meses</span>}>Ranking de fornecedores</SectionTitle>
      {suppliers.length === 0 ? <EmptyState compact title="Nenhum fornecedor com movimento" description="Cadastre fornecedores e pedidos para ver os indicadores." /> : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[960px] text-sm">
            <thead className="bg-surface-2/60 text-left text-[12px] text-muted"><tr>
              {["Fornecedor", "Comprado", "Vendido", "MC %", "Participação", "Giro", "Cobertura", "Rentab.", "Prazo médio", "Em aberto"].map((h, i) => <th key={h} className={`px-3 py-2.5 font-medium ${i ? "text-right" : ""}`}>{h}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-border bg-surface">
              {suppliers.slice(0, 20).map((x) => (
                <tr key={x.supplier_id}>
                  <td className="px-3 py-2.5"><Link href={`/compras/fornecedores/${x.supplier_id}`} className="font-medium hover:underline">{x.name}</Link></td>
                  <td className="px-3 py-2.5 text-right"><Cell v={brlOrNull(x.total_comprado)} /></td>
                  <td className="px-3 py-2.5 text-right"><Cell v={brlOrNull(x.total_vendido)} reason={x.indisponivel?.vendas} /></td>
                  <td className="px-3 py-2.5 text-right"><Cell v={pctOrNull(x.margem_contribuicao_pct)} reason={x.indisponivel?.custo ?? x.indisponivel?.vendas} /></td>
                  <td className="px-3 py-2.5 text-right"><Cell v={pctOrNull(x.participacao_faturamento)} reason={x.indisponivel?.vendas} /></td>
                  <td className="px-3 py-2.5 text-right"><Cell v={turnOrNull(x.giro_estoque)} reason={x.indisponivel?.estoque} /></td>
                  <td className="px-3 py-2.5 text-right"><Cell v={daysOrNull(x.cobertura_dias)} reason={x.indisponivel?.estoque} /></td>
                  <td className="px-3 py-2.5 text-right"><Cell v={pctOrNull(x.rentabilidade_pct)} reason={x.indisponivel?.estoque ?? x.indisponivel?.custo} /></td>
                  <td className="px-3 py-2.5 text-right"><Cell v={daysOrNull(x.prazo_medio_pagamento)} reason={x.indisponivel?.financeiro} /></td>
                  <td className="px-3 py-2.5 text-right"><Cell v={brlOrNull(x.valor_em_aberto)} reason={x.indisponivel?.financeiro} />{toNumber(x.valor_vencido) > 0 && <span className="block text-[11px] text-danger">{formatBRL(x.valor_vencido)} venc.</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-[12px] text-subtle">“indisp.” = o dado necessário ainda não existe (passe o mouse para ver o motivo). Vendas e estoque por fornecedor dependem de produtos vinculados a marcas e fornecedores.</p>
    </div>
  );
}
