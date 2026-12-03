"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { fromDbError, fromZod, type ActionResult } from "@/lib/actions";
import { localToISO, saleSchema, type SaleInput, PAYMENT_METHODS } from "@/lib/schemas";
import { parseBRL } from "@/lib/format";
import { MAX_IMPORT_BYTES, readSpreadsheet } from "@/lib/finance/import";
import { buildSalesPreview, type ImportSale, type SalePreview } from "@/lib/commercial/import";
import { toImportPayload } from "@/lib/commercial/erp/adapter";

const done = (message: string, paths: string[] = ["/comercial"]): ActionResult => { paths.forEach((p) => revalidatePath(p, "layout")); return { ok: true, message }; };
const uuid = z.uuid();

// ------------------------------------------------------------------ Vendas
export async function registerSale(input: SaleInput): Promise<ActionResult<{ id: string }>> {
  const parsed = saleSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const s = await getSession();
  const d = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("register_sale", {
    p: {
      org_id: s.org.id, unit_id: d.unit_id, sold_at: localToISO(d.date, d.time), channel_id: d.channel_id,
      customer_id: d.customer_id, customer_name: d.customer_name, customer_phone: d.customer_phone,
      seller_id: d.seller_id ?? s.user.id, salesperson_id: d.salesperson_id, campaign_id: d.campaign_id,
      credit_return_id: d.credit_return_id, credit_used: d.credit_used, cashback_used: d.cashback_used,
      payment_method: d.payment_method, installments: d.installments, discount: d.discount, notes: d.notes, items: d.items,
    },
  });
  if (error) return fromDbError(error);
  revalidatePath("/", "layout");
  return { ok: true, message: "Venda registrada.", data: { id: String(data) } };
}

export interface CashbackInfo { ativo: boolean; saldo: number; max_pct: number; proximo_vencimento: string | null }

/** Saldo de cashback que o cliente pode usar no caixa (regras validadas de novo no banco ao registrar). */
export async function getCashbackForSale(customerId: string): Promise<ActionResult<CashbackInfo>> {
  if (!uuid.safeParse(customerId).success) return { ok: false, error: "Cliente inválido." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("cashback_for_sale", { p_customer: customerId });
  if (error) return fromDbError(error);
  const d = (data ?? {}) as Record<string, unknown>;
  return { ok: true, data: { ativo: Boolean(d.ativo), saldo: Number(d.saldo ?? 0), max_pct: Number(d.max_pct ?? 0), proximo_vencimento: (d.proximo_vencimento as string) ?? null } };
}

export async function cancelSale(id: string, reason: string, refund = true): Promise<ActionResult> {
  if (!uuid.safeParse(id).success) return { ok: false, error: "Venda inválida." };
  if (reason.trim().length < 3) return { ok: false, error: "Informe o motivo do cancelamento.", fieldErrors: { reason: "Informe o motivo." } };
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_sale", { p_sale: id, p_reason: reason.trim(), p_refund: refund });
  if (error) return fromDbError(error);
  revalidatePath("/", "layout");
  return { ok: true, message: "Venda cancelada." };
}

const returnSchema = z.object({
  sale_id: uuid, kind: z.enum(["devolucao", "troca"]), return_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."),
  reason: z.string().trim().min(3, "Informe o motivo.").max(300), notes: z.string().trim().max(500).optional(),
  refund_amount: z.union([z.string(), z.number()]).transform((v) => parseBRL(v) ?? 0),
  refund_method: z.union([z.literal(""), z.enum(PAYMENT_METHODS.map(([v]) => v) as [string, ...string[]])]).optional(),
  items: z.array(z.object({ sale_item_id: uuid, quantity: z.coerce.number().int().min(1), restock: z.boolean() })).min(1, "Selecione ao menos um item."),
});
export async function registerReturn(input: z.input<typeof returnSchema>): Promise<ActionResult<{ id: string }>> {
  const parsed = returnSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("register_return", { p: parsed.data });
  if (error) return fromDbError(error);
  revalidatePath("/", "layout");
  return { ok: true, message: parsed.data.kind === "troca" ? "Troca registrada." : "Devolução registrada.", data: { id: String(data) } };
}

// ------------------------------------------------------------------ Importação
export interface SalesImportPreview { sales: SalePreview[]; warnings: string[]; summary: { ok: number; erro: number; duplicado: number; linhas: number } }

export async function previewSalesImport(form: FormData): Promise<ActionResult<SalesImportPreview>> {
  const s = await getSession();
  if (!can(s.permissions, "comercial.importacao", "create")) return { ok: false, error: "Sem permissão para importar vendas." };
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Selecione um arquivo." };
  if (file.size > MAX_IMPORT_BYTES) return { ok: false, error: "Arquivo maior que 5 MB." };
  try {
    const rows = await readSpreadsheet(file.name, await file.arrayBuffer(), 20000);
    const docs = [...new Set(rows.map((r) => r.documento || r.numero || r.nf || r.cupom || r.pedido || r.venda || "").filter(Boolean))];
    const existing = new Set<string>();
    const supabase = await createClient();
    for (let i = 0; i < docs.length; i += 500) {
      const { data } = await supabase.from("sales").select("external_id").eq("org_id", s.org.id).eq("source", "importacao").in("external_id", docs.slice(i, i + 500));
      (data ?? []).forEach((d) => d.external_id && existing.add(d.external_id));
    }
    const { sales, warnings } = buildSalesPreview(rows, existing);
    return { ok: true, data: { sales, warnings, summary: { ok: sales.filter((x) => x.status === "ok").length, erro: sales.filter((x) => x.status === "erro").length,
      duplicado: sales.filter((x) => x.status === "duplicado").length, linhas: rows.length } } };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function confirmSalesImport(input: { sales: ImportSale[]; unitId: string; generateFinance: boolean; applyStock: boolean; fileName: string }):
  Promise<ActionResult<{ created: number; skipped: number; errors: { index: number; external_id: string | null; level: string; message: string }[] }>> {
  const s = await getSession();
  if (!can(s.permissions, "comercial.importacao", "create")) return { ok: false, error: "Sem permissão para importar vendas." };
  if (!uuid.safeParse(input.unitId).success) return { ok: false, error: "Selecione a unidade." };
  if (input.sales.length === 0) return { ok: false, error: "Nenhuma venda válida para importar." };
  if (input.sales.length > 6000) return { ok: false, error: "Máximo de 6.000 vendas por arquivo." };
  const supabase = await createClient();
  let created = 0, skipped = 0;
  const errors: { index: number; external_id: string | null; level: string; message: string }[] = [];
  for (let i = 0; i < input.sales.length; i += 500) {
    const chunk = input.sales.slice(i, i + 500).map((x) => toImportPayload(x, (d, t) => localToISO(d, t ?? "12:00")));
    const { data, error } = await supabase.rpc("import_sales", { p_org: s.org.id, p_unit: input.unitId, p_sales: chunk,
      p_options: { generate_finance: input.generateFinance, apply_stock: input.applyStock, file_name: input.fileName.slice(0, 200) } });
    if (error) return fromDbError(error);
    const r = data as { created: number; skipped: number; errors: { index: number; external_id: string | null; level: string; message: string }[] };
    created += r.created; skipped += r.skipped;
    errors.push(...r.errors.map((e) => ({ ...e, index: e.index + i })));
  }
  revalidatePath("/", "layout");
  return { ok: true, message: `${created} venda(s) importada(s).`, data: { created, skipped, errors } };
}

// ------------------------------------------------------------------ Metas
const goalSchema = z.object({
  id: z.uuid().optional(),
  period_type: z.enum(["dia", "semana", "mes", "ano"]),
  period_start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."),
  dimension: z.enum(["geral", "vendedor", "canal", "marca", "campanha"]),
  target_id: z.string().optional(),
  unit_id: z.union([z.literal(""), z.uuid()]).optional().transform((v) => v || null),
  amount: z.union([z.string(), z.number()]).transform((v) => parseBRL(v) ?? 0).refine((v) => v > 0, "Informe um valor maior que zero."),
  notes: z.string().trim().max(300).optional(),
}).superRefine((g, ctx) => {
  if (g.dimension !== "geral" && !g.target_id) ctx.addIssue({ code: "custom", path: ["target_id"], message: "Selecione o alvo da meta." });
});

/** Alinha a data ao início do período (segunda-feira, dia 1 ou 1º de janeiro). */
function alignStart(type: string, iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  if (type === "mes") return `${y}-${String(m).padStart(2, "0")}-01`;
  if (type === "ano") return `${y}-01-01`;
  if (type === "semana") {
    const dt = new Date(Date.UTC(y!, m! - 1, d!));
    dt.setUTCDate(dt.getUTCDate() - ((dt.getUTCDay() + 6) % 7));
    return dt.toISOString().slice(0, 10);
  }
  return iso;
}

export async function saveGoal(input: z.input<typeof goalSchema>): Promise<ActionResult> {
  const parsed = goalSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const s = await getSession();
  const g = parsed.data;
  const target = g.dimension === "geral" ? null : g.target_id!;
  const row = {
    org_id: s.org.id, unit_id: g.unit_id, period_type: g.period_type, period_start: alignStart(g.period_type, g.period_start), dimension: g.dimension,
    seller_id: g.dimension === "vendedor" ? target : null, channel_id: g.dimension === "canal" ? target : null,
    brand_id: g.dimension === "marca" ? target : null, campaign_id: g.dimension === "campanha" ? target : null,
    amount: g.amount, notes: g.notes || null,
  };
  const supabase = await createClient();
  const { error } = g.id ? await supabase.from("commercial_goals").update(row).eq("id", g.id) : await supabase.from("commercial_goals").insert(row);
  if (error) return error.code === "23505" ? { ok: false, error: "Já existe uma meta para esse período e alvo. Edite a existente." } : fromDbError(error);
  return done("Meta salva.", ["/comercial", "/"]);
}

export async function deleteGoal(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error, count } = await supabase.from("commercial_goals").delete({ count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Você não tem permissão para excluir esta meta." };
  return done("Meta excluída.", ["/comercial", "/"]);
}

// ------------------------------------------------------------------ Cadastros
const sellerSchema = z.object({ id: z.uuid().optional(), name: z.string().trim().min(2, "Informe o nome.").max(120),
  user_id: z.union([z.literal(""), z.uuid()]).optional().transform((v) => v || null),
  commission_pct: z.union([z.string(), z.number()]).optional().transform((v) => parseBRL(v ?? "0") ?? 0).refine((v) => v >= 0 && v <= 100, "Entre 0 e 100.") });
export async function saveSeller(input: z.input<typeof sellerSchema>): Promise<ActionResult> {
  const parsed = sellerSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const s = await getSession();
  const { id, ...row } = parsed.data;
  const supabase = await createClient();
  const { error } = id ? await supabase.from("sellers").update(row).eq("id", id) : await supabase.from("sellers").insert({ ...row, org_id: s.org.id });
  if (error) return error.code === "23505" ? { ok: false, error: "Já existe um vendedor com esse nome." } : fromDbError(error);
  return done("Vendedor salvo.");
}
export async function toggleSeller(id: string, active: boolean): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.from("sellers").update({ active }).eq("id", id);
  return error ? fromDbError(error) : done(active ? "Vendedor reativado." : "Vendedor desativado.");
}

export async function setChannelKind(id: string, kind: "loja_fisica" | "whatsapp" | "ecommerce" | "outro"): Promise<ActionResult> {
  if (!["loja_fisica", "whatsapp", "ecommerce", "outro"].includes(kind)) return { ok: false, error: "Tipo inválido." };
  const supabase = await createClient();
  const { error, count } = await supabase.from("sales_channels").update({ kind }, { count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Você não tem permissão para alterar canais." };
  return done("Tipo do canal atualizado.");
}

const calendarSchema = z.object({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."), is_open: z.boolean(),
  description: z.string().trim().min(2, "Descreva (ex.: Natal).").max(120), unit_id: z.union([z.literal(""), z.uuid()]).optional().transform((v) => v || null) });
export async function saveCalendarDay(input: z.input<typeof calendarSchema>): Promise<ActionResult> {
  const parsed = calendarSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const s = await getSession();
  const supabase = await createClient();
  const { error } = await supabase.from("business_calendar").insert({ ...parsed.data, org_id: s.org.id });
  if (error) return error.code === "23505" ? { ok: false, error: "Essa data já está no calendário." } : fromDbError(error);
  return done("Data adicionada ao calendário.");
}
export async function deleteCalendarDay(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error, count } = await supabase.from("business_calendar").delete({ count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  return count ? done("Data removida.") : { ok: false, error: "Sem permissão para remover." };
}
export async function setWorkingWeekdays(days: number[]): Promise<ActionResult> {
  const clean = [...new Set(days)].filter((d) => d >= 1 && d <= 7).sort();
  if (clean.length === 0) return { ok: false, error: "Selecione ao menos um dia de funcionamento." };
  const s = await getSession();
  if (!can(s.permissions, "configuracoes", "edit")) return { ok: false, error: "Só quem administra as configurações altera os dias de funcionamento." };
  const supabase = await createClient();
  const { error } = await supabase.from("organizations").update({ working_weekdays: clean }).eq("id", s.org.id);
  return error ? fromDbError(error) : done("Dias de funcionamento atualizados.", ["/comercial", "/"]);
}

const trafficSchema = z.object({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."), unit_id: z.uuid("Selecione a unidade."),
  channel_id: z.union([z.literal(""), z.uuid()]).optional().transform((v) => v || null),
  attendances: z.coerce.number().int("Número inteiro.").min(0).max(100000), visitors: z.union([z.literal(""), z.coerce.number().int().min(0)]).optional().transform((v) => (v === "" || v === undefined ? null : v)),
  notes: z.string().trim().max(200).optional() });
export async function saveTraffic(input: z.input<typeof trafficSchema>): Promise<ActionResult> {
  const parsed = trafficSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const s = await getSession();
  const supabase = await createClient();
  const { error } = await supabase.from("store_traffic").insert({ ...parsed.data, notes: parsed.data.notes || null, org_id: s.org.id });
  if (error) return error.code === "23505" ? { ok: false, error: "Já existe registro de fluxo para essa data, unidade e canal." } : fromDbError(error);
  return done("Fluxo registrado.");
}
export async function deleteTraffic(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error, count } = await supabase.from("store_traffic").delete({ count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  return count ? done("Registro removido.") : { ok: false, error: "Sem permissão para remover." };
}
