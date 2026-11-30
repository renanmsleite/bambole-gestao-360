import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { PIECE_KINDS, type PieceKind } from "@/lib/marketing/formats";
import { SectionTitle } from "@/modules/central/kpi";
import { loadMkOptions } from "./queries";
import { Studio } from "./ui/studio";
import { PiecesList, type PieceRow } from "./ui/pieces-list";

/** Página de estúdio: gerador + peças salvas, filtrada por tipos. */
export async function StudioPage({ kinds, listTitle, emptyText, searchParams }: {
  kinds: PieceKind[]; listTitle: string; emptyText: string; searchParams: Promise<{ campanha?: string; peca?: string; tipo?: string }>;
}) {
  const s = await getSession();
  const { campanha, peca, tipo } = await searchParams;
  const supabase = await createClient();
  const [o, pieces, g, fontFiles] = await Promise.all([
    loadMkOptions(s.org.id),
    supabase.from("creative_pieces").select("id, kind, title, content, structured, status, source, favorite, created_at, approval_notes, params, campaign_id, product_id, brand_id, format, campaigns(name)")
      .eq("org_id", s.org.id).in("kind", kinds).order("created_at", { ascending: false }).limit(300),
    supabase.from("brand_guidelines").select("colors, fonts").eq("org_id", s.org.id).maybeSingle(),
    supabase.from("attachments").select("file_name, storage_path").eq("org_id", s.org.id).eq("entity_type", "brand_asset").eq("category", "fonte"),
  ]);
  const rows: PieceRow[] = (pieces.data ?? []).map((p) => ({ ...p, kind: p.kind as PieceKind, structured: p.structured as Record<string, unknown> | null, params: (p.params ?? {}) as Record<string, unknown>,
    campaign: ((Array.isArray(p.campaigns) ? p.campaigns[0] : p.campaigns) as { name: string } | null)?.name ?? null }));
  const declared = ((g.data?.fonts ?? []) as { name: string }[]).map((f) => f.name);
  const files = (fontFiles.data ?? []).map((f) => ({ name: f.file_name.replace(/\.(ttf|otf|woff2?)$/i, ""), path: f.storage_path }));
  const fonts = [...files, ...declared.filter((d) => !files.some((f) => f.name === d)).map((name) => ({ name }))];
  return (
    <div>
      <Studio kinds={kinds} campaigns={o.campaigns} brands={o.brands} products={o.products} presetCampaign={campanha} presetKind={tipo} canCreate={can(s.permissions, "marketing", "create")} />
      <SectionTitle aside={<span className="text-[12px] text-subtle">{kinds.map((k) => PIECE_KINDS[k].label).join(" · ")}</span>}>{listTitle}</SectionTitle>
      <PiecesList rows={rows} canEdit={can(s.permissions, "marketing", "edit")} canApprove={can(s.permissions, "marketing.aprovacao", "edit")} openId={peca}
        colors={((g.data?.colors ?? []) as { name: string; hex: string }[])} fonts={fonts} emptyText={emptyText} />
    </div>
  );
}
