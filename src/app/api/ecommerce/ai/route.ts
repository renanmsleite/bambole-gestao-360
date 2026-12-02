import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { extractJson } from "@/lib/ai/claude";
import { trackedClaude } from "@/lib/intelligence/server";
import { AI_SYSTEM, buildFacts, guardSuggestion, ruleSuggestion, type Suggestion } from "@/lib/ecommerce/content";

export const runtime = "nodejs";
export const maxDuration = 60;
const body = z.object({ id: z.uuid() });

/** Gera sugestões de nome, descrição, SEO, características e relacionados SÓ com dados cadastrados. Nada é aplicado sem confirmação. */
export async function POST(req: NextRequest) {
  const s = await getSession();
  if (!can(s.permissions, "ecommerce", "edit")) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  const p = body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Parâmetros inválidos." }, { status: 400 });
  const supabase = await createClient();
  const { data: l } = await supabase.from("ecommerce_products").select("id, title, category_id, ecommerce_categories(name)").eq("id", p.data.id).eq("org_id", s.org.id).maybeSingle();
  if (!l) return NextResponse.json({ error: "Anúncio não encontrado." }, { status: 404 });
  const { data: vars } = await supabase.from("ecommerce_product_variants").select("products(name, color, size, category, subcategory, description, sale_price, model_code, brand_id, brands(name), collections(name))").eq("ecommerce_product_id", l.id);
  type P = { name: string; color: string | null; size: string | null; category: string | null; subcategory: string | null; description: string | null; sale_price: number | null; model_code: string | null; brand_id: string | null; brands: { name: string } | null; collections: { name: string } | null };
  const prods = (vars ?? []).map((v) => v.products as unknown as P).filter(Boolean);
  if (!prods.length) return NextResponse.json({ error: "Vincule ao menos um produto do estoque a este anúncio antes de gerar o conteúdo." }, { status: 400 });
  const first = prods[0]!;
  const facts = buildFacts({ names: prods.map((x) => x.name), brand: first.brands?.name, category: (l.ecommerce_categories as unknown as { name: string } | null)?.name ?? first.category,
    subcategory: first.subcategory, colors: prods.map((x) => x.color), sizes: prods.map((x) => x.size), collection: first.collections?.name, model: first.model_code,
    description: prods.map((x) => x.description).find((d) => d?.trim()) ?? null, price: first.sale_price ? Number(first.sale_price) : null });
  let cq = supabase.from("ecommerce_products").select("id, title").eq("org_id", s.org.id).neq("id", l.id).in("status", ["pronto", "publicado", "revisao", "rascunho"]).limit(25);
  if (l.category_id) cq = cq.eq("category_id", l.category_id);
  const { data: cands } = await cq;
  const candidates = (cands ?? []).map((c) => c.id);
  let source: "ia" | "regras" = "regras", raw: Partial<Suggestion> = ruleSuggestion(facts, candidates), aiNote: string | null = null;
  if (process.env.ANTHROPIC_API_KEY) {
    const r = await trackedClaude(supabase, s.org.id, s.user.id, "ecommerce", { system: AI_SYSTEM, maxTokens: 1500, messages: [{ role: "user", content: `FATOS (chave: valor):\n${JSON.stringify(facts, null, 1)}\n\nCANDIDATOS A RELACIONADOS (id: título):\n${JSON.stringify(cands ?? [])}` }] });
    const j = r.ok ? extractJson<Partial<Suggestion>>(r.text) : null;
    if (j) { raw = j; source = "ia"; } else aiNote = r.ok ? "A IA respondeu em formato inválido; usei as regras." : r.error;
  }
  const g = guardSuggestion(raw, facts, candidates);
  const warnings = aiNote ? [aiNote, ...g.warnings] : g.warnings;
  const { data: saved, error } = await supabase.from("ecommerce_ai_suggestions").insert({ org_id: s.org.id, ecommerce_product_id: l.id, content: g.content, facts, warnings, source }).select("id").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ id: saved.id, source, content: g.content, warnings, facts });
}
