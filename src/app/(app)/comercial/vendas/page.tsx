import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { resolvePeriod } from "@/lib/period";
import { createClient } from "@/lib/supabase/server";
import { localToISO } from "@/lib/schemas";
import { formatBRL } from "@/lib/format";
import { Kpi } from "@/modules/central/kpi";
import { EmptyState } from "@/components/ui/empty-state";
import { SalesView, type SaleRow } from "@/modules/comercial/ui/sales-view";

export const metadata: Metadata = { title: "Vendas" };
const one = <T,>(x: T | T[] | null | undefined) => (Array.isArray(x) ? x[0] : x) ?? null;
const addDay = (iso: string) => new Date(Date.parse(iso + "T12:00:00Z") + 864e5).toISOString().slice(0, 10);

export default async function SalesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await getSession();
  const p = resolvePeriod(await searchParams);
  const supabase = await createClient();
  let q = supabase.from("sales").select(`id, sold_at, time_known, total, status, payment_method, installments, source, external_id,
      sales_channels(name), sellers(name), customers(name), campaigns(name), sale_items(quantity), sale_returns!sale_returns_sale_id_fkey(value)`)
    .eq("org_id", s.org.id).gte("sold_at", localToISO(p.from, "00:00")).lt("sold_at", localToISO(addDay(p.to), "00:00"))
    .order("sold_at", { ascending: false }).limit(3000);
  if (s.unitId) q = q.eq("unit_id", s.unitId);
  const { data, error } = await q;
  if (error) { console.error("[comercial] vendas", error); return <EmptyState title="Não foi possível carregar as vendas" description="Tente novamente em instantes." />; }
  const rows: SaleRow[] = (data ?? []).map((r) => ({
    id: r.id, sold_at: r.sold_at, time_known: r.time_known, total: Number(r.total), status: r.status, payment_method: r.payment_method, installments: r.installments,
    source: r.source, external_id: r.external_id,
    channel: one(r.sales_channels as unknown as { name: string })?.name ?? "", seller: one(r.sellers as unknown as { name: string })?.name ?? "",
    customer: one(r.customers as unknown as { name: string })?.name ?? "", campaign: one(r.campaigns as unknown as { name: string })?.name ?? "",
    pieces: ((r.sale_items ?? []) as { quantity: number }[]).reduce((a, i) => a + i.quantity, 0),
    returned: ((r.sale_returns ?? []) as { value: number }[]).reduce((a, i) => a + Number(i.value), 0),
  }));
  const done = rows.filter((r) => r.status === "concluida");
  const gross = done.reduce((a, r) => a + r.total, 0);
  return (
    <div>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={`Vendas · ${p.label.toLowerCase()}`} value={String(done.length)} hint={`${rows.length - done.length} cancelada(s)`} />
        <Kpi label="Total vendido" value={formatBRL(gross)} />
        <Kpi label="Devoluções nessas vendas" value={formatBRL(rows.reduce((a, r) => a + r.returned, 0))} />
        <Kpi label="Ticket médio" value={done.length ? formatBRL(gross / done.length) : "—"} hint={done.length ? `${(done.reduce((a, r) => a + r.pieces, 0) / done.length).toFixed(2).replace(".", ",")} peças por venda` : undefined} />
      </div>
      {rows.length >= 3000 && <p className="mb-2 text-[12px] text-warning">Mostrando as 3.000 vendas mais recentes do período. Reduza o período para ver todas.</p>}
      <SalesView rows={rows} canCreate={can(s.permissions, "comercial", "create")} />
      <p className="mt-2 text-[12px] text-subtle">Total já considera o desconto da venda. Devoluções são abatidas do faturamento na data em que acontecem.</p>
    </div>
  );
}
