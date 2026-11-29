import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { todayISO } from "@/lib/format";
import { Card, CardContent } from "@/components/ui/card";
import { SectionTitle } from "@/modules/central/kpi";
import { CollectionsView } from "@/modules/compras/ui/collections-view";
import { PurchaseCalendar, type CalEvent } from "@/modules/compras/ui/purchase-calendar";

export const metadata: Metadata = { title: "Coleções e calendário" };
const one = <T,>(x: T | T[] | null) => (Array.isArray(x) ? x[0] : x) ?? null;

export default async function CollectionsPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const s = await getSession();
  const { mes } = await searchParams;
  const today = todayISO();
  const month = /^\d{4}-\d{2}$/.test(mes ?? "") ? mes! : today.slice(0, 7);
  const [y, m] = month.split("-").map(Number);
  const first = `${month}-01`, last = new Date(Date.UTC(y!, m!, 0)).toISOString().slice(0, 10);
  const shift = (k: number) => new Date(Date.UTC(y!, m! - 1 + k, 1)).toISOString().slice(0, 7);
  const supabase = await createClient();
  const [cols, budgets, brands, pos, poi, pays] = await Promise.all([
    supabase.from("collections").select("*").eq("org_id", s.org.id).order("launch_date", { ascending: false, nullsFirst: false }),
    supabase.from("collection_brand_budgets").select("collection_id, brand_id, amount").eq("org_id", s.org.id),
    supabase.from("brands").select("id, name").eq("org_id", s.org.id).eq("active", true).order("name"),
    supabase.from("purchase_orders").select("id, code, status, order_date, expected_delivery_date, total, collection_id, suppliers(name)").eq("org_id", s.org.id).neq("status", "cancelado").limit(2000),
    supabase.from("purchase_order_items").select("brand_id, total, purchase_orders!inner(collection_id, status)").eq("org_id", s.org.id).in("purchase_orders.status", ["aprovado", "parcialmente_recebido", "recebido"]).limit(50000),
    can(s.permissions, "financeiro") ? supabase.from("v_financial_entries").select("id, due_date, amount, purchase_order_code, supplier_name").eq("org_id", s.org.id).not("purchase_order_id", "is", null)
      .in("status", ["pendente", "parcial"]).gte("due_date", first).lte("due_date", last) : Promise.resolve({ data: [] }),
  ]);
  const approved = (pos.data ?? []).filter((p) => ["aprovado", "parcialmente_recebido", "recebido"].includes(p.status));
  const rows = (cols.data ?? []).map((c) => ({ ...c, budget: c.budget === null ? null : Number(c.budget),
    committed: approved.filter((p) => p.collection_id === c.id).reduce((a, p) => a + Number(p.total), 0),
    brandBudgets: (budgets.data ?? []).filter((b) => b.collection_id === c.id).map((b) => ({ brand_id: b.brand_id, amount: Number(b.amount),
      committed: (poi.data ?? []).filter((i) => i.brand_id === b.brand_id && one(i.purchase_orders as unknown as { collection_id: string | null })?.collection_id === c.id).reduce((a, i) => a + Number(i.total), 0) })) }));
  const inMonth = (d: string | null) => d !== null && d >= first && d <= last;
  const events: CalEvent[] = [];
  for (const c of cols.data ?? []) {
    if (inMonth(c.launch_date)) events.push({ date: c.launch_date!, kind: "lancamento", label: c.name });
    if (inMonth(c.buy_start)) events.push({ date: c.buy_start!, kind: "janela", label: `Início compras: ${c.name}` });
    if (inMonth(c.buy_end)) events.push({ date: c.buy_end!, kind: "janela", label: `Fim compras: ${c.name}` });
  }
  for (const p of pos.data ?? []) {
    const sup = one(p.suppliers as unknown as { name: string } | null)?.name ?? "";
    if (inMonth(p.order_date)) events.push({ date: p.order_date, kind: "pedido", label: `${p.code} ${sup}`, href: `/compras/pedidos/${p.id}` });
    if (inMonth(p.expected_delivery_date) && ["aprovado", "parcialmente_recebido"].includes(p.status)) events.push({ date: p.expected_delivery_date!, kind: "entrega", label: `${p.code} ${sup}`, href: `/compras/pedidos/${p.id}` });
  }
  for (const e of pays.data ?? []) events.push({ date: e.due_date, kind: "pagamento", label: `${e.purchase_order_code} ${e.supplier_name ?? ""}` });
  return (
    <div>
      <SectionTitle>Calendário de compras e lançamentos</SectionTitle>
      <Card><CardContent className="pt-5"><PurchaseCalendar month={month} events={events} today={today} prevHref={`?mes=${shift(-1)}`} nextHref={`?mes=${shift(1)}`} /></CardContent></Card>
      <SectionTitle>Planejamento de coleções</SectionTitle>
      <CollectionsView rows={rows} brands={brands.data ?? []} canEdit={can(s.permissions, "compras", "edit")} />
    </div>
  );
}
