import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { loadListings } from "@/modules/ecommerce/queries";

export const metadata: Metadata = { title: "SEO" };
const len = (t: string | null, min: number, max: number) => { const n = t?.length ?? 0; return <span className={`tabular ${!n ? "text-danger" : n < min || n > max ? "text-warning" : "text-success"}`}>{n}</span>; };

export default async function SeoPage() {
  const s = await getSession();
  const supabase = await createClient();
  const [listings, cats] = await Promise.all([loadListings(s.org.id), supabase.from("ecommerce_categories").select("id, name, slug, seo_title, meta_description").eq("org_id", s.org.id).order("position")]);
  const slugs = new Map<string, number>(); for (const l of listings) if (l.slug) slugs.set(l.slug, (slugs.get(l.slug) ?? 0) + 1);
  const titles = new Map<string, number>(); for (const l of listings) if (l.seo_title) titles.set(l.seo_title.toLowerCase(), (titles.get(l.seo_title.toLowerCase()) ?? 0) + 1);
  if (!listings.length) return <EmptyState title="Nenhum anúncio" description="Crie os anúncios em Produtos." />;
  const ok = listings.filter((l) => l.seo_title && l.seo_title.length <= 60 && l.meta_description && l.meta_description.length >= 70 && l.meta_description.length <= 155 && l.slug).length;
  return (
    <div className="grid gap-3">
      <p className="text-[13px]"><b>{ok}</b> de {listings.length} anúncio(s) com SEO completo. Título: até 60 caracteres. Meta description: 70 a 155. URL única e sem acentos.</p>
      <Card><CardContent className="overflow-x-auto p-0"><table className="w-full text-[12px]"><thead className="border-b border-border text-left text-muted"><tr>
        <th className="px-3 py-2">Anúncio</th><th className="px-3 py-2">Título SEO</th><th className="px-3 py-2">Tam.</th><th className="px-3 py-2">Meta description</th><th className="px-3 py-2">Tam.</th><th className="px-3 py-2">URL</th><th className="px-3 py-2">Palavras-chave</th><th /></tr></thead>
        <tbody className="divide-y divide-border">{listings.map((l) => (
          <tr key={l.id}><td className="px-3 py-2 font-medium">{l.title}</td><td className="max-w-[16rem] px-3 py-2"><span className="line-clamp-2">{l.seo_title ?? "—"}</span>{l.seo_title && (titles.get(l.seo_title.toLowerCase()) ?? 0) > 1 && <span className="block text-warning">título repetido</span>}</td>
            <td className="px-3 py-2">{len(l.seo_title, 30, 60)}</td><td className="max-w-xs px-3 py-2"><span className="line-clamp-2 text-muted">{l.meta_description ?? "—"}</span></td><td className="px-3 py-2">{len(l.meta_description, 70, 155)}</td>
            <td className="px-3 py-2">{l.slug ? <>/{l.slug}{(slugs.get(l.slug) ?? 0) > 1 && <span className="block text-danger">URL repetida</span>}</> : <span className="text-danger">—</span>}</td>
            <td className="px-3 py-2 text-muted">{l.keywords.join(", ") || "—"}</td><td className="px-3 py-2"><Link href={`/ecommerce/produtos/${l.id}`} className="underline">editar</Link></td></tr>))}</tbody></table></CardContent></Card>
      <Card><CardHeader><CardTitle>Categorias</CardTitle><Link href="/ecommerce/categorias" className="text-[12px] underline">editar</Link></CardHeader>
        <CardContent className="grid gap-1 pt-0 text-[12px]">{(cats.data ?? []).length === 0 ? <p className="text-muted">Nenhuma categoria.</p> : (cats.data ?? []).map((c) => (
          <div key={c.id} className="flex flex-wrap justify-between gap-2"><span>{c.name} <span className="text-muted">/{c.slug}</span></span><span>{c.seo_title ? "título ok" : <span className="text-warning">sem título SEO</span>} · {c.meta_description ? "meta ok" : <span className="text-warning">sem meta</span>}</span></div>))}</CardContent></Card>
      <p className="text-[11px] text-muted">O envio automático do SEO para a Tray depende do formato do campo de metatags do produto na API; por enquanto, copie título e meta description para o painel da Tray (Produto › SEO). Nome e descrições já são enviados pelo botão “Enviar à Tray”.</p>
    </div>
  );
}
