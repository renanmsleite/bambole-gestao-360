import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Mail, MessageCircle, Phone } from "lucide-react";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { resolvePeriod } from "@/lib/period";
import { formatBRL, formatDate, todayISO, toNumber } from "@/lib/format";
import { brlOrNull, daysOrNull, pctOrNull, turnOrNull } from "@/lib/purchasing/format";
import { PO_STATUS } from "@/lib/purchasing/types";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { SectionTitle } from "@/modules/central/kpi";
import { Metric } from "@/modules/compras/ui/metric";
import { SupplierActions } from "@/modules/compras/ui/supplier-edit-button";
import { AttachmentsDialog } from "@/modules/financeiro/ui/attachments-dialog";
import { StatusBadge } from "@/modules/financeiro/ui/status";
import { loadOrders, loadSupplierDirectory, loadSupplierMetrics } from "@/modules/compras/queries";

export const metadata: Metadata = { title: "Ficha do fornecedor" };
const NEG_STATUS: Record<string, string> = { aberta: "Aberta", em_andamento: "Em andamento", fechada_com_acordo: "Acordo fechado", fechada_sem_acordo: "Sem acordo" };

export default async function SupplierPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const s = await getSession();
  const today = todayISO();
  const period = sp.periodo ? resolvePeriod(sp, today) : { from: new Date(Date.UTC(+today.slice(0, 4) - 1, +today.slice(5, 7) - 1, +today.slice(8, 10) + 1)).toISOString().slice(0, 10), to: today, label: "Últimos 12 meses" };
  const supabase = await createClient();
  const dir = await loadSupplierDirectory(s.org.id);
  const sup = dir.suppliers.find((x) => x.id === id);
  if (!sup) notFound();
  const canFin = can(s.permissions, "financeiro");
  const [metrics, orders, negs, entries, repsFull] = await Promise.all([
    loadSupplierMetrics(s.org.id, period.from, period.to, id),
    loadOrders(s.org.id, { supplier: id }),
    supabase.from("negotiations").select("id, subject, kind, status, savings, started_on, next_step, next_step_date").eq("supplier_id", id).order("started_on", { ascending: false }).limit(20),
    canFin ? supabase.from("v_financial_entries").select("id, description, due_date, open_amount, amount, display_status, purchase_order_code").eq("supplier_id", id).eq("kind", "pagar")
      .in("status", ["pendente", "parcial"]).order("due_date").limit(30) : Promise.resolve({ data: [] }),
    supabase.from("sales_reps").select("id, name, phone, whatsapp, email, region").in("id", sup.rep_ids.length ? sup.rep_ids : ["00000000-0000-0000-0000-000000000000"]),
  ]);
  const m = metrics?.suppliers[0];
  const na = m?.indisponivel ?? {};
  const inProgress = orders.filter((o) => ["aguardando_aprovacao", "aprovado", "parcialmente_recebido"].includes(o.status));
  const wa = (n: string | null) => (n ? `https://wa.me/55${n.replace(/\D/g, "").replace(/^55/, "")}` : null);

  return (
    <div>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link href="/compras/fornecedores" className="text-[13px] text-muted hover:underline">‹ Fornecedores</Link>
          <h2 className="mt-1 text-lg font-semibold">{sup.name} {!sup.active && <Badge variant="outline">Inativo</Badge>} {sup.regional_exclusivity && <Badge variant="accent">Exclusividade regional</Badge>}</h2>
          <p className="text-[13px] text-muted">{sup.legal_name ?? "Razão social não informada"}{sup.document ? ` · CNPJ ${sup.document.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5")}` : ""}{sup.city ? ` · ${sup.city}${sup.state ? "/" + sup.state : ""}` : ""}</p>
        </div>
        <SupplierActions supplier={{ ...sup, brand_ids: sup.brand_ids, rep_ids: sup.rep_ids }} active={sup.active} brands={dir.brands.filter((b) => b.active)} reps={dir.reps.filter((r) => r.active)} canEdit={can(s.permissions, "compras", "edit")} />
      </div>

      <SectionTitle aside={<span className="text-[12px] text-subtle">{period.label} · altere no seletor de período</span>}>Indicadores</SectionTitle>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Metric label="Total comprado" value={brlOrNull(m?.total_comprado)} hint="pedidos aprovados no período" />
        <Metric label="Total vendido" value={brlOrNull(m?.total_vendido)} reason={na.vendas} hint={m?.pecas_vendidas ? `${m.pecas_vendidas} peças` : undefined} />
        <Metric label="Margem de contribuição" value={m?.margem_contribuicao === null ? null : `${formatBRL(m?.margem_contribuicao)} (${pctOrNull(m?.margem_contribuicao_pct)})`} reason={na.vendas ?? na.custo} />
        <Metric label="Participação no faturamento" value={pctOrNull(m?.participacao_faturamento, 2)} reason={na.vendas} />
        <Metric label="Giro de estoque" value={turnOrNull(m?.giro_estoque)} reason={na.estoque ?? na.custo} hint={m?.cobertura_dias ? `cobertura de ${m.cobertura_dias} dias` : undefined} />
        <Metric label="Capital investido" value={brlOrNull(m?.capital_investido)} reason={na.estoque} hint="estoque das marcas a custo" />
        <Metric label="Rentabilidade" value={pctOrNull(m?.rentabilidade_pct)} reason={na.estoque ?? na.vendas ?? na.custo} hint="margem de contribuição anualizada ÷ estoque" />
        <Metric label="Prazo médio de pagamento" value={daysOrNull(m?.prazo_medio_pagamento)} reason={na.financeiro ?? (m?.prazo_medio_pagamento === null ? "sem contas a pagar registradas" : undefined)} />
        <Metric label="Valor em aberto" value={brlOrNull(m?.valor_em_aberto)} reason={na.financeiro} />
        <Metric label="Valores vencidos" value={brlOrNull(m?.valor_vencido)} reason={na.financeiro} tone={toNumber(m?.valor_vencido) > 0 ? "danger" : undefined} />
      </div>

      <div className="mt-6 grid gap-3 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>Contatos e marcas</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="space-y-1">
              {sup.phone && <p className="flex items-center gap-2"><Phone className="size-3.5 text-muted" />{sup.phone}</p>}
              {sup.whatsapp && <p className="flex items-center gap-2"><MessageCircle className="size-3.5 text-muted" /><a href={wa(sup.whatsapp)!} target="_blank" rel="noopener" className="underline">{sup.whatsapp}</a></p>}
              {sup.email && <p className="flex items-center gap-2"><Mail className="size-3.5 text-muted" /><a href={`mailto:${sup.email}`} className="underline">{sup.email}</a></p>}
              {!sup.phone && !sup.whatsapp && !sup.email && <p className="text-muted">Sem contatos cadastrados.</p>}
            </div>
            <div><p className="text-[12px] font-medium text-muted">Marcas representadas</p><p>{sup.brand_ids.map((b: string) => dir.brandName.get(b)).filter(Boolean).join(", ") || <span className="text-warning">nenhuma vinculada</span>}</p></div>
            <div><p className="text-[12px] font-medium text-muted">Representantes</p>
              {(repsFull.data ?? []).length === 0 ? <p className="text-muted">—</p> : (repsFull.data ?? []).map((r) => (
                <p key={r.id}>{r.name}{r.region ? <span className="text-subtle"> · {r.region}</span> : ""}{r.whatsapp && <> · <a href={wa(r.whatsapp)!} target="_blank" rel="noopener" className="underline">WhatsApp</a></>}{r.email && <> · <a href={`mailto:${r.email}`} className="underline">e-mail</a></>}</p>
              ))}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Condições comerciais</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p><span className="text-muted">Prazos:</span> {sup.payment_days?.join("/") || "—"} dias{sup.payment_terms ? ` · ${sup.payment_terms}` : ""}</p>
            <p><span className="text-muted">Pedido mínimo:</span> {sup.min_order ? formatBRL(sup.min_order) : "—"}</p>
            <p><span className="text-muted">Exclusividade regional:</span> {sup.regional_exclusivity ? `Sim${sup.exclusivity_notes ? ` · ${sup.exclusivity_notes}` : ""}` : "Não"}</p>
            {sup.commercial_conditions && <p className="whitespace-pre-wrap text-[13px]">{sup.commercial_conditions}</p>}
            {sup.notes && <><p className="pt-2 text-[12px] font-medium text-muted">Observações</p><p className="whitespace-pre-wrap text-[13px]">{sup.notes}</p></>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><div><CardTitle>Financeiro com o fornecedor</CardTitle><CardDescription>{canFin ? "Contas a pagar em aberto" : "Sem permissão para o financeiro"}</CardDescription></div></CardHeader>
          <CardContent className="pt-2">
            {canFin && (<>
              <div className="mb-3 grid grid-cols-3 gap-2 text-center text-[12px]">
                <div className="rounded-md bg-surface-2 p-2"><p className="text-muted">Pago ({period.label.toLowerCase()})</p><p className="font-semibold tabular">{formatBRL(m?.valor_pago_periodo)}</p></div>
                <div className="rounded-md bg-surface-2 p-2"><p className="text-muted">A vencer</p><p className="font-semibold tabular">{formatBRL(toNumber(m?.valor_em_aberto) - toNumber(m?.valor_vencido))}</p></div>
                <div className="rounded-md bg-surface-2 p-2"><p className="text-muted">Vencido</p><p className={`font-semibold tabular ${toNumber(m?.valor_vencido) > 0 ? "text-danger" : ""}`}>{formatBRL(m?.valor_vencido)}</p></div>
              </div>
              {(entries.data ?? []).length === 0 ? <p className="text-[13px] text-muted">Nada em aberto.</p> : (
                <ul className="divide-y divide-border">{(entries.data ?? []).slice(0, 8).map((e) => (
                  <li key={e.id} className="flex items-center gap-2 py-1.5 text-[13px]"><span className="tabular text-muted">{formatDate(e.due_date)}</span><span className="flex-1 truncate">{e.description}</span><StatusBadge status={e.display_status} /><span className="tabular">{formatBRL(e.open_amount)}</span></li>
                ))}</ul>
              )}
              <Link href={`/financeiro/contas-a-pagar?fornecedor=${id}&status=todos`} className="mt-2 inline-block text-[13px] underline">Ver e pagar no Financeiro</Link>
            </>)}
          </CardContent>
        </Card>
      </div>

      <SectionTitle aside={<Link href={`/compras/pedidos/novo?fornecedor=${id}`} className="text-[13px] underline">Novo pedido</Link>}>Pedidos em andamento</SectionTitle>
      {inProgress.length === 0 ? <EmptyState compact title="Nenhum pedido em andamento" /> : <OrdersTable orders={inProgress} />}
      <SectionTitle>Histórico de compras</SectionTitle>
      {orders.length === 0 ? <EmptyState compact title="Nenhum pedido registrado" /> : <OrdersTable orders={orders} />}

      <div className="mt-6 grid gap-3 lg:grid-cols-2">
        <Card>
          <CardHeader><div><CardTitle>Negociações</CardTitle><CardDescription><Link href={`/compras/negociacoes?fornecedor=${id}`} className="underline">Registrar ou ver todas</Link></CardDescription></div></CardHeader>
          <CardContent className="pt-2">
            {(negs.data ?? []).length === 0 ? <p className="text-[13px] text-muted">Nenhuma negociação registrada.</p> : (
              <ul className="divide-y divide-border">{(negs.data ?? []).map((n) => (
                <li key={n.id} className="py-2 text-[13px]"><div className="flex justify-between gap-2"><span className="font-medium">{n.subject}</span><Badge>{NEG_STATUS[n.status]}</Badge></div>
                  <p className="text-subtle">{formatDate(n.started_on)}{n.savings ? ` · economia ${formatBRL(n.savings)}` : ""}{n.next_step ? ` · próximo passo: ${n.next_step}${n.next_step_date ? ` (${formatDate(n.next_step_date)})` : ""}` : ""}</p></li>
              ))}</ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><div><CardTitle>Documentos</CardTitle><CardDescription>Contratos, tabelas de preço, catálogos, notas</CardDescription></div></CardHeader>
          <AttachmentsDialog orgId={s.org.id} entryId={id} entityType="supplier" canEdit={can(s.permissions, "compras", "edit")}
            categories={[["contrato", "Contrato"], ["tabela_precos", "Tabela de preços"], ["catalogo", "Catálogo"], ["nota_fiscal", "Nota fiscal"], ["outro", "Outro"]]} />
        </Card>
      </div>
    </div>
  );
}

function OrdersTable({ orders }: { orders: Awaited<ReturnType<typeof loadOrders>> }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-sm">
        <thead className="bg-surface-2/60 text-left text-[12px] text-muted"><tr><th className="px-3 py-2.5 font-medium">Pedido</th><th className="px-3 py-2.5 font-medium">Data</th><th className="px-3 py-2.5 font-medium">Coleção</th><th className="px-3 py-2.5 font-medium">Previsão de entrega</th><th className="px-3 py-2.5 text-right font-medium">Total</th><th className="px-3 py-2.5 font-medium">Status</th></tr></thead>
        <tbody className="divide-y divide-border bg-surface">
          {orders.map((o) => (
            <tr key={o.id}><td className="px-3 py-2.5"><Link href={`/compras/pedidos/${o.id}`} className="font-medium hover:underline">{o.code}</Link></td>
              <td className="px-3 py-2.5 tabular">{formatDate(o.order_date)}</td><td className="px-3 py-2.5 text-muted">{o.collection ?? "—"}</td>
              <td className="px-3 py-2.5 tabular">{formatDate(o.expected_delivery_date)}</td><td className="px-3 py-2.5 text-right tabular">{formatBRL(o.total)}</td>
              <td className="px-3 py-2.5"><Badge variant={PO_STATUS[o.status]?.v}>{PO_STATUS[o.status]?.label}</Badge></td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
