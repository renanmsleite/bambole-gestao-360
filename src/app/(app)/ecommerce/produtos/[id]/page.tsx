import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatBRL } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LISTING_SELECT, contentIssues, type Listing } from "@/modules/ecommerce/queries";
import { LISTING_STATUS } from "@/modules/ecommerce/nav";
import { listingFields } from "@/modules/ecommerce/fields";
import { EcomFormButton } from "@/modules/ecommerce/ui/form";
import { AiAssistant, DeleteButton, IdAction, ProductPicker, TrayVariantInput } from "@/modules/ecommerce/ui/controls";
import { PhotoGallery } from "@/modules/ecommerce/ui/photo-studio";
import { photoUrls } from "@/modules/ecommerce/actions";

export const metadata: Metadata = { title: "Anúncio" };

export default async function ListingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await getSession();
  const supabase = await createClient();
  const { data } = await supabase.from("ecommerce_products").select(LISTING_SELECT).eq("id", id).eq("org_id", s.org.id).maybeSingle();
  if (!data) notFound();
  const l = data as unknown as Listing;
  const [vars, photos, cats, others, sug, prods, used, stockUnit] = await Promise.all([
    supabase.from("ecommerce_product_variants").select("product_id, tray_variant_id, last_pushed_stock, products(name, sku, color, size, sale_price, description, stock_levels(quantity, unit_id))").eq("ecommerce_product_id", id),
    supabase.from("ecommerce_photos").select("id, file_name, is_cover, alt_text, width, height, storage_path, position").eq("ecommerce_product_id", id).order("is_cover", { ascending: false }).order("position"),
    supabase.from("ecommerce_categories").select("id, name").eq("org_id", s.org.id).eq("active", true).order("position"),
    supabase.from("ecommerce_products").select("id, title").eq("org_id", s.org.id).neq("id", id).order("title").limit(500),
    supabase.from("ecommerce_ai_suggestions").select("id, source, content, warnings, facts, created_at").eq("ecommerce_product_id", id).eq("status", "pendente").order("created_at", { ascending: false }).limit(1),
    supabase.from("products").select("id, name, sku, model_code").eq("org_id", s.org.id).eq("active", true).order("name").limit(3000),
    supabase.from("ecommerce_product_variants").select("product_id").eq("org_id", s.org.id),
    supabase.from("ecommerce_settings").select("stock_unit_id, stock_reserve").eq("org_id", s.org.id).maybeSingle()]);
  const P = s.permissions, edit = can(P, "ecommerce", "edit"), integ = can(P, "ecommerce.integracoes", "edit");
  const urls = await photoUrls((photos.data ?? []).map((p) => p.storage_path));
  const titles = Object.fromEntries((others.data ?? []).map((o) => [o.id, o.title]));
  const taken = new Set((used.data ?? []).map((u) => u.product_id));
  type V = { product_id: string; tray_variant_id: string | null; last_pushed_stock: number | null; products: { name: string; sku: string | null; color: string | null; size: string | null; sale_price: number | null; description: string | null; stock_levels: { quantity: number; unit_id: string }[] } };
  const rows = (vars.data ?? []) as unknown as V[];
  const iss = contentIssues(l);
  const row = { ...l, features: l.features.map((f) => `${f.label}: ${f.value}`).join("\n"), keywords: l.keywords.join(", ") };
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><Link href="/ecommerce/produtos" className="text-[12px] text-muted hover:underline">← Produtos</Link>
          <h2 className="text-lg font-semibold">{l.title} <Badge variant={l.status === "publicado" ? "success" : "outline"}>{LISTING_STATUS[l.status]}</Badge></h2>
          <p className="text-[12px] text-muted">{l.ecommerce_categories?.name ?? "Sem categoria"} · {l.tray_product_id ? `Produto Tray #${l.tray_product_id}` : "Não vinculado à Tray"}{l.slug ? ` · /${l.slug}` : ""}</p></div>
        <div className="flex flex-wrap gap-2">
          {edit && <EcomFormButton action="listing" title="Editar anúncio" fields={listingFields((cats.data ?? []).map((c) => [c.id, c.name]), (others.data ?? []).map((o) => [o.id, o.title]))} row={row as unknown as Record<string, unknown> & { id: string }} trigger={<Button size="sm" variant="outline">Editar conteúdo</Button>} />}
          {integ && l.tray_product_id && <IdAction action="publishListing" id={l.id} label="Enviar à Tray" />}
          {can(P, "ecommerce", "delete") && <DeleteButton kind="listing" id={l.id} what="este anúncio" />}</div>
      </div>
      {iss.length > 0 && <p className="rounded-md bg-warning/10 px-3 py-2 text-[12px] text-warning">Pendências: {iss.join(" · ")}</p>}
      <div className="grid gap-3 lg:grid-cols-2">
        <Card><CardHeader><CardTitle>Conteúdo</CardTitle></CardHeader>
          <CardContent className="grid gap-2 pt-2 text-[13px]">
            {l.short_description && <p className="text-muted">{l.short_description}</p>}
            {l.description ? <p className="whitespace-pre-line">{l.description}</p> : <p className="text-muted">Sem descrição.</p>}
            {l.features.length > 0 && <ul className="mt-1 grid gap-0.5">{l.features.map((f, i) => <li key={i}><b>{f.label}:</b> {f.value}</li>)}</ul>}
            <div className="mt-2 rounded-md border border-border p-2 text-[12px]"><p className="text-[11px] text-muted">Prévia no Google</p>
              <p className="truncate text-info">{l.seo_title || l.title}</p><p className="text-[11px] text-success">voudebambole.com.br/{l.slug ?? "…"}</p><p className="line-clamp-2 text-muted">{l.meta_description || "Sem meta description: o Google usará um trecho da página."}</p></div>
            {l.related_ids.length > 0 && <p className="text-[12px]"><span className="text-muted">Relacionados: </span>{l.related_ids.map((r) => titles[r]).filter(Boolean).join(", ")}</p>}
          </CardContent></Card>
        <Card><CardHeader><CardTitle>Assistente de conteúdo</CardTitle></CardHeader>
          <CardContent className="pt-2">{edit ? <AiAssistant listingId={l.id} titles={titles} pending={(sug.data?.[0] as never) ?? null} /> : <p className="text-[13px] text-muted">Requer permissão de edição.</p>}</CardContent></Card>
      </div>
      <Card><CardHeader><CardTitle>Variações (produtos do estoque)</CardTitle>{edit && <ProductPicker products={(prods.data ?? []).filter((p) => !taken.has(p.id))} listingId={l.id} label="Vincular produtos" />}</CardHeader>
        <CardContent className="overflow-x-auto pt-0">{rows.length === 0 ? <p className="text-[13px] text-muted">Nenhum produto vinculado. O conteúdo com IA depende dos dados cadastrados nos produtos.</p> : (
          <table className="w-full text-[12px]"><thead className="text-left text-muted"><tr><th className="py-1">Produto</th><th>SKU</th><th>Cor</th><th>Tamanho</th><th>Preço</th><th>Estoque{stockUnit.data?.stock_unit_id ? "" : " (defina a unidade)"}</th><th>Variação na Tray</th><th /></tr></thead>
            <tbody className="divide-y divide-border">{rows.map((v) => { const q = stockUnit.data?.stock_unit_id ? v.products.stock_levels.find((x) => x.unit_id === stockUnit.data!.stock_unit_id)?.quantity ?? 0 : null; return (
              <tr key={v.product_id}><td className="py-1.5">{v.products.name}</td><td>{v.products.sku ?? "—"}</td><td>{v.products.color ?? "—"}</td><td>{v.products.size ?? "—"}</td>
                <td className="tabular">{v.products.sale_price ? formatBRL(v.products.sale_price) : "—"}</td>
                <td className="tabular">{q === null ? "—" : `${q}${stockUnit.data?.stock_reserve ? ` (publica ${Math.max(0, q - stockUnit.data.stock_reserve)})` : ""}`}{v.last_pushed_stock !== null && <span className="text-muted"> · enviado {v.last_pushed_stock}</span>}</td>
                <td>{edit ? <TrayVariantInput productId={v.product_id} value={v.tray_variant_id} /> : v.tray_variant_id ?? "—"}</td>
                <td>{edit && <IdAction action="removeVariant" id={v.product_id} label="Desvincular" variant="ghost" />}</td></tr>); })}</tbody></table>)}</CardContent></Card>
      <Card><CardHeader><CardTitle>Fotos ({(photos.data ?? []).length})</CardTitle>{edit && <Link href={`/ecommerce/fotografias?anuncio=${l.id}`} className="text-[12px] underline">adicionar fotos 1000×1000</Link>}</CardHeader>
        <CardContent className="pt-2"><PhotoGallery photos={photos.data ?? []} urls={urls} canEdit={edit} /></CardContent></Card>
    </div>
  );
}
