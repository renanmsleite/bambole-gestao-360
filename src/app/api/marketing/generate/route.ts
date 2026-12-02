import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { todayISO } from "@/lib/format";
import { extractJson, type ClaudeContent } from "@/lib/ai/claude";
import { trackedClaude } from "@/lib/intelligence/server";
import { CREATIVE_FORMATS, PIECE_KINDS, STYLES } from "@/lib/marketing/formats";
import { buildUserPrompt, GENERATION_RULES, STRUCTURED_KINDS, type GenContext } from "@/lib/marketing/prompt";

export const runtime = "nodejs";
export const maxDuration = 120;
const opt = z.string().trim().max(600).optional();
const body = z.object({
  kind: z.enum(Object.keys(PIECE_KINDS) as [string, ...string[]]),
  objective: opt, audience: opt, tone: opt, duration: z.string().max(40).optional(), cta: opt, brief: z.string().max(2000).optional(),
  style: z.union([z.literal(""), z.enum(Object.keys(STYLES) as [string, ...string[]])]).optional(),
  format: z.union([z.literal(""), z.enum(Object.keys(CREATIVE_FORMATS) as [string, ...string[]])]).optional(),
  campaign_id: z.union([z.literal(""), z.uuid()]).optional(), product_id: z.union([z.literal(""), z.uuid()]).optional(), brand_id: z.union([z.literal(""), z.uuid()]).optional(),
  use_images: z.boolean().optional(),
});
const one = <T,>(x: T | T[] | null | undefined) => (Array.isArray(x) ? x[0] : x) ?? null;

export async function POST(req: NextRequest) {
  const s = await getSession();
  if (!can(s.permissions, "marketing", "create")) return NextResponse.json({ error: "Sem permissão para criar peças." }, { status: 403 });
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Parâmetros inválidos." }, { status: 400 });
  const p = parsed.data;
  const supabase = await createClient();
  const today = todayISO();
  const [g, assets, org, camps] = await Promise.all([
    supabase.from("brand_guidelines").select("*").eq("org_id", s.org.id).maybeSingle(),
    supabase.from("attachments").select("file_name, category, storage_path, mime_type").eq("org_id", s.org.id).eq("entity_type", "brand_asset").order("created_at", { ascending: false }).limit(60),
    supabase.from("organizations").select("marketing_min_margin_pct").eq("id", s.org.id).single(),
    supabase.from("campaigns").select("name, ends_on, commercial_conditions").eq("org_id", s.org.id).in("stage", ["agendada", "em_andamento"]).lte("starts_on", today),
  ]);
  const minMargin = Number(org.data?.marketing_min_margin_pct ?? 35);
  let product: GenContext["product"] = null, brand: string | null = null, campaign: GenContext["campaign"] = null;
  if (p.product_id) {
    const { data: pr } = await supabase.from("products").select("name, sku, category, sale_price, cost_price, brands(name), stock_levels(quantity)").eq("id", p.product_id).eq("org_id", s.org.id).maybeSingle();
    if (pr) {
      const price = pr.sale_price === null ? null : Number(pr.sale_price), cost = pr.cost_price === null ? null : Number(pr.cost_price);
      const levels = (pr.stock_levels ?? []) as { quantity: number }[];
      product = { name: pr.name, sku: pr.sku, category: pr.category, brand: one(pr.brands as unknown as { name: string })?.name ?? null, price,
        stock: levels.length ? levels.reduce((a, l) => a + l.quantity, 0) : null,
        margin_pct: price && cost !== null ? Math.round((100 * (price - cost)) / price) : null,
        max_discount_pct: price && cost !== null ? Math.max(0, Math.round(1000 * (1 - cost / (price * (1 - minMargin / 100)))) / 10) : null };
    }
  }
  if (p.brand_id) brand = (await supabase.from("brands").select("name").eq("id", p.brand_id).eq("org_id", s.org.id).maybeSingle()).data?.name ?? null;
  if (p.campaign_id) {
    const { data: c } = await supabase.from("campaigns").select("name, objective, starts_on, ends_on, audience, commercial_conditions, max_discount_pct, stage").eq("id", p.campaign_id).eq("org_id", s.org.id).maybeSingle();
    if (c) campaign = { name: c.name, objective: c.objective, starts_on: c.starts_on, ends_on: c.ends_on, audience: c.audience, conditions: c.commercial_conditions,
      max_discount_pct: c.max_discount_pct === null ? null : Number(c.max_discount_pct), vigente: (c.ends_on ?? c.starts_on) >= today && c.stage !== "cancelada" };
  }
  const ctx: GenContext = { orgName: s.org.name, today, guidelines: g.data ? { ...g.data, colors: g.data.colors as never, fonts: g.data.fonts as never } : null,
    assets: (assets.data ?? []).map((a) => ({ file_name: a.file_name, category: a.category })), product, brand, campaign,
    activeConditions: (camps.data ?? []).filter((c) => !c.ends_on || c.ends_on >= today).map((c) => ({ name: c.name, ends_on: c.ends_on, conditions: c.commercial_conditions })) };
  const prompt = buildUserPrompt(p as never, ctx);

  // Referências visuais reais da biblioteca (até 4 imagens) para briefings, storyboards e campanhas
  const content: ClaudeContent = [{ type: "text", text: prompt }];
  if (p.use_images !== false && ["briefing_arte", "storyboard", "campanha_completa", "carrossel"].includes(p.kind)) {
    const imgs = (assets.data ?? []).filter((a) => ["image/png", "image/jpeg", "image/webp"].includes(a.mime_type ?? "") && ["logo", "referencia", "material_aprovado", "foto_loja"].includes(a.category ?? "")).slice(0, 4);
    for (const a of imgs) {
      const { data } = await supabase.storage.from("attachments").createSignedUrl(a.storage_path, 600);
      if (data?.signedUrl) content.push({ type: "text", text: `Imagem de referência: ${a.file_name} [${a.category}]` }, { type: "image", source: { type: "url", url: data.signedUrl } });
    }
  }
  const r = await trackedClaude(supabase, s.org.id, s.user.id, "marketing", { system: GENERATION_RULES, messages: [{ role: "user", content }], maxTokens: p.kind === "campanha_completa" ? 3500 : 2000 });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  const structured = STRUCTURED_KINDS.includes(p.kind as never) ? extractJson<Record<string, unknown>>(r.text) : null;
  return NextResponse.json({ text: r.text, structured, references: content.length > 1 ? (content.length - 1) / 2 : 0 });
}
