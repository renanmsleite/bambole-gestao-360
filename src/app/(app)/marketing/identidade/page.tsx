import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { ASSET_CATEGORIES, CREATIVE_FORMATS } from "@/lib/marketing/formats";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AttachmentsDialog, MEDIA_TYPES } from "@/modules/financeiro/ui/attachments-dialog";
import { GuidelinesForm, MarketingSettings, type Guidelines } from "@/modules/marketing/ui/identity";

export const metadata: Metadata = { title: "Identidade visual" };

export default async function IdentityPage() {
  const s = await getSession();
  const supabase = await createClient();
  const [g, org] = await Promise.all([
    supabase.from("brand_guidelines").select("*").eq("org_id", s.org.id).maybeSingle(),
    supabase.from("organizations").select("store_anniversary, marketing_min_margin_pct, stale_stock_days").eq("id", s.org.id).single(),
  ]);
  const canEdit = can(s.permissions, "marketing", "edit");
  return (
    <div className="grid gap-3 lg:grid-cols-[1fr_420px]">
      <Card><CardHeader><div><CardTitle>Guia da marca</CardTitle><CardDescription>Usado pela IA em todas as copys, roteiros e briefings.</CardDescription></div></CardHeader>
        <CardContent className="pt-2"><GuidelinesForm g={g.data ? { ...g.data, colors: (g.data.colors ?? []) as Guidelines["colors"], fonts: (g.data.fonts ?? []) as Guidelines["fonts"] } : null} canEdit={canEdit} /></CardContent></Card>
      <div className="grid content-start gap-3">
        <Card><CardHeader><div><CardTitle>Logo, fontes e referências</CardTitle><CardDescription>Logo, referências, fotos da loja e materiais aprovados em imagem são enviados à IA em briefings, storyboards e campanhas.</CardDescription></div></CardHeader>
          <CardContent className="p-0"><AttachmentsDialog orgId={s.org.id} entryId={s.org.id} entityType="brand_asset" canEdit={can(s.permissions, "marketing", "create")} extraTypes={MEDIA_TYPES} maxMb={20} categories={ASSET_CATEGORIES} /></CardContent></Card>
        <Card><CardHeader><CardTitle>Padrões criativos</CardTitle></CardHeader>
          <CardContent className="pt-2"><table className="w-full text-[13px]"><tbody className="divide-y divide-border">{Object.values(CREATIVE_FORMATS).map((f) => (
            <tr key={f.label}><td className="py-1.5 font-medium">{f.label}</td><td className="py-1.5 tabular">{f.size}</td><td className="py-1.5 text-muted">{f.note}</td></tr>))}</tbody></table></CardContent></Card>
        <Card><CardHeader><div><CardTitle>Parâmetros do marketing</CardTitle><CardDescription>Usados no radar semanal e nas sugestões de promoção.</CardDescription></div></CardHeader>
          <CardContent className="pt-2"><MarketingSettings anniversary={org.data?.store_anniversary ?? null} minMargin={Number(org.data?.marketing_min_margin_pct ?? 35)} staleDays={org.data?.stale_stock_days ?? 60}
            canEdit={can(s.permissions, "configuracoes", "edit")} /></CardContent></Card>
      </div>
    </div>
  );
}
