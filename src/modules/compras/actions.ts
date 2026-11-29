"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { fromDbError, fromZod, type ActionResult } from "@/lib/actions";
import { parseBRL } from "@/lib/format";
import { PAYMENT_METHODS, type PaymentMethod } from "@/lib/schemas";

const refresh = () => { revalidatePath("/compras", "layout"); revalidatePath("/financeiro", "layout"); revalidatePath("/"); };
const uuidOrNull = z.union([z.literal(""), z.uuid()]).optional().nullable().transform((v) => v || null);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.");
const optDate = z.union([z.literal(""), isoDate]).optional().nullable().transform((v) => v || null);
const text = (max: number) => z.string().trim().max(max).optional().nullable().transform((v) => v || null);
const money = (msg = "Valor inválido.") => z.union([z.string(), z.number()]).transform((v, ctx) => {
  const n = parseBRL(v);
  if (n === null || n < 0) { ctx.addIssue({ code: "custom", message: msg }); return z.NEVER; }
  return Math.round(n * 100) / 100;
});
const optMoney = z.union([z.string(), z.number(), z.null()]).optional().transform((v) => (v === undefined || v === null || v === "" ? null : parseBRL(v)));
const days = z.string().optional().transform((v, ctx) => {
  if (!v || !v.trim()) return [] as number[];
  const arr = v.split(/[\s,/;]+/).filter(Boolean).map(Number);
  if (arr.some((n) => !Number.isInteger(n) || n < 0 || n > 365)) { ctx.addIssue({ code: "custom", message: "Use dias separados por vírgula, ex.: 30, 60, 90." }); return z.NEVER; }
  return arr;
});
const pm = z.enum(PAYMENT_METHODS.map((p) => p[0]) as [PaymentMethod, ...PaymentMethod[]]);

// ------------------------------------------------------------------ Fornecedores
const supplierSchema = z.object({
  id: z.uuid().optional(), name: z.string().trim().min(2, "Informe o nome comercial.").max(160), legal_name: text(200),
  document: z.string().optional().transform((v) => (v ? v.replace(/\D/g, "") : null)).refine((v) => v === null || v.length === 14 || v.length === 11, "CNPJ com 14 dígitos (ou CPF com 11)."),
  phone: text(30), whatsapp: text(30), email: z.union([z.literal(""), z.email("E-mail inválido.")]).optional().transform((v) => v || null),
  website: text(120), city: text(80), state: text(2), commercial_conditions: text(2000), payment_terms: text(300),
  payment_days: days, min_order: optMoney, regional_exclusivity: z.coerce.boolean().optional(), exclusivity_notes: text(500), notes: text(2000),
  brand_ids: z.array(z.uuid()).default([]), rep_ids: z.array(z.uuid()).default([]),
});
export type SupplierInput = z.input<typeof supplierSchema>;

export async function saveSupplier(input: SupplierInput): Promise<ActionResult<{ id: string }>> {
  const parsed = supplierSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const s = await getSession();
  const supabase = await createClient();
  const { id, brand_ids, rep_ids, ...d } = parsed.data;
  const payload = { ...d, regional_exclusivity: Boolean(d.regional_exclusivity), payment_days: d.payment_days.length ? d.payment_days : [30, 60, 90] };
  const res = id
    ? await supabase.from("suppliers").update(payload).eq("id", id).select("id").single()
    : await supabase.from("suppliers").insert({ ...payload, org_id: s.org.id }).select("id").single();
  if (res.error) return fromDbError(res.error);
  const sid = res.data.id as string;
  // Vínculos com marcas e representantes (substitui o conjunto)
  const [{ error: e1 }, { error: e2 }] = await Promise.all([
    supabase.from("supplier_brands").delete().eq("supplier_id", sid),
    supabase.from("supplier_reps").delete().eq("supplier_id", sid),
  ]);
  if (e1 || e2) return fromDbError(e1 ?? e2);
  if (brand_ids.length) {
    const { error } = await supabase.from("supplier_brands").insert(brand_ids.map((b) => ({ supplier_id: sid, brand_id: b, org_id: s.org.id })));
    if (error) return fromDbError(error);
  }
  if (rep_ids.length) {
    const { error } = await supabase.from("supplier_reps").insert(rep_ids.map((r) => ({ supplier_id: sid, rep_id: r, org_id: s.org.id })));
    if (error) return fromDbError(error);
  }
  refresh();
  return { ok: true, message: id ? "Fornecedor atualizado." : "Fornecedor cadastrado.", data: { id: sid } };
}

export async function toggleSupplier(id: string, active: boolean): Promise<ActionResult> {
  const supabase = await createClient();
  const { error, count } = await supabase.from("suppliers").update({ active }, { count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Sem permissão." };
  refresh();
  return { ok: true, message: active ? "Fornecedor reativado." : "Fornecedor desativado (histórico preservado)." };
}

// ------------------------------------------------------------------ Representantes
const repSchema = z.object({
  id: z.uuid().optional(), name: z.string().trim().min(2, "Informe o nome.").max(120), company: text(120), phone: text(30), whatsapp: text(30),
  email: z.union([z.literal(""), z.email("E-mail inválido.")]).optional().transform((v) => v || null), region: text(120), notes: text(1000),
  supplier_ids: z.array(z.uuid()).default([]),
});
export async function saveRep(input: z.input<typeof repSchema>): Promise<ActionResult> {
  const parsed = repSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const s = await getSession();
  const supabase = await createClient();
  const { id, supplier_ids, ...d } = parsed.data;
  const res = id ? await supabase.from("sales_reps").update(d).eq("id", id).select("id").single()
    : await supabase.from("sales_reps").insert({ ...d, org_id: s.org.id }).select("id").single();
  if (res.error) return fromDbError(res.error);
  const rid = res.data.id as string;
  await supabase.from("supplier_reps").delete().eq("rep_id", rid);
  if (supplier_ids.length) {
    const { error } = await supabase.from("supplier_reps").insert(supplier_ids.map((sid) => ({ supplier_id: sid, rep_id: rid, org_id: s.org.id })));
    if (error) return fromDbError(error);
  }
  refresh();
  return { ok: true, message: id ? "Representante atualizado." : "Representante cadastrado." };
}
export async function toggleRep(id: string, active: boolean): Promise<ActionResult> {
  const supabase = await createClient();
  const { error, count } = await supabase.from("sales_reps").update({ active }, { count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Sem permissão." };
  refresh();
  return { ok: true, message: active ? "Reativado." : "Desativado." };
}

// ------------------------------------------------------------------ Marcas
export async function saveBrand(input: { id?: string; name: string; notes?: string }): Promise<ActionResult> {
  const parsed = z.object({ id: z.uuid().optional(), name: z.string().trim().min(1, "Informe o nome.").max(80), notes: text(500) }).safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const s = await getSession();
  const supabase = await createClient();
  const { id, ...d } = parsed.data;
  const { error } = id ? await supabase.from("brands").update(d).eq("id", id) : await supabase.from("brands").insert({ ...d, org_id: s.org.id });
  if (error) return fromDbError(error);
  refresh();
  return { ok: true, message: id ? "Marca atualizada." : "Marca cadastrada." };
}
export async function toggleBrand(id: string, active: boolean): Promise<ActionResult> {
  const supabase = await createClient();
  const { error, count } = await supabase.from("brands").update({ active }, { count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Sem permissão." };
  refresh();
  return { ok: true, message: active ? "Marca reativada." : "Marca desativada." };
}

// ------------------------------------------------------------------ Pedidos
const itemSchema = z.object({
  product_id: uuidOrNull, brand_id: uuidOrNull, sku: text(60), description: z.string().trim().min(1, "Descreva o item.").max(200),
  color: text(40), size: text(20), quantity: z.coerce.number().int("Quantidade inteira.").min(1, "Mínimo 1.").max(99999),
  unit_cost: money("Custo inválido."), discount_pct: z.union([z.string(), z.number()]).optional().transform((v) => (v === undefined || v === "" ? 0 : parseBRL(v) ?? 0)).refine((v) => v >= 0 && v <= 100, "Desconto entre 0 e 100%."),
  retail_price: optMoney,
});
const poSchema = z.object({
  id: z.uuid().optional(), supplier_id: z.uuid("Selecione o fornecedor."), rep_id: uuidOrNull, collection_id: uuidOrNull, unit_id: uuidOrNull,
  order_date: isoDate, expected_delivery_date: optDate, discount_amount: optMoney.transform((v) => v ?? 0), freight: optMoney.transform((v) => v ?? 0),
  payment_days: days, payment_base: z.enum(["pedido", "entrega"]), payment_method: z.union([z.literal(""), pm]).optional(),
  notes: text(2000), submit: z.coerce.boolean().optional(), items: z.array(itemSchema).min(1, "Inclua ao menos um item."),
});
export type PurchaseOrderInput = z.input<typeof poSchema>;

export async function savePurchaseOrder(input: PurchaseOrderInput): Promise<ActionResult<{ id: string }>> {
  const parsed = poSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const s = await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_purchase_order", { p: { ...parsed.data, org_id: s.org.id } });
  if (error) return fromDbError(error);
  refresh();
  return { ok: true, message: parsed.data.submit ? "Pedido enviado para aprovação." : "Pedido salvo como rascunho.", data: { id: String(data) } };
}
export async function submitPurchaseOrder(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_purchase_order", { p_po: id });
  if (error) return fromDbError(error);
  refresh();
  return { ok: true, message: "Pedido enviado para aprovação." };
}
/** Aprovação SEMPRE manual, com confirmação explícita na interface. */
export async function approvePurchaseOrder(id: string, notes?: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("approve_purchase_order", { p_po: id, p_notes: notes || null });
  if (error) return fromDbError(error);
  refresh();
  return { ok: true, message: `Pedido aprovado. ${data} conta(s) a pagar criada(s) no Financeiro.` };
}
export async function cancelPurchaseOrder(id: string, reason: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_purchase_order", { p_po: id, p_reason: reason });
  if (error) return fromDbError(error);
  refresh();
  return { ok: true, message: "Pedido cancelado." };
}
export async function deleteDraft(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error, count } = await supabase.from("purchase_orders").delete({ count: "exact" }).eq("id", id).in("status", ["rascunho", "cancelado"]);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Só rascunhos ou cancelados podem ser excluídos." };
  refresh();
  return { ok: true, message: "Pedido excluído." };
}

// ------------------------------------------------------------------ Entregas
export async function registerDelivery(input: { po_id: string; delivery_date: string; invoice_number?: string; invoice_amount?: string; notes?: string; items: { po_item_id: string; quantity: number; damaged: number }[] }): Promise<ActionResult> {
  const parsed = z.object({ po_id: z.uuid(), delivery_date: isoDate, invoice_number: text(60), invoice_amount: optMoney, notes: text(500),
    items: z.array(z.object({ po_item_id: z.uuid(), quantity: z.coerce.number().int().min(0), damaged: z.coerce.number().int().min(0) }))
      .refine((a) => a.some((x) => x.quantity > 0), "Informe ao menos uma quantidade recebida.")
      .refine((a) => a.every((x) => x.damaged <= x.quantity), "Avariadas não podem passar do recebido.") }).safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const supabase = await createClient();
  const { error } = await supabase.rpc("register_delivery", { p: parsed.data });
  if (error) return fromDbError(error);
  refresh();
  return { ok: true, message: "Entrega registrada." };
}

// ------------------------------------------------------------------ Coleções
const collectionSchema = z.object({
  id: z.uuid().optional(), name: z.string().trim().min(2, "Informe o nome.").max(120),
  season: z.union([z.literal(""), z.enum(["verao", "inverno", "alto_verao", "meia_estacao", "festas", "volta_as_aulas", "outra"])]).optional().transform((v) => v || null),
  year: z.union([z.literal(""), z.coerce.number().int().min(2020).max(2100)]).optional().transform((v) => (v === "" ? null : v ?? null)),
  buy_start: optDate, buy_end: optDate, launch_date: optDate, end_date: optDate, budget: optMoney,
  status: z.enum(["planejada", "comprando", "lancada", "encerrada", "cancelada"]), notes: text(1000),
  brand_budgets: z.array(z.object({ brand_id: z.uuid(), amount: money() })).default([]),
});
export async function saveCollection(input: z.input<typeof collectionSchema>): Promise<ActionResult> {
  const parsed = collectionSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const s = await getSession();
  const supabase = await createClient();
  const { id, brand_budgets, ...d } = parsed.data;
  const res = id ? await supabase.from("collections").update(d).eq("id", id).select("id").single()
    : await supabase.from("collections").insert({ ...d, org_id: s.org.id }).select("id").single();
  if (res.error) return fromDbError(res.error);
  const cid = res.data.id as string;
  await supabase.from("collection_brand_budgets").delete().eq("collection_id", cid);
  const rows = brand_budgets.filter((b) => b.amount > 0);
  if (rows.length) {
    const { error } = await supabase.from("collection_brand_budgets").insert(rows.map((b) => ({ ...b, collection_id: cid, org_id: s.org.id })));
    if (error) return fromDbError(error);
  }
  refresh();
  return { ok: true, message: id ? "Coleção atualizada." : "Coleção criada." };
}

// ------------------------------------------------------------------ Negociações
const negotiationSchema = z.object({
  id: z.uuid().optional(), supplier_id: z.uuid("Selecione o fornecedor."), po_id: uuidOrNull, subject: z.string().trim().min(2, "Informe o assunto.").max(200),
  kind: z.enum(["desconto", "prazo", "troca", "bonificacao", "devolucao", "pedido_minimo", "renegociacao_divida", "exclusividade", "outro"]),
  status: z.enum(["aberta", "em_andamento", "fechada_com_acordo", "fechada_sem_acordo"]), savings: optMoney,
  started_on: isoDate, closed_on: optDate, next_step: text(300), next_step_date: optDate, notes: text(2000),
});
export async function saveNegotiation(input: z.input<typeof negotiationSchema>): Promise<ActionResult> {
  const parsed = negotiationSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const s = await getSession();
  const supabase = await createClient();
  const { id, ...d } = parsed.data;
  const { error } = id ? await supabase.from("negotiations").update(d).eq("id", id) : await supabase.from("negotiations").insert({ ...d, org_id: s.org.id });
  if (error) return fromDbError(error);
  refresh();
  return { ok: true, message: id ? "Negociação atualizada." : "Negociação registrada." };
}

// ------------------------------------------------------------------ Orçamento e OTB
export async function savePurchaseBudget(month: string, brandId: string | null, amount: string): Promise<ActionResult> {
  const parsed = z.object({ month: z.string().regex(/^\d{4}-\d{2}-01$/), brandId: z.uuid().nullable(), amount: money() }).safeParse({ month, brandId, amount });
  if (!parsed.success) return fromZod(parsed.error);
  const s = await getSession();
  const supabase = await createClient();
  let q = supabase.from("purchase_budgets").select("id").eq("org_id", s.org.id).eq("month", parsed.data.month);
  q = parsed.data.brandId ? q.eq("brand_id", parsed.data.brandId) : q.is("brand_id", null);
  const { data: existing } = await q.maybeSingle();
  const { error } = existing
    ? await supabase.from("purchase_budgets").update({ amount: parsed.data.amount }).eq("id", existing.id)
    : await supabase.from("purchase_budgets").insert({ org_id: s.org.id, month: parsed.data.month, brand_id: parsed.data.brandId, amount: parsed.data.amount });
  if (error) return fromDbError(error);
  refresh();
  return { ok: true, message: "Orçamento salvo." };
}
export async function setOtbParams(coverage: string, cmvPct: string): Promise<ActionResult> {
  const c = parseBRL(coverage), p = parseBRL(cmvPct);
  if (c === null || c < 0.5 || c > 12) return { ok: false, error: "Cobertura entre 0,5 e 12 meses." };
  if (p === null || p < 5 || p > 95) return { ok: false, error: "CMV entre 5% e 95%." };
  const s = await getSession();
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_otb_params", { p_org: s.org.id, p_coverage: c, p_cmv_pct: p });
  if (error) return fromDbError(error);
  refresh();
  return { ok: true, message: "Parâmetros do Open to Buy atualizados." };
}

// ------------------------------------------------------------------ Opções de formulário
export interface PurchasingOptions {
  suppliers: { id: string; name: string; payment_days: number[]; min_order: number | null }[];
  reps: { id: string; name: string }[]; brands: { id: string; name: string }[]; collections: { id: string; name: string }[];
  units: { id: string; name: string }[]; currentUnitId: string | null;
}
export async function getPurchasingOptions(): Promise<PurchasingOptions> {
  const s = await getSession();
  const supabase = await createClient();
  const [sp, rp, br, co] = await Promise.all([
    supabase.from("suppliers").select("id, name, payment_days, min_order").eq("org_id", s.org.id).eq("active", true).order("name"),
    supabase.from("sales_reps").select("id, name").eq("org_id", s.org.id).eq("active", true).order("name"),
    supabase.from("brands").select("id, name").eq("org_id", s.org.id).eq("active", true).order("name"),
    supabase.from("collections").select("id, name").eq("org_id", s.org.id).neq("status", "cancelada").order("launch_date", { ascending: false }),
  ]);
  return { suppliers: (sp.data ?? []).map((x) => ({ ...x, min_order: x.min_order === null ? null : Number(x.min_order) })), reps: rp.data ?? [],
    brands: br.data ?? [], collections: co.data ?? [], units: s.units, currentUnitId: s.unitId ?? s.units[0]?.id ?? null };
}
