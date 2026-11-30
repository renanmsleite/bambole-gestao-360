"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { fromDbError, fromZod, type ActionResult } from "@/lib/actions";
import { parseBRL } from "@/lib/format";
import { matchSegment, type SegmentRules, type StatRow } from "@/lib/crm";
import { toWaId } from "@/lib/whatsapp";

const txt = (max = 500) => z.string().trim().max(max).optional().transform((v) => v || null);
const uuidOpt = z.union([z.literal(""), z.uuid()]).optional().transform((v) => v || null);
const done = <T,>(m: string, data?: T): ActionResult<T> => { revalidatePath("/whatsapp", "layout"); return { ok: true, message: m, data }; };

// ------------------------------------------------------------------ atendimentos
const newConvSchema = z.object({ customer_id: uuidOpt, phone: txt(30), contact_name: txt(120), interest: txt(500), assigned_user_id: uuidOpt, first_message: txt(4000) })
  .refine((c) => c.customer_id || c.phone, { path: ["phone"], message: "Informe o cliente ou o telefone." });
export async function createConversation(input: Record<string, unknown>): Promise<ActionResult<{ id: string }>> {
  const p = newConvSchema.safeParse(input);
  if (!p.success) return fromZod(p.error);
  const s = await getSession();
  const supabase = await createClient();
  let phone = toWaId(p.data.phone);
  if (p.data.phone && !phone) return { ok: false, error: "Telefone inválido (use DDD + número).", fieldErrors: { phone: "Telefone inválido." } };
  if (!phone && p.data.customer_id) {
    const { data: c } = await supabase.from("customers").select("phone").eq("id", p.data.customer_id).single();
    phone = toWaId(c?.phone);
  }
  if (phone) {
    const { data: open } = await supabase.from("wa_conversations").select("id").eq("org_id", s.org.id).eq("phone_digits", phone).eq("status", "aberto").maybeSingle();
    if (open) return { ok: true, message: "Já existe atendimento aberto para este telefone.", data: { id: open.id } };
  }
  const { data, error } = await supabase.from("wa_conversations").insert({ org_id: s.org.id, phone_digits: phone, customer_id: p.data.customer_id, contact_name: p.data.contact_name,
    interest: p.data.interest, assigned_user_id: p.data.assigned_user_id ?? (can(s.permissions, "whatsapp.todos") ? null : s.user.id), unit_id: s.unitId ?? null }).select("id").single();
  if (error) return fromDbError(error);
  if (p.data.first_message) await supabase.from("wa_messages").insert({ org_id: s.org.id, conversation_id: data.id, direction: "in", body: p.data.first_message });
  return done("Atendimento criado.", { id: data.id });
}

const updSchema = z.object({
  stage: z.enum(["novo_contato", "em_atendimento", "identificacao", "produtos_apresentados", "aguardando_resposta", "negociacao", "venda_concluida", "venda_perdida", "pos_venda"]).optional(),
  lost_reason: z.union([z.literal(""), z.enum(["preco", "sem_tamanho", "sem_estoque", "sem_resposta", "comprou_concorrente", "frete_prazo", "so_pesquisando", "nao_gostou", "pagamento", "outro"])]).optional().transform((v) => v || null),
  lost_notes: txt(500), interest: txt(500), estimated_value: z.union([z.string(), z.number()]).optional().transform((v) => (v === "" || v === undefined ? undefined : parseBRL(v))),
  next_contact_on: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]).optional().transform((v) => (v === undefined ? undefined : v || null)),
  assigned_user_id: z.union([z.literal(""), z.uuid()]).optional().transform((v) => (v === undefined ? undefined : v || null)),
  status: z.enum(["aberto", "encerrado"]).optional(), customer_id: z.union([z.literal(""), z.uuid()]).optional().transform((v) => (v === undefined ? undefined : v || null)),
  product_ids: z.array(z.uuid()).max(30).optional(), contact_name: txt(120).optional(),
});
export async function updateConversation(id: string, input: Record<string, unknown>): Promise<ActionResult> {
  const p = updSchema.safeParse(input);
  if (!p.success) return fromZod(p.error);
  const row = Object.fromEntries(Object.entries(p.data).filter(([, v]) => v !== undefined));
  if (row.stage === "venda_perdida" && !row.lost_reason) return { ok: false, error: "Informe o motivo da perda.", fieldErrors: { lost_reason: "Obrigatório." } };
  if (row.stage && row.stage !== "venda_perdida") { row.lost_reason = null; row.lost_notes = null; }
  const supabase = await createClient();
  const { error, count } = await supabase.from("wa_conversations").update(row, { count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Sem permissão para alterar este atendimento." };
  revalidatePath("/whatsapp", "layout");
  return { ok: true, message: row.stage ? "Etapa atualizada." : row.status === "encerrado" ? "Atendimento encerrado." : "Atendimento atualizado." };
}

export async function linkSale(id: string, saleId: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.from("wa_conversations").update({ sale_id: saleId, stage: "venda_concluida" }).eq("id", id);
  return error ? fromDbError(error) : done("Venda vinculada ao atendimento.");
}

const msgSchema = z.object({ direction: z.enum(["in", "out"]), body: z.string().trim().min(1, "Escreva a mensagem.").max(4096), sent_at: z.string().optional() });
/** Registro manual: o que o cliente disse ou o que a vendedora enviou pelo próprio WhatsApp. */
export async function addMessage(conversationId: string, input: Record<string, unknown>): Promise<ActionResult> {
  const p = msgSchema.safeParse(input);
  if (!p.success) return fromZod(p.error);
  const s = await getSession();
  const supabase = await createClient();
  const at = p.data.sent_at ? new Date(p.data.sent_at) : new Date();
  if (Number.isNaN(at.getTime()) || at.getTime() > Date.now() + 60000) return { ok: false, error: "Horário inválido." };
  const { error } = await supabase.from("wa_messages").insert({ org_id: s.org.id, conversation_id: conversationId, direction: p.data.direction, body: p.data.body, sent_at: at.toISOString() });
  return error ? fromDbError(error) : done(p.data.direction === "in" ? "Mensagem do cliente registrada." : "Mensagem registrada como enviada.");
}
export async function addNote(conversationId: string, body: string): Promise<ActionResult> {
  if (!body.trim()) return { ok: false, error: "Escreva a nota." };
  const s = await getSession();
  const supabase = await createClient();
  const { error } = await supabase.from("wa_notes").insert({ org_id: s.org.id, conversation_id: conversationId, body: body.trim().slice(0, 4000) });
  return error ? fromDbError(error) : done("Nota interna salva (o cliente não vê).");
}
export async function markRead(conversationId: string): Promise<void> {
  const supabase = await createClient();
  await supabase.from("wa_conversations").update({ unread: 0 }).eq("id", conversationId).gt("unread", 0);
}
export async function toggleLabel(conversationId: string, labelId: string, on: boolean): Promise<ActionResult> {
  const s = await getSession();
  const supabase = await createClient();
  const { error } = on ? await supabase.from("wa_conversation_labels").insert({ conversation_id: conversationId, label_id: labelId, org_id: s.org.id })
    : await supabase.from("wa_conversation_labels").delete().eq("conversation_id", conversationId).eq("label_id", labelId);
  return error ? fromDbError(error) : done(on ? "Etiqueta aplicada." : "Etiqueta removida.");
}

// ------------------------------------------------------------------ etiquetas, respostas rápidas, templates
const labelSchema = z.object({ name: z.string().trim().min(1).max(40), color: z.enum(["neutral", "info", "success", "warning", "danger", "accent"]).default("neutral") });
export async function saveLabel(input: Record<string, unknown>, id?: string): Promise<ActionResult<{ id: string }>> {
  const p = labelSchema.safeParse(input);
  if (!p.success) return fromZod(p.error);
  const s = await getSession();
  const supabase = await createClient();
  const q = id ? supabase.from("wa_labels").update(p.data).eq("id", id).select("id").single() : supabase.from("wa_labels").insert({ ...p.data, org_id: s.org.id }).select("id").single();
  const { data, error } = await q;
  return error ? fromDbError(error) : done("Etiqueta salva.", { id: data.id });
}
const qrSchema = z.object({ shortcut: z.string().trim().toLowerCase().transform((v) => (v.startsWith("/") ? v : `/${v}`)).pipe(z.string().regex(/^\/[a-z0-9_-]{2,30}$/, "Atalho: / seguido de 2 a 30 letras, números, - ou _.")),
  title: z.string().trim().min(2).max(80), body: z.string().trim().min(2).max(1024), category: txt(40) });
export async function saveQuickReply(input: Record<string, unknown>, id?: string): Promise<ActionResult<{ id: string }>> {
  const p = qrSchema.safeParse(input);
  if (!p.success) return fromZod(p.error);
  const s = await getSession();
  const supabase = await createClient();
  const q = id ? supabase.from("wa_quick_replies").update(p.data).eq("id", id).select("id").single() : supabase.from("wa_quick_replies").insert({ ...p.data, org_id: s.org.id }).select("id").single();
  const { data, error } = await q;
  return error ? fromDbError(error) : done("Resposta rápida salva.", { id: data.id });
}
export async function removeRow(table: "wa_labels" | "wa_quick_replies" | "wa_templates", id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error, count } = await supabase.from(table).delete({ count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: table === "wa_templates" ? "Só rascunhos ou rejeitados podem ser excluídos." : "Sem permissão." };
  return done("Excluído.");
}
const tplSchema = z.object({ name: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{1,512}$/, "Nome: letras minúsculas, números e _."), language: z.string().default("pt_BR"),
  category: z.enum(["marketing", "utility", "authentication"]), header_text: txt(60), body: z.string().trim().min(1).max(1024), footer_text: txt(60),
  example_values: z.string().optional().transform((v) => (v ?? "").split("|").map((x) => x.trim()).filter(Boolean)) });
export async function saveTemplate(input: Record<string, unknown>, id?: string): Promise<ActionResult<{ id: string }>> {
  const p = tplSchema.safeParse(input);
  if (!p.success) return fromZod(p.error);
  const s = await getSession();
  const supabase = await createClient();
  const q = id ? supabase.from("wa_templates").update(p.data).eq("id", id).select("id").single() : supabase.from("wa_templates").insert({ ...p.data, org_id: s.org.id }).select("id").single();
  const { data, error } = await q;
  return error ? fromDbError(error) : done("Template salvo. Envie o mesmo texto para aprovação no Gerenciador do WhatsApp (Meta).", { id: data.id });
}
export async function setTemplateStatus(id: string, status: "em_analise" | "aprovado" | "rejeitado" | "pausado" | "desativado" | "rascunho", metaId?: string, reason?: string): Promise<ActionResult> {
  const supabase = await createClient();
  const patch: Record<string, unknown> = { status };
  if (metaId !== undefined) patch.meta_template_id = metaId.trim() || null;
  if (reason !== undefined) patch.rejection_reason = reason.trim() || null;
  const { error, count } = await supabase.from("wa_templates").update(patch, { count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Sem permissão (exige configuração do WhatsApp)." };
  return done("Situação do template atualizada.");
}

// ------------------------------------------------------------------ campanhas
const campSchema = z.object({ name: z.string().trim().min(2).max(120), kind: z.enum(["reativacao", "pos_venda", "recuperacao", "oferta", "relacionamento"]),
  template_id: uuidOpt, message_text: txt(1024), campaign_id: uuidOpt,
  audience_auto: txt(40), audience_segment: uuidOpt, audience_min_days: z.union([z.string(), z.number()]).optional().transform((v) => (v === "" || v === undefined ? null : Number(v))) })
  .refine((c) => c.template_id || c.message_text, { path: ["message_text"], message: "Escreva a mensagem ou escolha um template aprovado." });
export async function saveWaCampaign(input: Record<string, unknown>, id?: string): Promise<ActionResult<{ id: string }>> {
  const p = campSchema.safeParse(input);
  if (!p.success) return fromZod(p.error);
  const s = await getSession();
  const { audience_auto, audience_segment, audience_min_days, ...rest } = p.data;
  const row = { ...rest, audience: { auto: audience_auto, segment_id: audience_segment, min_days: audience_min_days } };
  const supabase = await createClient();
  const q = id ? supabase.from("wa_campaigns").update(row).eq("id", id).select("id").single() : supabase.from("wa_campaigns").insert({ ...row, org_id: s.org.id }).select("id").single();
  const { data, error } = await q;
  return error ? fromDbError(error) : done("Campanha salva. Monte o público para ver quantos clientes consentidos ela alcança.", { id: data.id });
}

/** Monta o público pelos critérios do CRM; o banco remove quem não tem consentimento atual de WhatsApp. */
export async function buildAudience(campaignId: string): Promise<ActionResult<{ incluidos: number; excluidos: number }>> {
  const s = await getSession();
  const supabase = await createClient();
  const { data: c } = await supabase.from("wa_campaigns").select("audience").eq("id", campaignId).single();
  if (!c) return { ok: false, error: "Campanha não encontrada." };
  const a = c.audience as { auto?: string | null; segment_id?: string | null; min_days?: number | null };
  const [{ data: stats, error }, seg, prefs] = await Promise.all([
    supabase.rpc("crm_customer_stats", { p_org: s.org.id }),
    a.segment_id ? supabase.from("crm_segments").select("rules").eq("id", a.segment_id).single() : Promise.resolve({ data: null }),
    supabase.from("customers").select("id, usual_sizes, preferred_brand_ids, interest_categories").eq("org_id", s.org.id).is("anonymized_at", null).limit(20000),
  ]);
  if (error) return fromDbError(error);
  const pm = new Map((prefs.data ?? []).map((x) => [x.id, x]));
  const rows = (stats as StatRow[]).map((r) => ({ ...r, usual_sizes: pm.get(r.customer_id)?.usual_sizes ?? [], preferred_brand_ids: pm.get(r.customer_id)?.preferred_brand_ids ?? [], interest_categories: pm.get(r.customer_id)?.interest_categories ?? [] }));
  const rules: SegmentRules = { ...((seg.data?.rules as SegmentRules | undefined) ?? {}), ...(a.auto ? { auto: a.auto } : {}), ...(a.min_days ? { min_days: a.min_days } : {}) };
  const ids = rows.filter((r) => matchSegment(r, rules)).map((r) => r.customer_id);
  const { data, error: e2 } = await supabase.rpc("wa_set_recipients", { p_campaign: campaignId, p_customers: ids });
  if (e2) return fromDbError(e2);
  const r = data as { incluidos: number; excluidos: number };
  return done(`${r.incluidos} cliente(s) com consentimento no público${r.excluidos ? `; ${r.excluidos} ficaram de fora por falta de consentimento ou telefone` : ""}.`, r);
}
export async function setCampaignStatus(id: string, status: "aguardando_aprovacao" | "aprovada" | "concluida" | "cancelada" | "rascunho"): Promise<ActionResult> {
  const supabase = await createClient();
  if (status === "aprovada") {
    const { count } = await supabase.from("wa_campaign_recipients").select("*", { count: "exact", head: true }).eq("campaign_id", id);
    if (!count) return { ok: false, error: "Monte o público antes de aprovar." };
  }
  const { error, count } = await supabase.from("wa_campaigns").update({ status }, { count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Sem permissão." };
  return done({ aguardando_aprovacao: "Enviada para aprovação.", aprovada: "Campanha aprovada. Os envios continuam sendo feitos por pessoas, um a um.", concluida: "Campanha concluída.", cancelada: "Campanha cancelada.", rascunho: "Voltou para rascunho." }[status]);
}
export async function markRecipient(campaignId: string, customerId: string, status: "enviado_manual" | "respondeu" | "removido" | "pendente"): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("wa_mark_recipient", { p_campaign: campaignId, p_customer: customerId, p_status: status });
  return error ? fromDbError(error) : done(status === "enviado_manual" ? "Envio registrado e anotado no histórico do cliente." : "Situação atualizada.");
}

// ------------------------------------------------------------------ configuração
const setSchema = z.object({ wa_assignment_mode: z.enum(["manual", "menor_carga"]), wa_recovery_days: z.coerce.number().int().min(1).max(30), wa_response_target_min: z.coerce.number().int().min(1).max(1440),
  business_name: txt(120), display_phone: txt(30), phone_number_id: txt(40), waba_id: txt(40) });
export async function saveWaSettings(input: Record<string, unknown>): Promise<ActionResult> {
  const p = setSchema.safeParse(input);
  if (!p.success) return fromZod(p.error);
  const s = await getSession();
  if (!can(s.permissions, "whatsapp.config", "edit")) return { ok: false, error: "Sem permissão." };
  const supabase = await createClient();
  const { wa_assignment_mode, wa_recovery_days, wa_response_target_min, ...acc } = p.data;
  const { error } = await supabase.from("organizations").update({ wa_assignment_mode, wa_recovery_days, wa_response_target_min }).eq("id", s.org.id);
  if (error) return fromDbError(error);
  const { error: e2 } = await supabase.from("wa_settings").upsert({ org_id: s.org.id, ...acc, updated_at: new Date().toISOString() });
  return e2 ? fromDbError(e2) : done("Configuração salva.");
}
export async function setSellerAvailable(sellerId: string, available: boolean): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.from("sellers").update({ wa_available: available }).eq("id", sellerId);
  return error ? fromDbError(error) : done(available ? "Vendedor(a) recebe novos atendimentos." : "Vendedor(a) fora da distribuição.");
}

/** Busca de produtos com disponível > 0 para sugerir no atendimento. */
export async function searchProducts(q: string): Promise<{ id: string; name: string; size: string | null; color: string | null; price: number | null; available: number }[]> {
  const s = await getSession();
  if (!can(s.permissions, "estoque")) return [];
  const supabase = await createClient();
  const term = q.trim().replace(/[%,()]/g, "");
  let query = supabase.from("v_stock_availability").select("available, products!inner(id, name, size, color, sale_price, promo_price, promo_until, sku, active)").eq("org_id", s.org.id).gt("available", 0).eq("products.active", true).limit(40);
  if (term) query = query.or(`name.ilike.%${term}%,sku.ilike.%${term}%`, { referencedTable: "products" });
  const { data } = await query;
  const today = new Date().toISOString().slice(0, 10);
  const map = new Map<string, { id: string; name: string; size: string | null; color: string | null; price: number | null; available: number }>();
  for (const r of (data ?? []) as unknown as { available: number; products: { id: string; name: string; size: string | null; color: string | null; sale_price: number | null; promo_price: number | null; promo_until: string | null } }[]) {
    const p = r.products, promo = p.promo_price !== null && (!p.promo_until || p.promo_until >= today);
    const cur = map.get(p.id);
    map.set(p.id, { id: p.id, name: p.name, size: p.size, color: p.color, price: promo ? Number(p.promo_price) : p.sale_price === null ? null : Number(p.sale_price), available: (cur?.available ?? 0) + r.available });
  }
  return [...map.values()].slice(0, 20);
}
