import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { resolvePeriod } from "@/lib/period";
import { todayISO } from "@/lib/format";
import { BrandsView } from "@/modules/compras/ui/brands-view";

export const metadata: Metadata = { title: "Marcas" };

export default async function BrandsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await getSession();
  const p = resolvePeriod({ periodo: "ano", ...(await searchParams) }, todayISO());
  const supabase = await createClient();
  const canSales = can(s.permissions, "comercial");
  const [brands, links, sups, items, poi, stock] = await Promise.all([
    supabase.from("brands").select("id, name, notes, active").eq("org_id", s.org.id).order("name"),
    supabase.from("supplier_brands").select("supplier_id, brand_id").eq("org_id", s.org.id),
    supabase.from("suppliers").select("id, name").eq("org_id", s.org.id),
    canSales ? supabase.from("sale_items").select("brand_id, quantity, total, sales!inner(total, subtotal, status, sold_at)").eq("org_id", s.org.id)
      .eq("sales.status", "concluida").gte("sales.sold_at", `${p.from}T00:00:00-03:00`).lte("sales.sold_at", `${p.to}T23:59:59-03:00`).limit(50000) : Promise.resolve({ data: null }),
    supabase.from("purchase_order_items").select("brand_id, total, quantity, received_qty, net_unit_cost, purchase_orders!inner(status, order_date)").eq("org_id", s.org.id)
      .in("purchase_orders.status", ["aprovado", "parcialmente_recebido", "recebido"]).limit(50000),
    can(s.permissions, "estoque") ? supabase.from("stock_levels").select("quantity, products!inner(brand_id, cost_price)").eq("org_id", s.org.id).gt("quantity", 0).limit(50000) : Promise.resolve({ data: null }),
  ]);
  const supName = new Map((sups.data ?? []).map((x) => [x.id, x.name]));
  const one = <T,>(x: T | T[]) => (Array.isArray(x) ? x[0]! : x);
  const rev = new Map<string, { r: number; q: number }>();
  let totalRev = 0;
  for (const it of items.data ?? []) {
    const sa = one(it.sales as unknown as { total: number; subtotal: number }); const v = Number(sa.subtotal) > 0 ? Number(it.total) * Number(sa.total) / Number(sa.subtotal) : 0;
    totalRev += v;
    if (!it.brand_id) continue;
    const c = rev.get(it.brand_id) ?? { r: 0, q: 0 }; c.r += v; c.q += it.quantity; rev.set(it.brand_id, c);
  }
  const bought = new Map<string, number>(), onOrder = new Map<string, number>();
  for (const it of poi.data ?? []) {
    if (!it.brand_id) continue;
    const po = one(it.purchase_orders as unknown as { status: string; order_date: string });
    if (po.order_date >= p.from && po.order_date <= p.to) bought.set(it.brand_id, (bought.get(it.brand_id) ?? 0) + Number(it.total));
    if (po.status !== "recebido") onOrder.set(it.brand_id, (onOrder.get(it.brand_id) ?? 0) + (it.quantity - it.received_qty) * Number(it.net_unit_cost));
  }
  const stk = new Map<string, number>();
  for (const sl of stock.data ?? []) { const pr = one(sl.products as unknown as { brand_id: string | null; cost_price: number | null }); if (pr.brand_id && pr.cost_price) stk.set(pr.brand_id, (stk.get(pr.brand_id) ?? 0) + sl.quantity * Number(pr.cost_price)); }
  const hasStock = stk.size > 0;
  return <BrandsView canEdit={can(s.permissions, "compras", "edit")} periodLabel={p.label.toLowerCase()}
    rows={(brands.data ?? []).map((b) => ({ ...b, suppliers: (links.data ?? []).filter((l) => l.brand_id === b.id).map((l) => supName.get(l.supplier_id) ?? "").filter(Boolean),
      revenue: canSales ? rev.get(b.id)?.r ?? 0 : null, pieces: rev.get(b.id)?.q ?? 0, sharePct: canSales && totalRev > 0 ? ((rev.get(b.id)?.r ?? 0) / totalRev) * 100 : null,
      purchased: bought.get(b.id) ?? 0, onOrder: onOrder.get(b.id) ?? 0, stockCost: hasStock ? stk.get(b.id) ?? 0 : null }))} />;
}
