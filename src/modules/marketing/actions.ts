"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { fromDbError, fromZod, type ActionResult } from "@/lib/actions";
import { localToISO } from "@/lib/schemas";
import { parseBRL } from "@/lib/format";
import { PIECE_KINDS } from "@/lib/marketing/formats";

// ------------------------------------------------------------------ campos genéricos
const txt = (max = 2000) => z.string().trim().max(max).optional().transform((v) => v || null);
const req = (label: string, max = 160) => z.string().trim().min(2, `Informe ${label}.`).max(max);
const date = z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.")]).optional().transform((v) => v || null);
const reqDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data.");
const money = z.union([z.string(), z.number()]).optional().transform((v) => (v === "" || v === undefined || v === null ? null : parseBRL(v)));
const moneyZero = money.transform((v) => v ?? 0);
const int = z.union([z.string(), z.number()]).optional().transform((v) => (v === "" || v === undefined || v === null ? null : Math.max(0, Math.round(Number(String(v).replace(/\./g, "").replace(",", "."))) || 0)));
const uuidOpt = z.union([z.literal(""), z.uuid()]).optional().transform((v) => v || null);
const bool = z.union([z.boolean(), z.literal("on"), z.literal("true"), z.literal("false"), z.literal("")]).optional().transform((v) => v === true || v === "on" || v === "true");
const dt = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/, "Informe data e hora.").transform((v) => localToISO(v.slice(0, 10), v.slice(11, 16)));
const pct = z.union([z.string(), z.number()]).optional().transform((v) => (v === "" || v === undefined || v === null ? null : parseBRL(v))).refine((v) => v === null || (v >= 0 && v <= 100), "Entre 0 e 100.");

const SCHEMAS = {
  marketing_plans: z.object({ period_type: z.enum(["mes", "trimestre", "ano"]), period_start: reqDate, title: req("o título", 120), objectives: txt(), strategy: txt(4000),
    budget: money, revenue_goal: money, status: z.enum(["rascunho", "aprovado", "em_execucao", "concluido"]).default("rascunho"), notes: txt() }),
  campaigns: z.object({ name: req("o nome"), objective: txt(), starts_on: reqDate, ends_on: date, audience: txt(), commercial_conditions: txt(),
    max_discount_pct: pct, budget: money, revenue_goal: money, owner_names: txt(300), plan_id: uuidOpt, channel_id: uuidOpt, notes: txt(),
    stage: z.enum(["ideia", "planejamento", "producao", "aprovacao", "agendada", "em_andamento", "finalizada", "analisada", "cancelada"]).optional() }),
  campaign_tasks: z.object({ campaign_id: z.uuid(), kind: z.enum(["etapa", "material"]), title: req("a tarefa"), format: z.union([z.literal(""), z.enum(["feed", "stories", "reels", "carrossel", "ecommerce", "headline_png", "a4", "video", "whatsapp", "outro"])]).optional().transform((v) => v || null),
    due_date: date, assignee_name: txt(120), status: z.enum(["pendente", "em_andamento", "concluida"]).default("pendente"), notes: txt() }),
  creative_pieces: z.object({ kind: z.enum(Object.keys(PIECE_KINDS) as [string, ...string[]]), title: req("o título"), content: z.string().trim().min(2, "Escreva o conteúdo.").max(20000),
    structured: z.any().optional(), params: z.record(z.string(), z.any()).optional(), campaign_id: uuidOpt, product_id: uuidOpt, brand_id: uuidOpt, format: txt(40),
    source: z.enum(["ia", "manual"]).default("manual") }),
  editorial_posts: z.object({ scheduled_at: dt, channel: z.enum(["instagram", "tiktok", "facebook", "youtube", "whatsapp", "grupo_vip", "email", "site", "outro"]),
    format: z.enum(["feed", "stories", "reels", "carrossel", "video", "texto", "live", "outro"]), title: req("o título"), caption: txt(5000), campaign_id: uuidOpt, piece_id: uuidOpt,
    responsible_name: txt(120), notes: txt() }),
  influencers: z.object({ name: req("o nome", 120), instagram: txt(80), phone: txt(30), email: txt(120), city: txt(80), followers: int, avg_reach: int, audience: txt(), niche: txt(200),
    fee_reference: money, fee_notes: txt(), accepts_barter: bool, notes: txt() }),
  influencer_partnerships: z.object({ influencer_id: z.uuid(), campaign_id: uuidOpt, kind: z.enum(["paga", "permuta", "mista"]), status: z.enum(["negociacao", "fechada", "em_entrega", "concluida", "cancelada"]),
    start_date: date, end_date: date, fee: moneyZero, barter_description: txt(), barter_value: moneyZero, coupon_code: txt(40), contract_signed: bool,
    reach: int, impressions: int, engagements: int, link_clicks: int, coupon_orders: int, attributed_revenue: money, results_notes: txt(), notes: txt() }),
  influencer_deliverables: z.object({ partnership_id: z.uuid(), description: req("a entrega", 200), format: txt(40), due_date: date, delivered_at: date, url: txt(500),
    status: z.enum(["pendente", "entregue", "cancelada"]).default("pendente") })
    .refine((d) => d.status !== "entregue" || d.delivered_at, { path: ["delivered_at"], message: "Informe a data da divulgação." }),
  influencer_barter_moves: z.object({ influencer_id: z.uuid(), partnership_id: uuidOpt, move_date: reqDate, kind: z.enum(["retirada", "credito"]),
    amount: money.refine((v) => v !== null && v > 0, "Informe o valor."), description: req("o que foi retirado ou creditado", 500) }),
  vip_messages: z.object({ planned_at: dt, kind: z.enum(["oferta", "lancamento", "relacionamento", "conteudo", "aquecimento", "aquisicao", "enquete", "outro"]), title: req("o título"),
    content: z.string().trim().min(2, "Escreva a mensagem.").max(5000), campaign_id: uuidOpt, offer_valid_until: date, notes: txt() }),
  vip_group_snapshots: z.object({ day: reqDate, members: int.refine((v) => v !== null, "Informe o número de membros."), joins: int, leaves: int, notes: txt() }),
  ad_campaigns: z.object({ name: req("o nome"), platform: z.enum(["meta", "google", "tiktok", "pinterest", "outro"]), objective: z.enum(["vendas", "trafego", "alcance", "engajamento", "leads", "mensagens"]),
    campaign_id: uuidOpt, audience: txt(), creative: txt(), start_date: date, end_date: date, status: z.enum(["planejada", "ativa", "pausada", "encerrada"]), daily_budget: money, notes: txt() }),
  ad_results: z.object({ ad_campaign_id: z.uuid(), period_start: reqDate, period_end: reqDate, spend: moneyZero, reach: int, impressions: int, clicks: int, leads: int, conversions: int, revenue: money, notes: txt() })
    .refine((r) => r.period_end >= r.period_start, { path: ["period_end"], message: "Fim antes do início." }),
  competitors: z.object({ name: req("o nome", 120), instagram: txt(80), website: txt(200), city: txt(80), price_positioning: z.union([z.literal(""), z.enum(["popular", "intermediario", "premium"])]).optional().transform((v) => v || null),
    strengths: txt(), weaknesses: txt(), notes: txt() }),
  competitor_observations: z.object({ competitor_id: z.uuid(), observed_on: reqDate, kind: z.enum(["promocao", "lancamento", "conteudo", "preco", "evento", "outro"]), description: req("o que foi observado", 2000), url: txt(500), valid_until: date }),
} as const;
export type MkEntity = keyof typeof SCHEMAS;

const PATH: Record<MkEntity, string> = { marketing_plans: "/marketing/planejamento", campaigns: "/marketing/campanhas", campaign_tasks: "/marketing/campanhas", creative_pieces: "/marketing",
  editorial_posts: "/marketing/calendario", influencers: "/influencers", influencer_partnerships: "/influencers", influencer_deliverables: "/influencers",
  influencer_barter_moves: "/influencers", vip_messages: "/marketing/grupo-vip", vip_group_snapshots: "/marketing/grupo-vip", ad_campaigns: "/marketing/trafego", ad_results: "/marketing/trafego", competitors: "/marketing/concorrencia",
  competitor_observations: "/marketing/concorrencia" };
function revalidate(e?: MkEntity) { revalidatePath(e ? PATH[e] : "/marketing", "layout"); revalidatePath("/marketing", "layout"); revalidatePath("/influencers", "layout"); revalidatePath("/"); }
const done = (m: string, e?: MkEntity): ActionResult => { revalidate(e); return { ok: true, message: m }; };

function alignPlanStart(type: string, iso: string) {
  const [y, m] = iso.split("-").map(Number);
  if (type === "ano") return `${y}-01-01`;
  if (type === "trimestre") return `${y}-${String(Math.floor((m! - 1) / 3) * 3 + 1).padStart(2, "0")}-01`;
  return `${y}-${String(m).padStart(2, "0")}-01`;
}

/** Cria ou atualiza um registro do Marketing Studio (RLS e gatilhos de aprovação valem no banco). */
export async function saveMk(entity: MkEntity, input: Record<string, unknown>, id?: string): Promise<ActionResult<{ id: string }>> {
  const schema = SCHEMAS[entity];
  if (!schema) return { ok: false, error: "Cadastro inválido." };
  const parsed = (schema as z.ZodTypeAny).safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const s = await getSession();
  const row = { ...(parsed.data as Record<string, unknown>) };
  if (entity === "marketing_plans") row.period_start = alignPlanStart(String(row.period_type), String(row.period_start));
  if (entity === "campaigns" && row.ends_on && String(row.ends_on) < String(row.starts_on)) return { ok: false, error: "O fim é anterior ao início.", fieldErrors: { ends_on: "Antes do início." } };
  const supabase = await createClient();
  if (id) {
    const { error, count } = await supabase.from(entity).update(row, { count: "exact" }).eq("id", id);
    if (error) return fromDbError(error);
    if (!count) return { ok: false, error: "Você não tem permissão para alterar este registro." };
    revalidate(entity);
    return { ok: true, message: "Salvo.", data: { id } };
  }
  const { data, error } = await supabase.from(entity).insert({ ...row, org_id: s.org.id }).select("id").single();
  if (error) return error.code === "23505" ? { ok: false, error: "Já existe um registro igual." } : fromDbError(error);
  revalidate(entity);
  return { ok: true, message: "Criado.", data: { id: data.id as string } };
}

export async function removeMk(entity: MkEntity, id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error, count } = await supabase.from(entity).delete({ count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Você não tem permissão para excluir." };
  return done("Excluído.", entity);
}

const STATUS_ENTITIES = { creative_pieces: ["rascunho", "em_aprovacao", "aprovado", "reprovado", "arquivado"], editorial_posts: ["ideia", "producao", "aprovacao", "aprovado", "reprovado", "publicado", "cancelado"],
  vip_messages: ["rascunho", "em_aprovacao", "aprovado", "reprovado", "enviado", "cancelado"], campaign_tasks: ["pendente", "em_andamento", "concluida"],
  influencer_deliverables: ["pendente", "entregue", "cancelada"], ad_campaigns: ["planejada", "ativa", "pausada", "encerrada"] } as const;

/** Muda status (aprovação, publicação, envio). Publicar/enviar é marcação manual e exige aprovação prévia (gatilho no banco). */
export async function setMkStatus(entity: keyof typeof STATUS_ENTITIES, id: string, status: string, extra: Record<string, unknown> = {}): Promise<ActionResult> {
  if (!(STATUS_ENTITIES[entity] as readonly string[]).includes(status)) return { ok: false, error: "Status inválido." };
  const patch: Record<string, unknown> = { status };
  const allowed: Record<string, string[]> = { creative_pieces: ["approval_notes"], editorial_posts: ["published_url"], vip_messages: ["members_at_send", "clicks", "replies", "orders", "revenue"],
    influencer_deliverables: ["url"] };
  for (const k of allowed[entity] ?? []) if (extra[k] !== undefined && extra[k] !== "") patch[k] = ["members_at_send", "clicks", "replies", "orders"].includes(k) ? Number(extra[k]) : k === "revenue" ? parseBRL(String(extra[k])) : extra[k];
  if (entity === "editorial_posts" && status === "publicado") patch.published_at = new Date().toISOString();
  if (entity === "vip_messages" && status === "enviado") patch.sent_at = new Date().toISOString();
  if (entity === "influencer_deliverables" && status === "entregue") patch.delivered_at = new Date().toISOString().slice(0, 10);
  const supabase = await createClient();
  const { error, count } = await supabase.from(entity).update(patch, { count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Você não tem permissão para esta ação." };
  return done("Status atualizado.");
}

export async function toggleFavorite(id: string, favorite: boolean): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.from("creative_pieces").update({ favorite }).eq("id", id);
  return error ? fromDbError(error) : done(favorite ? "Adicionada ao banco de favoritas." : "Removida das favoritas.");
}

// ------------------------------------------------------------------ campanhas
export async function setCampaignStage(id: string, stage: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error, count } = await supabase.from("campaigns").update({ stage }, { count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Você não tem permissão para alterar a campanha." };
  return done("Campanha movida.", "campaigns");
}
export async function decideCampaign(id: string, approval: "aprovada" | "reprovada" | "pendente", notes?: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error, count } = await supabase.from("campaigns").update({ approval_status: approval, approval_notes: notes || null, ...(approval === "reprovada" ? { stage: "producao" } : {}) }, { count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Você não tem permissão de aprovação." };
  return done(approval === "aprovada" ? "Campanha aprovada." : approval === "reprovada" ? "Campanha reprovada e devolvida para produção." : "Aprovação reaberta.", "campaigns");
}
export async function setCampaignLinks(id: string, brandIds: string[], products: { product_id: string; promo_price: string }[]): Promise<ActionResult> {
  const s = await getSession();
  const supabase = await createClient();
  const d1 = await supabase.from("campaign_brands").delete().eq("campaign_id", id);
  if (d1.error) return fromDbError(d1.error);
  if (brandIds.length) { const { error } = await supabase.from("campaign_brands").insert(brandIds.map((b) => ({ campaign_id: id, brand_id: b, org_id: s.org.id }))); if (error) return fromDbError(error); }
  const d2 = await supabase.from("campaign_products").delete().eq("campaign_id", id);
  if (d2.error) return fromDbError(d2.error);
  if (products.length) {
    const { error } = await supabase.from("campaign_products").insert(products.map((p) => ({ campaign_id: id, product_id: p.product_id, org_id: s.org.id, promo_price: p.promo_price ? parseBRL(p.promo_price) : null })));
    if (error) return fromDbError(error);
  }
  return done("Marcas e produtos atualizados.", "campaigns");
}
export async function saveCampaignResults(id: string, notes: string, analyzed: boolean): Promise<ActionResult> {
  const supabase = await createClient();
  const { error, count } = await supabase.from("campaigns").update({ results_notes: notes.trim() || null, ...(analyzed ? { stage: "analisada" } : {}) }, { count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Sem permissão." };
  return done(analyzed ? "Campanha analisada." : "Resultados salvos.", "campaigns");
}

// ------------------------------------------------------------------ identidade e parâmetros
const colorSchema = z.array(z.object({ name: z.string().trim().min(1).max(40), hex: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor no formato #RRGGBB."), use: z.string().trim().max(80).optional() })).max(16);
const fontSchema = z.array(z.object({ name: z.string().trim().min(1).max(60), use: z.string().trim().max(80).optional() })).max(8);
export async function saveGuidelines(input: Record<string, unknown>): Promise<ActionResult> {
  const parsed = z.object({ tagline: txt(160), positioning: txt(), tone_of_voice: txt(), audience: txt(), words_use: txt(), words_avoid: txt(), hashtags: txt(400), legal_notes: txt(),
    colors: colorSchema, fonts: fontSchema }).safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const s = await getSession();
  const supabase = await createClient();
  const { error } = await supabase.from("brand_guidelines").upsert({ ...parsed.data, org_id: s.org.id, updated_at: new Date().toISOString() });
  return error ? fromDbError(error) : done("Identidade salva.");
}
export async function saveMarketingSettings(input: { store_anniversary: string; min_margin: string; stale_days: string }): Promise<ActionResult> {
  const s = await getSession();
  if (!can(s.permissions, "configuracoes", "edit")) return { ok: false, error: "Só quem administra as configurações altera esses parâmetros." };
  const margin = parseBRL(input.min_margin), days = Number(input.stale_days);
  if (margin === null || margin < 0 || margin > 90) return { ok: false, error: "Margem mínima entre 0% e 90%.", fieldErrors: { min_margin: "Entre 0 e 90." } };
  if (!Number.isInteger(days) || days < 15 || days > 365) return { ok: false, error: "Dias entre 15 e 365.", fieldErrors: { stale_days: "Entre 15 e 365." } };
  const supabase = await createClient();
  const { error } = await supabase.from("organizations").update({ store_anniversary: input.store_anniversary || null, marketing_min_margin_pct: margin, stale_stock_days: days }).eq("id", s.org.id);
  return error ? fromDbError(error) : done("Parâmetros salvos.");
}

// ------------------------------------------------------------------ Histórico de permutas (planilha)
export interface BarterImportPreview { rows: import("@/lib/finance/import").PreviewRow<import("@/lib/marketing/barter-import").BarterImportRow>[]; summary: { ok: number; erro: number; duplicado: number } }

export async function previewBarterImport(form: FormData): Promise<ActionResult<BarterImportPreview>> {
  const s = await getSession();
  if (!can(s.permissions, "marketing", "create")) return { ok: false, error: "Sem permissão para importar." };
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Selecione um arquivo." };
  try {
    const { readSpreadsheet } = await import("@/lib/finance/import");
    const { validateBarterRows } = await import("@/lib/marketing/barter-import");
    const rows = validateBarterRows(await readSpreadsheet(file.name, await file.arrayBuffer(), 3000));
    const summary = { ok: rows.filter((r) => r.status === "ok").length, erro: rows.filter((r) => r.status === "erro").length, duplicado: rows.filter((r) => r.status === "duplicado").length };
    return { ok: true, data: { rows, summary } };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function confirmBarterImport(rows: import("@/lib/marketing/barter-import").BarterImportRow[]): Promise<ActionResult<{ erros: { linha: number; erro: string }[] }>> {
  const s = await getSession();
  if (!can(s.permissions, "marketing", "create")) return { ok: false, error: "Sem permissão para importar." };
  if (rows.length === 0 || rows.length > 3000) return { ok: false, error: "Envie de 1 a 3.000 linhas." };
  const { validateBarterRows } = await import("@/lib/marketing/barter-import");
  // Revalida no servidor (a prévia veio do navegador)
  const checked = rows.filter((r) => {
    const v = validateBarterRows([{ influencer: r.influencer, tipo: r.tipo, data: r.data, fim: r.fim ?? "", valor: r.valor === null ? "" : String(r.valor),
      descricao: r.descricao, formato: r.formato ?? "", link: r.link ?? "" }])[0]!;
    return v.status === "ok" && v.data!.hash === r.hash;
  });
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("import_influencer_barter", { p_org: s.org.id, p_rows: checked });
  if (error) return fromDbError(error);
  const d = data as { influencers_novas: number; pacotes: number; divulgacoes: number; movimentos: number; ignoradas: number; erros: { linha: number; erro: string }[] };
  revalidate("influencer_barter_moves");
  const parts = [`${d.pacotes} pacote(s)`, `${d.divulgacoes} divulgação(ões)`, `${d.movimentos} retirada(s)/crédito(s)`];
  if (d.influencers_novas) parts.push(`${d.influencers_novas} influencer(s) nova(s)`);
  const skipped = d.ignoradas + (rows.length - checked.length);
  return { ok: true, message: `Importado: ${parts.join(", ")}${skipped ? `; ${skipped} já existia(m)` : ""}${d.erros.length ? `; ${d.erros.length} com erro` : ""}.`, data: { erros: d.erros } };
}
