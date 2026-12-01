import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { contentIssues, loadListings } from "@/modules/ecommerce/queries";
import { LISTING_STATUS } from "@/modules/ecommerce/nav";
import { ProductPicker, SimpleAction } from "@/modules/ecommerce/ui/controls";

export const metadata: Metadata = { title: "Produtos da loja virtual" };

export default async function ListingsPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string }> }) {
  const sp = await searchParams;
  const s = await getSession();
  const supabase = await createClient();
  const [listings, prods, used] = await Promise.all([loadListings(s.org.id),
    supabase.from("products").select("id, name, sku, model_code").eq("org_id", s.org.id).eq("active", true).order("name").limit(3000),
    supabase.from("ecommerce_product_variants").select("product_id").eq("org_id", s.org.id)]);
  const taken = new Set((used.data ?? []).map((u) => u.product_id));
  const free = (prods.data ?? []).filter((p) => !taken.has(p.id));
  const q = (sp.q ?? "").toLowerCase();
  const rows = listings.filter((l) => (!q || l.title.toLowerCase().includes(q)) && (!sp.status || l.status === sp.status));
  const edit = can(s.permissions, "ecommerce", "edit");
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <form className="flex gap-2 text-[13px]"><input name="q" defaultValue={sp.q} placeholder="Buscar anúncio" aria-label="Buscar" className="h-8 w-56 rounded-md border border-border bg-surface px-2" />
          <select name="status" defaultValue={sp.status ?? ""} aria-label="Situação" className="h-8 rounded-md border border-border bg-surface px-2"><option value="">Todas as situações</option>
            {Object.entries(LISTING_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select><button className="rounded-md border border-border px-2">Filtrar</button></form>
        {edit && <div className="flex gap-2"><SimpleAction action="listingsByModel" label="Criar anúncios por modelo" /><ProductPicker products={free} label="Novo anúncio" /></div>}
      </div>
      <p className="text-[12px] text-muted">Um anúncio reúne as variações (cor e tamanho) de um modelo do estoque. {free.length} produto(s) ativo(s) ainda sem anúncio.</p>
      {rows.length === 0 ? <EmptyState title="Nenhum anúncio" description="Crie os anúncios a partir dos produtos do estoque, ou conecte a Tray e importe o catálogo para vincular o que já está no site." /> : (
        <Card><CardContent className="overflow-x-auto p-0"><table className="w-full text-[13px]"><thead className="border-b border-border text-left text-[12px] text-muted"><tr>
          <th className="px-3 py-2">Anúncio</th><th className="px-3 py-2">Categoria</th><th className="px-3 py-2">Variações</th><th className="px-3 py-2">Fotos</th><th className="px-3 py-2">Tray</th><th className="px-3 py-2">Pendências</th><th className="px-3 py-2">Situação</th></tr></thead>
          <tbody className="divide-y divide-border">{rows.map((l) => { const iss = contentIssues(l); return (
            <tr key={l.id} className="hover:bg-surface-2/50"><td className="px-3 py-2"><Link href={`/ecommerce/produtos/${l.id}`} className="font-medium hover:underline">{l.title}</Link></td>
              <td className="px-3 py-2">{l.ecommerce_categories?.name ?? <span className="text-muted">—</span>}</td><td className="px-3 py-2 tabular">{l.ecommerce_product_variants.length}</td>
              <td className="px-3 py-2 tabular">{l.ecommerce_photos.length}{l.ecommerce_photos.some((p) => !p.standard_ok) && <span className="text-warning"> !</span>}</td>
              <td className="px-3 py-2 text-[12px]">{l.tray_product_id ? `#${l.tray_product_id}` : <span className="text-muted">não vinculado</span>}</td>
              <td className="px-3 py-2 text-[12px] text-muted">{iss.length ? iss.slice(0, 2).join(", ") + (iss.length > 2 ? ` +${iss.length - 2}` : "") : <span className="text-success">completo</span>}</td>
              <td className="px-3 py-2"><Badge variant={l.status === "publicado" ? "success" : l.status === "pronto" ? "info" : "outline"}>{LISTING_STATUS[l.status]}</Badge></td></tr>); })}</tbody></table></CardContent></Card>)}
    </div>
  );
}
