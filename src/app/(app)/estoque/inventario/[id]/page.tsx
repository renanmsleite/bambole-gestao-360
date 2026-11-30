import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { CountSheet } from "@/modules/estoque/ui/inventory";

export const metadata: Metadata = { title: "Contagem" };

export default async function CountPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await getSession();
  const supabase = await createClient();
  const { data: c } = await supabase.from("stock_counts").select("id, name, status, opened_at, closed_at, units(name)").eq("id", id).eq("org_id", s.org.id).maybeSingle();
  if (!c) notFound();
  const { data: items } = await supabase.from("stock_count_items").select("product_id, expected, counted, products(name, sku, size, color)").eq("count_id", id).limit(10000);
  const one = <T,>(x: unknown) => (Array.isArray(x) ? x[0] : x) as T | null;
  const rows = (items ?? []).map((i) => { const p = one<{ name: string; sku: string | null; size: string | null; color: string | null }>(i.products);
    return { product_id: i.product_id, expected: i.expected, counted: i.counted, name: p?.name ?? "Produto", sku: p?.sku ?? null, size: p?.size ?? null, color: p?.color ?? null }; })
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR") || (a.size ?? "").localeCompare(b.size ?? ""));
  return (
    <div className="grid gap-3">
      <div><Link href="/estoque/inventario" className="text-[12px] text-muted hover:underline">← Inventários</Link>
        <h2 className="text-lg font-semibold">{c.name} <Badge variant={c.status === "aberto" ? "warning" : c.status === "fechado" ? "success" : "outline"}>{c.status}</Badge></h2>
        <p className="text-[13px] text-muted">{one<{ name: string }>(c.units)?.name} · aberto em {formatDateTime(c.opened_at)}{c.closed_at ? ` · encerrado em ${formatDateTime(c.closed_at)}` : ""}</p></div>
      <CountSheet countId={id} items={rows} open={c.status === "aberto" && can(s.permissions, "estoque", "edit")} canClose={can(s.permissions, "estoque.ajuste", "edit")} />
    </div>
  );
}
