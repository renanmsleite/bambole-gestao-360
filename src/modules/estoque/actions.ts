"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { fromDbError, fromZod, type ActionResult } from "@/lib/actions";
import { parseBRL } from "@/lib/format";
import { MAX_IMPORT_BYTES, readSpreadsheet } from "@/lib/finance/import";
import { buildGrade, buildProductPreview, type ProductImportRow, type ProductPreview } from "@/lib/stock";

const txt = (max = 200) => z.string().trim().max(max).optional().transform((v) => v || null);
const uuidOpt = z.union([z.literal(""), z.uuid()]).optional().transform((v) => v || null);
const money = z.union([z.string(), z.number()]).optional().transform((v) => (v === "" || v === undefined || v === null ? null : parseBRL(v)));
const intOpt = z.union([z.string(), z.number()]).optional().transform((v) => (v === "" || v === undefined || v === null ? null : Math.round(Number(String(v).replace(",", ".")))));
const date = z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.")]).optional().transform((v) => v || null);
const bool = z.union([z.boolean(), z.literal("on"), z.literal("true"), z.literal("false"), z.literal("")]).optional().transform((v) => v === true || v === "on" || v === "true");
const done = <T,>(m: string, data?: T): ActionResult<T> => { revalidatePath("/estoque", "layout"); return { ok: true, message: m, data }; };

// ------------------------------------------------------------------ produtos
const productSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome.").max(200), sku: txt(60), barcode: z.union([z.literal(""), z.string().trim().regex(/^[0-9A-Za-z-]{4,32}$/, "Código de barras inválido.")]).optional().transform((v) => v || null),
  brand_id: uuidOpt, supplier_id: uuidOpt, collection_id: uuidOpt, category: txt(60), subcategory: txt(60), model_code: txt(60),
  size: txt(10).transform((v) => v?.toUpperCase() ?? null), color: txt(40), cost_price: money, sale_price: money, promo_price: money, promo_until: date,
  description: txt(4000), first_entry_on: date, active: bool.optional(),
}).refine((p) => p.promo_price === null || p.sale_price === null || p.promo_price < p.sale_price, { path: ["promo_price"], message: "Promocional deve ser menor que o preço." });

export async function saveProduct(input: Record<string, unknown>, id?: string): Promise<ActionResult<{ id: string }>> {
  const p = productSchema.safeParse({ active: true, ...input });
  if (!p.success) return fromZod(p.error);
  const s = await getSession();
  const supabase = await createClient();
  const row = { ...p.data };
  // Custo só é editado por quem vê custos; no cadastro novo, o custo inicial entra aqui e passa a ser médio nas entradas
  if (!can(s.permissions, "estoque.custos")) delete (row as Partial<typeof row>).cost_price;
  if (id) {
    const { error } = await supabase.from("products").update(row).eq("id", id).eq("org_id", s.org.id);
    return error ? fromDbError(error) : done("Produto atualizado.", { id });
  }
  const { data, error } = await supabase.from("products").insert({ ...row, org_id: s.org.id }).select("id").single();
  return error ? fromDbError(error) : done("Produto cadastrado.", { id: data.id });
}

const gradeSchema = z.object({ base_sku: z.string().trim().min(2, "Informe o SKU base.").max(40), name: z.string().trim().min(2).max(200),
  sizes: z.array(z.string()).default([]), colors: z.string().optional().transform((v) => (v ?? "").split(/[;,]/).map((x) => x.trim()).filter(Boolean).slice(0, 12)),
  brand_id: uuidOpt, supplier_id: uuidOpt, collection_id: uuidOpt, category: txt(60), subcategory: txt(60), cost_price: money, sale_price: money, description: txt(4000) });
export async function createGrade(input: Record<string, unknown>): Promise<ActionResult<{ id: string }>> {
  const p = gradeSchema.safeParse(input);
  if (!p.success) return fromZod(p.error);
  const vars = buildGrade(p.data.base_sku, p.data.sizes, p.data.colors);
  if (vars.length < 2) return { ok: false, error: "Escolha ao menos dois tamanhos ou cores para formar a grade." };
  if (vars.length > 120) return { ok: false, error: "Grade muito grande (máximo 120 variações)." };
  const s = await getSession();
  const supabase = await createClient();
  const { colors: _c, sizes: _s, base_sku, ...rest } = p.data;
  void _c; void _s;
  const rows = vars.map((v) => ({ ...rest, org_id: s.org.id, model_code: base_sku.toUpperCase(), sku: v.sku, size: v.size, color: v.color,
    cost_price: can(s.permissions, "estoque.custos") ? rest.cost_price : null }));
  const { data, error } = await supabase.from("products").insert(rows).select("id");
  if (error) return fromDbError(error);
  return done(`${data.length} variações criadas no modelo ${base_sku.toUpperCase()}.`, { id: data[0]!.id });
}

export async function setProductActive(id: string, active: boolean): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.from("products").update({ active }).eq("id", id);
  return error ? fromDbError(error) : done(active ? "Produto reativado." : "Produto inativado.");
}

const levelSchema = z.object({ product_id: z.uuid(), unit_id: z.uuid(), min_qty: intOpt.transform((v) => Math.max(0, v ?? 0)), location: txt(60) });
export async function saveLevelSettings(input: Record<string, unknown>): Promise<ActionResult> {
  const p = levelSchema.safeParse(input);
  if (!p.success) return fromZod(p.error);
  const s = await getSession();
  const supabase = await createClient();
  const { data: cur } = await supabase.from("stock_levels").select("product_id").eq("product_id", p.data.product_id).eq("unit_id", p.data.unit_id).maybeSingle();
  const { error } = cur ? await supabase.from("stock_levels").update({ min_qty: p.data.min_qty, location: p.data.location }).eq("product_id", p.data.product_id).eq("unit_id", p.data.unit_id)
    : await supabase.from("stock_levels").insert({ ...p.data, org_id: s.org.id, quantity: 0 });
  return error ? fromDbError(error) : done("Mínimo e localização salvos.");
}

const refSchema = z.object({ product_id: z.uuid(), source: z.enum(["erp", "ecommerce", "tray", "outro"]), external_id: z.string().trim().min(1).max(120) });
export async function addExternalRef(input: Record<string, unknown>): Promise<ActionResult> {
  const p = refSchema.safeParse(input);
  if (!p.success) return fromZod(p.error);
  const s = await getSession();
  const supabase = await createClient();
  const { error } = await supabase.from("product_external_refs").insert({ ...p.data, org_id: s.org.id });
  return error ? fromDbError(error) : done("Código externo vinculado.");
}

// ------------------------------------------------------------------ movimentações
const opSchema = z.object({
  kind: z.enum(["entrada", "saida", "transferencia", "devolucao_fornecedor", "devolucao_cliente", "troca", "ajuste"]),
  unit_id: z.uuid("Escolha a unidade."), to_unit_id: uuidOpt, reason: txt(120), document: txt(80), supplier_id: uuidOpt, customer_id: uuidOpt, notes: txt(500),
  items: z.array(z.object({ product_id: z.uuid(), quantity: intOpt, new_quantity: intOpt, unit_cost: money, product_out_id: uuidOpt })).min(1, "Inclua ao menos um produto.").max(300),
});
export async function registerOperation(input: Record<string, unknown>): Promise<ActionResult<{ id: string }>> {
  const p = opSchema.safeParse(input);
  if (!p.success) return fromZod(p.error);
  const s = await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("register_stock_operation", { p: { ...p.data, org_id: s.org.id } });
  return error ? fromDbError(error) : done("Movimentação registrada.", { id: data as string });
}

// ------------------------------------------------------------------ reservas
const resSchema = z.object({ product_id: z.uuid(), unit_id: z.uuid(), quantity: intOpt.refine((v) => (v ?? 0) > 0, "Quantidade maior que zero."),
  customer_id: uuidOpt, reason: z.enum(["cliente", "ecommerce", "whatsapp", "condicional", "vitrine", "outro"]), expires_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a validade."), notes: txt(300) });
export async function createReservation(input: Record<string, unknown>): Promise<ActionResult<{ id: string }>> {
  const p = resSchema.safeParse(input);
  if (!p.success) return fromZod(p.error);
  const s = await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase.from("stock_reservations").insert({ ...p.data, org_id: s.org.id }).select("id").single();
  return error ? fromDbError(error) : done("Peça reservada.", { id: data.id });
}
export async function closeReservation(id: string, status: "convertida" | "cancelada"): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.from("stock_reservations").update({ status }).eq("id", id).eq("status", "ativa");
  return error ? fromDbError(error) : done(status === "convertida" ? "Reserva marcada como vendida. Registre a venda no Comercial para baixar o estoque." : "Reserva cancelada.");
}

// ------------------------------------------------------------------ inventário
export async function openCount(input: { unit_id: string; name: string; brand_id?: string; category?: string; zero_missing?: boolean }): Promise<ActionResult<{ id: string }>> {
  const s = await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("open_stock_count", { p_org: s.org.id, p_unit: input.unit_id, p_name: input.name, p_brand: input.brand_id || null,
    p_category: input.category || null, p_zero_missing: Boolean(input.zero_missing) });
  return error ? fromDbError(error) : done("Inventário aberto.", { id: data as string });
}
export async function countItem(countId: string, code: string, qty: number, add: boolean): Promise<ActionResult<{ id: string; counted: number; name: string }>> {
  const s = await getSession();
  const supabase = await createClient();
  const c = code.trim();
  let productId = /^[0-9a-f-]{36}$/i.test(c) ? c : null;
  let name = "";
  if (!productId) {
    const { data } = await supabase.from("products").select("id, name, size").eq("org_id", s.org.id).or(`barcode.eq.${c.replace(/[,()]/g, "")},sku.ilike.${c.replace(/[,()%]/g, "")}`).limit(2);
    if (!data?.length) return { ok: false, error: `Código "${c}" não encontrado.` };
    if (data.length > 1) return { ok: false, error: "Código ambíguo: use o código de barras." };
    productId = data[0]!.id; name = `${data[0]!.name}${data[0]!.size ? ` (${data[0]!.size})` : ""}`;
  }
  const { data, error } = await supabase.rpc("count_stock_item", { p_count: countId, p_product: productId, p_counted: Math.max(0, Math.round(qty)), p_add: add });
  if (error) return fromDbError(error);
  revalidatePath(`/estoque/inventario/${countId}`);
  return { ok: true, data: { id: productId as string, counted: Number(data), name } };
}
export async function closeCount(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("close_stock_count", { p_count: id });
  if (error) return fromDbError(error);
  const r = data as { itens_ajustados: number; sobras: number; faltas: number };
  return done(`Inventário fechado: ${r.itens_ajustados} produto(s) ajustado(s), ${r.sobras} sobra(s) e ${r.faltas} falta(s).`);
}
export async function cancelCount(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.from("stock_counts").update({ status: "cancelado", closed_at: new Date().toISOString() }).eq("id", id).eq("status", "aberto");
  return error ? fromDbError(error) : done("Inventário cancelado sem ajustes.");
}

// ------------------------------------------------------------------ regras
const settingsSchema = z.object({ stock_target_coverage_days: intOpt.transform((v) => v ?? 45), stock_lead_time_days: intOpt.transform((v) => v ?? 20),
  stock_variable_cost_pct: money, stale_stock_days: intOpt.transform((v) => v ?? 60) });
export async function saveStockSettings(input: Record<string, unknown>): Promise<ActionResult> {
  const p = settingsSchema.safeParse(input);
  if (!p.success) return fromZod(p.error);
  const s = await getSession();
  if (!["proprietario", "administrador"].includes(s.role)) return { ok: false, error: "Somente proprietários e administradores alteram as regras." };
  const supabase = await createClient();
  const { error } = await supabase.from("organizations").update(p.data).eq("id", s.org.id);
  return error ? fromDbError(error) : done("Regras do estoque salvas.");
}

// ------------------------------------------------------------------ importação
export async function previewProductImport(form: FormData): Promise<ActionResult<{ rows: ProductPreview[]; summary: { ok: number; erro: number; duplicado: number; pecas: number } }>> {
  const s = await getSession();
  if (!can(s.permissions, "estoque.importacao", "create")) return { ok: false, error: "Sem permissão para importar produtos." };
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Selecione um arquivo." };
  if (file.size > MAX_IMPORT_BYTES) return { ok: false, error: "Arquivo maior que 5 MB." };
  try { return { ok: true, data: buildProductPreview(await readSpreadsheet(file.name, await file.arrayBuffer(), 10000)) }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}
type ImportResult = { criados: number; atualizados: number; ignorados: number; movimentados: number; erros: { linha: number; erro: string }[]; avisos: { linha: number; aviso: string }[] };
export async function confirmProductImport(input: { rows: ProductImportRow[]; unitId: string; mode: "criar_atualizar" | "so_criar" | "so_atualizar"; stockMode: "definir" | "somar" | "ignorar";
  source: "planilha" | "erp" | "ecommerce" | "tray"; fileName: string }): Promise<ActionResult<ImportResult>> {
  const s = await getSession();
  if (!can(s.permissions, "estoque.importacao", "create")) return { ok: false, error: "Sem permissão para importar produtos." };
  if (!input.rows.length || input.rows.length > 10000) return { ok: false, error: "Envie de 1 a 10.000 produtos." };
  const supabase = await createClient();
  const t: ImportResult = { criados: 0, atualizados: 0, ignorados: 0, movimentados: 0, erros: [], avisos: [] };
  for (let i = 0; i < input.rows.length; i += 1000) {
    const { data, error } = await supabase.rpc("import_products", { p_org: s.org.id, p_unit: input.unitId, p_rows: input.rows.slice(i, i + 1000), p_mode: input.mode,
      p_stock_mode: input.stockMode, p_source: input.source, p_file: input.fileName.slice(0, 200) });
    if (error) return fromDbError(error);
    const r = data as ImportResult;
    t.criados += r.criados; t.atualizados += r.atualizados; t.ignorados += r.ignorados; t.movimentados += r.movimentados;
    t.erros.push(...r.erros.map((e) => ({ ...e, linha: e.linha + i }))); t.avisos.push(...r.avisos.map((e) => ({ ...e, linha: e.linha + i })));
  }
  return done(`${t.criados} produto(s) novo(s), ${t.atualizados} atualizado(s), ${t.movimentados} saldo(s) movimentado(s).`, t);
}
