import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, formatDateTime } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { loadStockOptions } from "@/modules/estoque/queries";
import { OpenCountButton } from "@/modules/estoque/ui/inventory";

export const metadata: Metadata = { title: "Inventário" };

export default async function InventoryPage() {
  const s = await getSession();
  const supabase = await createClient();
  const [counts, options] = await Promise.all([supabase.from("stock_counts").select("id, name, unit_id, status, opened_at, closed_at, result, zero_missing, brands(name), category").eq("org_id", s.org.id).order("opened_at", { ascending: false }).limit(50), loadStockOptions(s.org.id)]);
  const unit = (id: string) => options.units.find((u) => u.id === id)?.name ?? "—";
  const costs = can(s.permissions, "estoque.custos");
  const one = <T,>(x: unknown) => (Array.isArray(x) ? x[0] : x) as T | null;
  return (
    <Card><CardHeader><div><CardTitle>Inventários</CardTitle><CardDescription>Contagem completa ou parcial (por marca ou categoria) com leitor de código de barras. O fechamento ajusta os saldos e preserva vendas feitas durante a contagem.</CardDescription></div>
      {can(s.permissions, "estoque.ajuste", "create") && <OpenCountButton units={options.units} brands={options.brands} categories={options.categories} />}</CardHeader>
      <CardContent className="pt-2">{(counts.data ?? []).length === 0 ? <p className="text-[13px] text-muted">Nenhum inventário realizado.</p> : (
        <ul className="divide-y divide-border">{counts.data!.map((c) => { const r = c.result as { itens_ajustados: number; sobras: number; faltas: number; valor_custo: number; contados: number } | null; return (
          <li key={c.id} className="flex flex-wrap items-center gap-3 py-2 text-[13px]">
            <Link href={`/estoque/inventario/${c.id}`} className="flex-1 font-medium hover:underline">{c.name}<span className="block text-[12px] font-normal text-muted">{unit(c.unit_id)}{one<{ name: string }>(c.brands)?.name ? ` · ${one<{ name: string }>(c.brands)!.name}` : ""}{c.category ? ` · ${c.category}` : ""} · aberto em {formatDateTime(c.opened_at)}</span></Link>
            {r && <span className="text-[12px] text-muted">{r.contados} contados · {r.itens_ajustados} ajustados · +{r.sobras} / −{r.faltas}{costs ? ` · ${formatBRL(r.valor_custo)}` : ""}</span>}
            <Badge variant={c.status === "aberto" ? "warning" : c.status === "fechado" ? "success" : "outline"}>{c.status}</Badge></li>); })}</ul>)}</CardContent></Card>
  );
}
