import type { Metadata } from "next";
import Link from "next/link";
import { FileText } from "lucide-react";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { ASSET_CATEGORIES, PIECE_KINDS } from "@/lib/marketing/formats";
import { EmptyState } from "@/components/ui/empty-state";
import { SectionTitle } from "@/modules/central/kpi";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Biblioteca de materiais" };
const CAT = Object.fromEntries([...ASSET_CATEGORIES, ["arte", "Arte de campanha"], ["foto", "Foto de campanha"], ["video", "Vídeo"], ["documento", "Documento"], ["contrato", "Contrato"], ["briefing", "Briefing"], ["print", "Print de resultado"], ["outro", "Outro"]]) as Record<string, string>;
const ORIGIN: Record<string, string> = { brand_asset: "Identidade visual", campaign: "Campanha", influencer_partnership: "Influenciadora" };

export default async function LibraryPage({ searchParams }: { searchParams: Promise<{ tipo?: string; origem?: string }> }) {
  const s = await getSession();
  const { tipo, origem } = await searchParams;
  const supabase = await createClient();
  let q = supabase.from("attachments").select("id, entity_type, entity_id, file_name, category, storage_path, mime_type, size_bytes, created_at").eq("org_id", s.org.id)
    .in("entity_type", ["brand_asset", "campaign", "influencer_partnership"]).order("created_at", { ascending: false }).limit(300);
  if (tipo) q = q.eq("category", tipo);
  if (origem && ORIGIN[origem]) q = q.eq("entity_type", origem);
  const [files, pieces, camps] = await Promise.all([
    q,
    supabase.from("creative_pieces").select("id, kind, title, created_at, approved_at").eq("org_id", s.org.id).eq("status", "aprovado").order("approved_at", { ascending: false }).limit(60),
    supabase.from("campaigns").select("id, name").eq("org_id", s.org.id),
  ]);
  const list = files.data ?? [];
  const imgs = list.filter((f) => (f.mime_type ?? "").startsWith("image/") && f.mime_type !== "image/svg+xml");
  const signed = imgs.length ? (await supabase.storage.from("attachments").createSignedUrls(imgs.map((f) => f.storage_path), 3600)).data ?? [] : [];
  const urlBy = new Map(signed.map((x) => [x.path, x.signedUrl]));
  const nonImg = list.filter((f) => !imgs.includes(f));
  const allSigned = nonImg.length ? (await supabase.storage.from("attachments").createSignedUrls(nonImg.map((f) => f.storage_path), 3600)).data ?? [] : [];
  for (const x of allSigned) urlBy.set(x.path, x.signedUrl);
  const campName = new Map((camps.data ?? []).map((c) => [c.id, c.name]));
  const chip = (href: string, label: string, active: boolean) => <Link href={href} className={cn("rounded-md border px-2.5 py-1 text-[12px]", active ? "border-primary bg-primary/10 font-medium" : "border-border text-muted hover:bg-surface-2")}>{label}</Link>;
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {chip("?", "Tudo", !tipo && !origem)}{Object.entries(ORIGIN).map(([k, l]) => chip(`?origem=${k}`, l, origem === k))}
        <span className="mx-1 w-px bg-border" />{ASSET_CATEGORIES.map(([k, l]) => chip(`?tipo=${k}`, l, tipo === k))}{chip("?tipo=arte", "Artes", tipo === "arte")}{chip("?tipo=video", "Vídeos", tipo === "video")}
      </div>
      {list.length === 0 ? <EmptyState title="Nenhum arquivo" description="Envie logo, fontes e referências em Identidade visual, e artes dentro de cada campanha." /> : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {list.map((f) => {
            const url = urlBy.get(f.storage_path);
            const isImg = imgs.includes(f);
            return (
              <a key={f.id} href={url ?? "#"} target="_blank" rel="noopener noreferrer" className="group overflow-hidden rounded-lg border border-border bg-surface">
                <div className="flex aspect-square items-center justify-center bg-surface-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {isImg && url ? <img src={url} alt={f.file_name} className="h-full w-full object-cover" loading="lazy" /> : <FileText className="size-8 text-muted" />}
                </div>
                <div className="p-2 text-[12px]"><p className="truncate font-medium group-hover:underline">{f.file_name}</p>
                  <p className="truncate text-muted">{CAT[f.category ?? ""] ?? f.category ?? "Arquivo"} · {f.entity_type === "campaign" ? campName.get(f.entity_id) ?? "Campanha" : ORIGIN[f.entity_type]}</p>
                  <p className="text-subtle">{formatDateTime(f.created_at)}</p></div>
              </a>);
          })}
        </div>
      )}
      <SectionTitle>Textos aprovados</SectionTitle>
      {(pieces.data ?? []).length === 0 ? <p className="text-[13px] text-muted">Nenhuma peça aprovada ainda.</p> : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-surface">{(pieces.data ?? []).map((p) => (
          <li key={p.id} className="flex items-center gap-2 px-3 py-2 text-[13px]"><Link href={`/marketing/estudio?peca=${p.id}`} className="flex-1 hover:underline">{p.title}</Link>
            <span className="text-muted">{PIECE_KINDS[p.kind as keyof typeof PIECE_KINDS]?.label}</span><span className="tabular text-subtle">{formatDateTime(p.approved_at)}</span></li>))}</ul>
      )}
      <p className="mt-3 text-[12px] text-subtle">Links de visualização valem por 1 hora (armazenamento privado). A plataforma não gera imagens: as artes vêm do designer ou da ferramenta de imagem integrada no futuro.</p>
    </div>
  );
}
