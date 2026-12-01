import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { loadListings } from "@/modules/ecommerce/queries";
import { PhotoStudio } from "@/modules/ecommerce/ui/photo-studio";

export const metadata: Metadata = { title: "Fotografias" };

export default async function PhotosPage({ searchParams }: { searchParams: Promise<{ anuncio?: string }> }) {
  const sp = await searchParams;
  const s = await getSession();
  const supabase = await createClient();
  const listings = await loadListings(s.org.id);
  const { data: colors } = await supabase.from("ecommerce_product_variants").select("ecommerce_product_id, products(color)").eq("org_id", s.org.id);
  const colorOf = new Map<string, string | null>();
  for (const c of colors ?? []) { const col = (c.products as unknown as { color: string | null } | null)?.color ?? null; const prev = colorOf.get(c.ecommerce_product_id); colorOf.set(c.ecommerce_product_id, prev === undefined ? col : prev === col ? col : null); }
  const noPhoto = listings.filter((l) => !l.ecommerce_photos.length), offStd = listings.filter((l) => l.ecommerce_photos.some((p) => !p.standard_ok)), noCover = listings.filter((l) => l.ecommerce_photos.length && !l.ecommerce_photos.some((p) => p.is_cover));
  if (!listings.length) return <EmptyState title="Crie os anúncios primeiro" description="As fotos são organizadas por anúncio (Produtos)." />;
  return (
    <div className="grid gap-3">
      {can(s.permissions, "ecommerce", "edit") ? <Card><CardHeader><CardTitle>Ferramenta 1000×1000</CardTitle></CardHeader>
        <CardContent className="pt-2"><PhotoStudio orgId={s.org.id} listings={listings.map((l) => ({ id: l.id, title: l.title, color: colorOf.get(l.id) ?? null }))} initial={sp.anuncio} /></CardContent></Card>
        : <p className="text-[13px] text-muted">Enviar fotos exige permissão de edição no E-commerce.</p>}
      <div className="grid gap-3 md:grid-cols-3">
        {[["Anúncios sem fotos", noPhoto], ["Com foto fora do padrão", offStd], ["Sem capa definida", noCover]].map(([t, list]) => (
          <Card key={t as string}><CardHeader><CardTitle>{t as string} ({(list as typeof listings).length})</CardTitle></CardHeader>
            <CardContent className="grid gap-1 pt-0 text-[13px]">{(list as typeof listings).length === 0 ? <p className="text-muted">Nenhum.</p> : (list as typeof listings).slice(0, 12).map((l) => <Link key={l.id} href={`/ecommerce/produtos/${l.id}`} className="truncate hover:underline">{l.title}</Link>)}</CardContent></Card>))}
      </div>
      <p className="text-[11px] text-muted">Padrão: 1000×1000 px, JPEG (qualidade 88%), fundo branco, nome “modelo-cor-01.jpg”. O servidor confere as dimensões de cada arquivo antes de aceitar. As fotos ficam num armazenamento privado; ao enviar o anúncio à Tray, a loja recebe links temporários para baixar as imagens.</p>
    </div>
  );
}
