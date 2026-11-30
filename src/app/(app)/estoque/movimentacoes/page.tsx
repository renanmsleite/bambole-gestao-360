import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, formatDateTime } from "@/lib/format";
import { MOVEMENT_REASONS } from "@/lib/stock";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { loadStockOptions } from "@/modules/estoque/queries";
import { OperationForm } from "@/modules/estoque/ui/operation-form";

export const metadata: Metadata = { title: "Movimentações" };

export default async function MovementsPage({ searchParams }: { searchParams: Promise<{ produto?: string; tipo?: string; unidade?: string }> }) {
  const sp = await searchParams;
  const s = await getSession();
  const supabase = await createClient();
  let q = supabase.from("stock_movements").select("id, created_at, unit_id, product_id, quantity, reason, unit_cost, balance_after, notes, created_by, products(name, sku, size)").eq("org_id", s.org.id).order("created_at", { ascending: false }).limit(300);
  if (sp.tipo) q = q.eq("reason", sp.tipo);
  if (sp.unidade) q = q.eq("unit_id", sp.unidade);
  if (sp.produto) q = q.eq("product_id", sp.produto);
  const [moves, options, products] = await Promise.all([q, loadStockOptions(s.org.id),
    supabase.from("products").select("id, name, sku, barcode, size, color, brands(name)").eq("org_id", s.org.id).eq("active", true).order("name").limit(5000)]);
  const users = [...new Set((moves.data ?? []).map((x) => x.created_by).filter(Boolean))] as string[];
  const { data: profs } = users.length ? await supabase.from("profiles").select("id, full_name, email").in("id", users) : { data: [] };
  const who = (u: string | null) => { const x = profs?.find((y) => y.id === u); return x ? x.full_name || x.email : "sistema"; };
  const unit = (id: string) => options.units.find((u) => u.id === id)?.name ?? "—";
  const costs = can(s.permissions, "estoque.custos");
  const one = <T,>(x: unknown) => (Array.isArray(x) ? x[0] : x) as T | null;
  return (
    <div className="grid gap-3">
      {can(s.permissions, "estoque", "edit") && <OperationForm units={options.units} suppliers={options.suppliers} canAdjust={can(s.permissions, "estoque.ajuste", "edit")} costs={costs} initialProduct={sp.produto}
        products={(products.data ?? []).map((p) => ({ id: p.id, name: p.name, sku: p.sku, barcode: p.barcode, size: p.size, color: p.color, brand: one<{ name: string }>(p.brands)?.name ?? null }))} />}
      <Card><CardHeader><CardTitle>Histórico ({(moves.data ?? []).length}{(moves.data ?? []).length === 300 ? "+, mais recentes" : ""})</CardTitle>
        <form className="flex flex-wrap gap-2 text-[13px]">
          <select name="tipo" defaultValue={sp.tipo ?? ""} className="h-8 rounded-md border border-border bg-surface px-2"><option value="">Todos os tipos</option>{Object.entries(MOVEMENT_REASONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          {options.units.length > 1 && <select name="unidade" defaultValue={sp.unidade ?? ""} className="h-8 rounded-md border border-border bg-surface px-2"><option value="">Todas as unidades</option>{options.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>}
          {sp.produto && <input type="hidden" name="produto" value={sp.produto} />}
          <button className="h-8 rounded-md border border-border px-3">Filtrar</button>{(sp.tipo || sp.unidade || sp.produto) && <Link href="/estoque/movimentacoes" className="self-center underline">limpar</Link>}
        </form></CardHeader>
        <CardContent className="pt-2">{(moves.data ?? []).length === 0 ? <p className="text-[13px] text-muted">Nenhuma movimentação.</p> : (
          <div className="overflow-x-auto"><table className="w-full text-[13px]"><thead className="text-left text-[12px] text-muted"><tr><th className="py-1.5 font-medium">Data</th><th className="py-1.5 font-medium">Produto</th><th className="py-1.5 font-medium">Tipo</th><th className="py-1.5 font-medium">Unidade</th>
            <th className="py-1.5 text-right font-medium">Qtd.</th><th className="py-1.5 text-right font-medium">Saldo</th>{costs && <th className="py-1.5 text-right font-medium">Custo un.</th>}<th className="py-1.5 pl-3 font-medium">Detalhe</th><th className="py-1.5 font-medium">Responsável</th></tr></thead>
            <tbody className="divide-y divide-border">{moves.data!.map((m) => { const p = one<{ name: string; sku: string | null; size: string | null }>(m.products); return <tr key={m.id}>
              <td className="py-1.5 tabular text-muted">{formatDateTime(m.created_at)}</td>
              <td className="py-1.5"><Link href={`/estoque/produtos/${m.product_id}`} className="hover:underline">{p?.name}</Link><span className="block text-[11px] text-muted">{[p?.sku, p?.size].filter(Boolean).join(" · ")}</span></td>
              <td className="py-1.5">{MOVEMENT_REASONS[m.reason] ?? m.reason}</td><td className="py-1.5">{unit(m.unit_id)}</td>
              <td className={`py-1.5 text-right tabular ${m.quantity > 0 ? "text-success" : "text-danger"}`}>{m.quantity > 0 ? "+" : ""}{m.quantity}</td><td className="py-1.5 text-right tabular">{m.balance_after ?? "—"}</td>
              {costs && <td className="py-1.5 text-right tabular">{m.unit_cost === null ? "—" : formatBRL(m.unit_cost)}</td>}<td className="py-1.5 pl-3 text-muted">{m.notes ?? "—"}</td><td className="py-1.5 text-muted">{who(m.created_by)}</td></tr>; })}</tbody></table></div>)}</CardContent></Card>
    </div>
  );
}
