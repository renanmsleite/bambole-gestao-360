import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { formatBRL, formatDate, formatMonthLabel, formatPercent, todayISO } from "@/lib/format";
import { EmptyState } from "@/components/ui/empty-state";
import { SupplierIcon } from "@/components/supplier-icon";
import { PAGE_SIZE, parseEntryFilters, queryEntries } from "@/modules/financeiro/queries";
import { TwoSeriesBars } from "@/modules/financeiro/ui/charts";
import { EntriesView } from "@/modules/financeiro/ui/entries-view";
import { Panel, Stat } from "@/modules/cockpit/blocks";
import { monthDays, shiftMonth } from "@/lib/finance/store";
import { defaultPurchaseLine, storeGroups, supplierBills, supplierDocuments, supplierMonths, supplierNav, supplierTotals } from "@/modules/loja/queries";
import { NewBillButton, PayList, SupplierButton } from "@/modules/loja/ui/controls";
import { DocumentList, SendDocumentButton } from "@/modules/loja/ui/documents";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Fornecedor" };
const SHOWN = 6;
const TABS = [["todos", "Tudo"], ["vencida", "Venceu"], ["em_aberto", "Para pagar"], ["paga", "Já paguei"]] as const;

/** Tudo de um fornecedor: o que venceu, o que vai vencer, o que já foi pago, os boletos e as notas fiscais. */
export default async function SupplierPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await getSession(), P = s.permissions;
  if (!can(P, "financeiro")) return <EmptyState title="Sem acesso ao financeiro" />;
  const { id } = await params, sp = await searchParams, today = todayISO(), ym = today.slice(0, 7), first = shiftMonth(ym, -11), end = shiftMonth(ym, 6);
  const x = (await supplierTotals(s.org.id, s.unitId, today)).find((r) => r.id === id);
  if (!x) notFound();
  const f = parseEntryFilters("pagar", { status: "todos", ...sp, fornecedor: id }), base = parseEntryFilters("pagar", { fornecedor: id });
  const [list, open, paid, line, groups, cells, nav, bills] = await Promise.all([
    queryEntries(s.org.id, s.unitId, f), queryEntries(s.org.id, s.unitId, base), queryEntries(s.org.id, s.unitId, { ...base, status: "paga" }),
    defaultPurchaseLine(s.org.id), storeGroups(s.org.id), supplierMonths(s.org.id, s.unitId, `${first}-01`, monthDays(end).at(-1)!), supplierNav(s.org.id), supplierBills(s.org.id, id)]);
  // A mesma conta do último lançamento dele (brinquedos, roupa…); sem histórico, a de mercadorias
  const account = (open.rows[0] ?? paid.rows[0])?.category_id ?? line;
  const docs = await supplierDocuments(s.org.id, id, bills);
  const create = can(P, "financeiro", "create"), edit = can(P, "financeiro", "edit"), del = can(P, "financeiro", "delete");
  const mine = cells.filter((c) => c.supplier_id === id), at = (m: string) => mine.find((c) => c.month === m);
  const months = Array.from({ length: 18 }, (_, i) => shiftMonth(first, i)), used = months.filter((m) => at(m));
  const chart = used.length ? months.slice(months.indexOf(used[0]!), months.indexOf(used.at(-1)!) + 1).map((m) => ({ month: `${m}-01`, pago: at(m)?.paid ?? 0, aberto: at(m)?.open ?? 0 })) : [];
  const paidMonths = mine.filter((c) => c.paid > 0), year = paidMonths.reduce((a, c) => a + c.paid, 0), all = cells.reduce((a, c) => a + c.paid, 0);
  const top = paidMonths.reduce<(typeof mine)[number] | null>((a, c) => (!a || c.paid > a.paid ? c : a), null);
  const rank = [...new Set(cells.filter((c) => c.paid > 0).map((c) => c.supplier_id))].map((k) => ({ k, v: cells.filter((c) => c.supplier_id === k).reduce((a, c) => a + c.paid, 0) })).sort((a, b) => b.v - a.v);
  const pos = rank.findIndex((r) => r.k === id) + 1, last = paid.rows.map((r) => r.paid_at).filter(Boolean).sort().at(-1);
  const go = (status: string) => `/fornecedores/${id}?status=${status}#lancamentos`;
  const contact = [x.document && `CNPJ ${x.document}`, x.phone, x.email].filter(Boolean).join(" · ");
  const send = { orgId: s.org.id, supplierId: id, bills };
  const facts: [string, string][] = [];
  if (year > 0) facts.push(["Pago em 12 meses", formatBRL(year)], ["Parte das compras", formatPercent(year / all)], ["Posição entre os fornecedores", `${pos}º de ${rank.length}`],
    ["Média por mês com pagamento", formatBRL(year / paidMonths.length)], ["Mês mais alto", `${formatMonthLabel(`${top!.month}-01`)}, ${formatBRL(top!.paid)}`]);
  if (last) facts.push(["Último pagamento", formatDate(last.slice(0, 10))]);
  return (
    <div className="grid gap-4">
      <div>
        <Link href="/fornecedores" className="text-[13px] text-muted hover:text-foreground">← Fornecedores</Link>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <SupplierIcon name={x.name} tone={nav.find((n) => n.id === id)?.tone ?? 0} className="size-12 rounded-[12px] text-lg" />
            <div className="min-w-0"><h1 className="text-[22px] font-bold tracking-tight sm:text-[25px]">{x.name}</h1><p className="mt-0.5 text-[13px] text-muted">{contact || "Sem CNPJ nem contato cadastrados"}</p></div>
          </div>
          <div className="flex flex-wrap gap-2">
            {edit && <SupplierButton supplier={x} />}
            {create && <SendDocumentButton {...send} />}
            {create && <NewBillButton label="Novo boleto" title={`Novo boleto de ${x.name}`} defaults={{ supplier_id: id, category_id: account, description: `Boleto ${x.name}` }} />}
          </div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        <Stat label="Venceu" value={formatBRL(x.overdue)} empty={x.overdue ? null : "Nada vencido"} tone="danger" href={go("vencida")} hint="Pague ou renegocie" />
        <Stat label="A vencer" value={formatBRL(x.upcoming)} empty={x.upcoming ? null : "Nada a vencer"} href={go("em_aberto")} hint={x.next_due ? `Próximo em ${formatDate(x.next_due)}` : undefined} />
        <Stat label="Já paguei" value={formatBRL(x.paid)} empty={x.paid ? null : "Sem pagamentos"} tone="success" href={go("paga")} hint={`${paid.count} ${paid.count === 1 ? "conta paga" : "contas pagas"}`} />
        <Stat label="Notas e boletos" value={docs.length} empty={docs.length ? null : "Nenhum enviado"} href="#documentos" hint={`${docs.filter((d) => d.category === "nota_fiscal").length} de nota fiscal`} />
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Panel title="Para pagar" aside={open.count > SHOWN && <Link href={go("em_aberto")} className="text-[12px] font-bold text-primary hover:underline">Ver as {open.count}</Link>}>
          {open.rows.length ? <PayList rows={open.rows.slice(0, SHOWN)} orgId={s.org.id} canPay={create} canEdit={edit} canReverse={del} /> : <p className="py-3 text-[13px] text-muted">Nenhum boleto em aberto.</p>}
        </Panel>
        <section id="documentos" className="min-w-0 scroll-mt-20"><Panel title="Notas fiscais e boletos" aside={create && docs.length > 0 && <SendDocumentButton {...send} label="Enviar" />}>
          <DocumentList docs={docs} canEdit={edit} />{create && !docs.length && <SendDocumentButton {...send} />}
        </Panel></section>
        {chart.length > 0 && <Panel title="Mês a mês">
          <TwoSeriesBars data={chart} a={{ key: "pago", label: "Pago", color: "var(--chart-1)" }} b={{ key: "aberto", label: "A pagar", color: "var(--chart-2)" }} />
        </Panel>}
        {facts.length > 0 && <Panel title="Resumo"><dl className="divide-y divide-border text-[13px]">{facts.map(([k, v]) => <div key={k} className="flex justify-between gap-3 py-2"><dt className="text-muted">{k}</dt><dd className="text-right font-semibold tabular">{v}</dd></div>)}</dl></Panel>}
      </div>
      <section id="lancamentos" className="min-w-0 scroll-mt-20" aria-labelledby="todos">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 id="todos" className="text-[15px] font-bold tracking-tight">Todos os lançamentos</h2>
          <nav aria-label="Filtrar lançamentos" className="flex flex-wrap gap-1.5">{TABS.map(([k, l]) => (
            <Link key={k} href={go(k)} scroll={false} aria-current={f.status === k ? "true" : undefined} className={cn("rounded-full border px-3 py-1.5 text-[12px] font-semibold", f.status === k ? "border-transparent bg-accent text-accent-foreground" : "border-border bg-surface text-muted hover:text-foreground")}>{l}</Link>))}</nav>
        </div>
        <EntriesView kind="pagar" supplierMode orgId={s.org.id} rows={list.rows} count={list.count} page={f.page} pageSize={PAGE_SIZE} totals={list.totals} suppliers={[]} categories={groups.flatMap((g) => g.lines).filter((l) => l.active)}
          defaults={{ supplier_id: id, category_id: account, description: `Boleto ${x.name}` }}
          perms={{ create, edit, delete: del, export: false, import: false, renegotiate: false }} />
      </section>
    </div>
  );
}
