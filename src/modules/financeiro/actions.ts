"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { fromDbError, fromZod, type ActionResult } from "@/lib/actions";
import { entrySchema, PAYMENT_METHODS, type PaymentMethod } from "@/lib/schemas";
import { parseBRL, todayISO } from "@/lib/format";
import {
  readSpreadsheet, validateStatement, validateTitles, MAX_IMPORT_BYTES,
  type PreviewRow, type StatementRow, type TitleRow,
} from "@/lib/finance/import";

const refresh = () => { revalidatePath("/financeiro", "layout"); revalidatePath("/"); };
const uuidOrNull = z.union([z.literal(""), z.uuid()]).optional().nullable().transform((v) => v || null);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.");
const money = (msg = "Valor inválido.") => z.union([z.string(), z.number()]).transform((v, ctx) => {
  const n = parseBRL(v);
  if (n === null || n < 0) { ctx.addIssue({ code: "custom", message: msg }); return z.NEVER; }
  return Math.round(n * 100) / 100;
});
const optMoney = z.union([z.string(), z.number()]).optional().transform((v) => (v === undefined || v === "" ? 0 : parseBRL(v) ?? 0));
const pm = z.enum(PAYMENT_METHODS.map((p) => p[0]) as [PaymentMethod, ...PaymentMethod[]]);

// ------------------------------------------------------------------ Opções de formulário
export interface FinanceOptions {
  units: { id: string; name: string }[];
  categories: { id: string; name: string; kind: "pagar" | "receber"; dre_group: string }[];
  suppliers: { id: string; name: string }[];
  costCenters: { id: string; name: string }[];
  accounts: { id: string; name: string }[];
  acquirers: { id: string; name: string }[];
  currentUnitId: string | null;
}
export async function getFinanceOptions(): Promise<FinanceOptions> {
  const s = await getSession();
  const supabase = await createClient();
  const org = s.org.id;
  const [c, sp, cc, a, aq] = await Promise.all([
    supabase.from("financial_categories").select("id, name, kind, dre_group").eq("org_id", org).eq("active", true).order("name"),
    supabase.from("suppliers").select("id, name").eq("org_id", org).eq("active", true).order("name"),
    supabase.from("cost_centers").select("id, name").eq("org_id", org).eq("active", true).order("name"),
    supabase.from("financial_accounts").select("id, name").eq("org_id", org).eq("active", true).order("name"),
    supabase.from("card_acquirers").select("id, name").eq("org_id", org).eq("active", true).order("name"),
  ]);
  return { units: s.units, categories: (c.data ?? []) as FinanceOptions["categories"], suppliers: sp.data ?? [], costCenters: cc.data ?? [],
    accounts: a.data ?? [], acquirers: aq.data ?? [], currentUnitId: s.unitId };
}

// ------------------------------------------------------------------ Títulos
const titleSchema = z.object({
  kind: z.enum(["pagar", "receber"]),
  description: z.string().trim().min(2, "Descreva o lançamento.").max(200),
  supplier_id: uuidOrNull, counterparty: z.string().trim().max(160).optional(),
  category_id: uuidOrNull, cost_center_id: uuidOrNull, account_id: uuidOrNull, unit_id: uuidOrNull,
  amount: money().refine((v) => v > 0, "Informe um valor maior que zero."),
  installments: z.coerce.number().int().min(1).max(120).default(1),
  interval_days: z.coerce.number().int().min(0).max(365).default(0),
  first_due_date: isoDate, issue_date: z.union([z.literal(""), isoDate]).optional(),
  competence_date: z.union([z.literal(""), isoDate]).optional(),
  competence_mode: z.enum(["unica", "parcela"]).default("parcela"),
  payment_method: z.union([z.literal(""), pm]).optional(),
  barcode: z.string().trim().max(60).optional(), document_number: z.string().trim().max(60).optional(),
  fine_pct: optMoney, interest_month_pct: optMoney,
  notes: z.string().trim().max(1000).optional(),
  paid: z.coerce.boolean().optional(), paid_at: z.union([z.literal(""), isoDate]).optional(),
});
export type TitleInput = z.input<typeof titleSchema>;

export async function createTitles(input: TitleInput): Promise<ActionResult<{ ids: string[] }>> {
  const parsed = titleSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const s = await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_financial_entries", { p: { ...parsed.data, org_id: s.org.id } });
  if (error) return fromDbError(error);
  refresh();
  const n = parsed.data.installments;
  return { ok: true, message: n > 1 ? `${n} parcelas criadas.` : "Lançamento criado.", data: { ids: data as string[] } };
}

/** Compatível com o cadastro rápido da Central. */
export async function createEntry(input: z.input<typeof entrySchema>): Promise<ActionResult<{ ids: string[] }>> {
  const parsed = entrySchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const d = parsed.data;
  return createTitles({ kind: d.kind, description: d.description, counterparty: d.counterparty, category_id: d.category_id ?? "",
    account_id: d.account_id ?? "", unit_id: d.unit_id ?? "", amount: d.amount, first_due_date: d.due_date,
    competence_date: d.competence_date ?? "", payment_method: d.payment_method ?? "", notes: d.notes,
    paid: d.already_paid, paid_at: d.already_paid ? todayISO() : "" });
}

const editSchema = z.object({
  id: z.uuid(), description: z.string().trim().min(2).max(200), supplier_id: uuidOrNull, counterparty: z.string().trim().max(160).optional(),
  category_id: uuidOrNull, cost_center_id: uuidOrNull, account_id: uuidOrNull,
  amount: money().refine((v) => v > 0, "Informe um valor maior que zero."),
  due_date: isoDate, issue_date: z.union([z.literal(""), isoDate]).optional(), competence_date: isoDate,
  payment_method: z.union([z.literal(""), pm]).optional(), barcode: z.string().trim().max(60).optional(),
  document_number: z.string().trim().max(60).optional(), fine_pct: optMoney, interest_month_pct: optMoney, notes: z.string().trim().max(1000).optional(),
});
export async function updateTitle(input: z.input<typeof editSchema>): Promise<ActionResult> {
  const parsed = editSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const { id, ...d } = parsed.data;
  const supabase = await createClient();
  const { data: cur } = await supabase.from("financial_entries").select("paid_amount, status").eq("id", id).maybeSingle();
  if (!cur) return { ok: false, error: "Lançamento não encontrado ou sem permissão." };
  if (["cancelado", "renegociado"].includes(cur.status)) return { ok: false, error: "Lançamentos cancelados ou renegociados não podem ser editados." };
  if (d.amount < Number(cur.paid_amount ?? 0)) return { ok: false, error: "O valor não pode ser menor que o já pago." };
  const { error, count } = await supabase.from("financial_entries").update({
    ...d, issue_date: d.issue_date || null, payment_method: d.payment_method || null, counterparty: d.counterparty || null,
    barcode: d.barcode || null, document_number: d.document_number || null, notes: d.notes || null,
  }, { count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Sem permissão para editar." };
  refresh();
  return { ok: true, message: "Lançamento atualizado." };
}

const paymentSchema = z.object({
  entry_id: z.uuid(), paid_at: isoDate, amount: money().refine((v) => v > 0, "Informe o valor."),
  interest: optMoney, fine: optMoney, discount: optMoney, account_id: uuidOrNull,
  payment_method: z.union([z.literal(""), pm]).optional(), notes: z.string().trim().max(500).optional(),
  close_divergence: z.coerce.boolean().optional(),
});
export async function registerPayment(input: z.input<typeof paymentSchema>): Promise<ActionResult> {
  const parsed = paymentSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const d = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("register_payment", {
    p_entry: d.entry_id, p_paid_at: d.paid_at, p_amount: d.amount, p_interest: d.interest, p_fine: d.fine, p_discount: d.discount,
    p_account: d.account_id, p_method: d.payment_method || null, p_notes: d.notes || null, p_close_divergence: Boolean(d.close_divergence),
  });
  if (error) return fromDbError(error);
  refresh();
  return { ok: true, message: d.close_divergence ? "Recebimento baixado com divergência registrada." : "Pagamento registrado." };
}

export async function deletePayment(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error, count } = await supabase.from("financial_payments").delete({ count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Sem permissão para estornar pagamentos." };
  refresh();
  return { ok: true, message: "Pagamento estornado. O título foi reaberto." };
}

export async function listPayments(entryId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("financial_payments")
    .select("id, paid_at, amount, interest, fine, discount, total_paid, is_divergence, notes, payment_method, financial_accounts(name)")
    .eq("entry_id", entryId).order("paid_at");
  return (data ?? []).map((p) => ({ ...p, account: (Array.isArray(p.financial_accounts) ? p.financial_accounts[0] : p.financial_accounts)?.name ?? null }));
}

export async function cancelTitle(id: string, reason: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_entry", { p_entry: id, p_reason: reason });
  if (error) return fromDbError(error);
  refresh();
  return { ok: true, message: "Lançamento cancelado." };
}

export async function settleEntry(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("settle_entry", { p_entry: id });
  if (error) return fromDbError(error);
  refresh();
  return { ok: true, message: "Baixa registrada." };
}

// ------------------------------------------------------------------ Anexos (documento / comprovante)
export async function registerAttachment(input: { entry_id: string; storage_path: string; file_name: string; mime_type: string; size_bytes: number; category: "documento" | "comprovante" }): Promise<ActionResult> {
  const s = await getSession();
  if (!input.storage_path.startsWith(`${s.org.id}/financial_entry/${input.entry_id}/`)) return { ok: false, error: "Caminho de arquivo inválido." };
  const supabase = await createClient();
  const { error } = await supabase.from("attachments").insert({ org_id: s.org.id, entity_type: "financial_entry", entity_id: input.entry_id,
    storage_path: input.storage_path, file_name: input.file_name.slice(0, 200), mime_type: input.mime_type, size_bytes: input.size_bytes, category: input.category });
  if (error) return fromDbError(error);
  refresh();
  return { ok: true, message: "Arquivo anexado." };
}
export async function listAttachments(entryId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("attachments").select("id, file_name, category, storage_path, created_at, size_bytes")
    .eq("entity_type", "financial_entry").eq("entity_id", entryId).order("created_at");
  return data ?? [];
}
export async function attachmentUrl(path: string): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase.storage.from("attachments").createSignedUrl(path, 120);
  return data?.signedUrl ?? null;
}
export async function deleteAttachment(id: string, path: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error, count } = await supabase.from("attachments").delete({ count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Sem permissão para remover este anexo." };
  await supabase.storage.from("attachments").remove([path]);
  refresh();
  return { ok: true, message: "Anexo removido." };
}

// ------------------------------------------------------------------ Renegociação e dívidas
export async function renegotiate(input: { entry_ids: string[]; creditor: string; new_total: string; installments: number; first_due_date: string; notes?: string }): Promise<ActionResult> {
  const parsed = z.object({
    entry_ids: z.array(z.uuid()).min(1, "Selecione ao menos uma conta."), creditor: z.string().trim().min(2, "Informe o credor."),
    new_total: money().refine((v) => v > 0, "Informe o novo total."), installments: z.coerce.number().int().min(1).max(120),
    first_due_date: isoDate, notes: z.string().trim().max(500).optional(),
  }).safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const s = await getSession();
  const supabase = await createClient();
  const { error } = await supabase.rpc("renegotiate_entries", { p: { ...parsed.data, org_id: s.org.id } });
  if (error) return fromDbError(error);
  refresh();
  return { ok: true, message: "Renegociação registrada." };
}

const debtSchema = z.object({
  kind: z.enum(["emprestimo", "financiamento", "cartao", "fornecedor", "tributos", "outro"]),
  creditor: z.string().trim().min(2, "Informe o credor."), supplier_id: uuidOrNull, description: z.string().trim().max(200).optional(),
  principal: money().refine((v) => v > 0, "Informe o valor."), monthly_rate: optMoney,
  system: z.enum(["price", "sac", "sem_juros"]), start_date: isoDate, first_due_date: isoDate,
  installments: z.coerce.number().int().min(1).max(240), critical: z.coerce.boolean().optional(),
  register_inflow: z.coerce.boolean().optional(), account_id: uuidOrNull, unit_id: uuidOrNull, notes: z.string().trim().max(500).optional(),
}).refine((d) => d.first_due_date >= d.start_date, { message: "Primeiro vencimento deve ser após a contratação.", path: ["first_due_date"] });
export async function createDebt(input: z.input<typeof debtSchema>): Promise<ActionResult> {
  const parsed = debtSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const s = await getSession();
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_debt", { p: { ...parsed.data, org_id: s.org.id } });
  if (error) return fromDbError(error);
  refresh();
  return { ok: true, message: "Dívida cadastrada com cronograma gerado." };
}

// ------------------------------------------------------------------ Cartões
export async function saveAcquirer(input: { id?: string; name: string; account_id?: string; debit_days: number; credit_days: number; anticipation_month_pct: string }): Promise<ActionResult> {
  const parsed = z.object({ id: z.uuid().optional(), name: z.string().trim().min(2, "Informe o nome.").max(60), account_id: uuidOrNull,
    debit_days: z.coerce.number().int().min(0).max(60), credit_days: z.coerce.number().int().min(0).max(120),
    anticipation_month_pct: optMoney }).safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const s = await getSession();
  const supabase = await createClient();
  const { id, ...d } = parsed.data;
  const { error } = id ? await supabase.from("card_acquirers").update(d).eq("id", id) : await supabase.from("card_acquirers").insert({ ...d, org_id: s.org.id });
  if (error) return fromDbError(error);
  refresh();
  return { ok: true, message: id ? "Operadora atualizada." : "Operadora cadastrada." };
}
export async function saveFeeRule(input: { acquirer_id: string; card_brand: string; payment_type: "debito" | "credito"; installments_from: number; installments_to: number; fee_pct: string }): Promise<ActionResult> {
  const parsed = z.object({ acquirer_id: z.uuid(), card_brand: z.enum(["todas", "visa", "mastercard", "elo", "amex", "hipercard"]),
    payment_type: z.enum(["debito", "credito"]), installments_from: z.coerce.number().int().min(1).max(24),
    installments_to: z.coerce.number().int().min(1).max(24), fee_pct: money().refine((v) => v <= 30, "Máximo 30%.") })
    .refine((d) => d.installments_to >= d.installments_from, { message: "Faixa de parcelas inválida.", path: ["installments_to"] }).safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const s = await getSession();
  const supabase = await createClient();
  const { error } = await supabase.from("card_fee_rules").insert({ ...parsed.data, org_id: s.org.id });
  if (error) return fromDbError(error);
  refresh();
  return { ok: true, message: "Taxa cadastrada." };
}
export async function deleteFeeRule(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error, count } = await supabase.from("card_fee_rules").delete({ count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Sem permissão." };
  refresh();
  return { ok: true, message: "Taxa removida." };
}

// ------------------------------------------------------------------ Contas, fornecedores, centros de custo, orçamento
export async function transfer(input: { from: string; to: string; amount: string; date: string; notes?: string }): Promise<ActionResult> {
  const parsed = z.object({ from: z.uuid("Selecione a conta de origem."), to: z.uuid("Selecione a conta de destino."),
    amount: money().refine((v) => v > 0, "Informe o valor."), date: isoDate, notes: z.string().max(200).optional() })
    .refine((d) => d.from !== d.to, { message: "Escolha contas diferentes.", path: ["to"] }).safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const s = await getSession();
  const supabase = await createClient();
  const d = parsed.data;
  const { error } = await supabase.rpc("transfer_between_accounts", { p_org: s.org.id, p_from: d.from, p_to: d.to, p_amount: d.amount, p_date: d.date, p_notes: d.notes || null });
  if (error) return fromDbError(error);
  refresh();
  return { ok: true, message: "Transferência registrada." };
}

export async function saveNamed(table: "suppliers" | "cost_centers", input: { id?: string; name: string; document?: string; phone?: string; email?: string }): Promise<ActionResult> {
  const t = z.enum(["suppliers", "cost_centers"]).parse(table);
  const parsed = z.object({ id: z.uuid().optional(), name: z.string().trim().min(2, "Informe o nome.").max(160),
    document: z.string().trim().max(20).optional(), phone: z.string().trim().max(30).optional(), email: z.string().trim().max(120).optional() }).safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const s = await getSession();
  const supabase = await createClient();
  const { id, ...d } = parsed.data;
  const payload = t === "suppliers" ? { name: d.name, document: d.document || null, phone: d.phone || null, email: d.email || null } : { name: d.name };
  const { error } = id ? await supabase.from(t).update(payload).eq("id", id) : await supabase.from(t).insert({ ...payload, org_id: s.org.id });
  if (error) return fromDbError(error);
  refresh();
  return { ok: true, message: "Salvo." };
}
export async function toggleNamed(table: "suppliers" | "cost_centers", id: string, active: boolean): Promise<ActionResult> {
  const supabase = await createClient();
  const { error, count } = await supabase.from(z.enum(["suppliers", "cost_centers"]).parse(table)).update({ active }, { count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Sem permissão." };
  refresh();
  return { ok: true, message: active ? "Reativado." : "Desativado." };
}

export async function saveBudget(month: string, categoryId: string, amount: string): Promise<ActionResult> {
  const parsed = z.object({ month: z.string().regex(/^\d{4}-\d{2}-01$/), categoryId: z.uuid(), amount: money() }).safeParse({ month, categoryId, amount });
  if (!parsed.success) return fromZod(parsed.error);
  const s = await getSession();
  const supabase = await createClient();
  const { error } = await supabase.from("financial_budgets").upsert(
    { org_id: s.org.id, month: parsed.data.month, category_id: parsed.data.categoryId, amount: parsed.data.amount },
    { onConflict: "org_id,month,category_id" });
  if (error) return fromDbError(error);
  refresh();
  return { ok: true, message: "Orçamento salvo." };
}

// ------------------------------------------------------------------ Importação de títulos
export interface ImportPreview<T> { rows: PreviewRow<T>[]; summary: { ok: number; erro: number; duplicado: number } }

async function readUpload(form: FormData) {
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) throw new Error("Selecione um arquivo.");
  if (file.size > MAX_IMPORT_BYTES) throw new Error("Arquivo maior que 5 MB.");
  return readSpreadsheet(file.name, await file.arrayBuffer());
}
const summarize = <T,>(rows: PreviewRow<T>[]) => ({ ok: rows.filter((r) => r.status === "ok").length,
  erro: rows.filter((r) => r.status === "erro").length, duplicado: rows.filter((r) => r.status === "duplicado").length });

export async function previewTitlesImport(form: FormData): Promise<ActionResult<ImportPreview<TitleRow>>> {
  const s = await getSession();
  if (!can(s.permissions, "financeiro.importacao", "create")) return { ok: false, error: "Sem permissão para importar." };
  const kind = form.get("kind") === "receber" ? "receber" : "pagar";
  try {
    const rows = validateTitles(await readUpload(form), kind);
    const hashes = rows.filter((r) => r.data).map((r) => r.data!.hash);
    if (hashes.length) {
      const supabase = await createClient();
      const { data } = await supabase.from("financial_entries").select("import_hash").eq("org_id", s.org.id).in("import_hash", hashes);
      const existing = new Set((data ?? []).map((d) => d.import_hash));
      for (const r of rows) if (r.status === "ok" && existing.has(r.data!.hash)) { r.status = "duplicado"; r.errors = ["Já importada anteriormente"]; }
    }
    return { ok: true, data: { rows, summary: summarize(rows) } };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function confirmTitlesImport(kind: "pagar" | "receber", rows: TitleRow[]): Promise<ActionResult<{ inserted: number; skipped: number }>> {
  const s = await getSession();
  if (!can(s.permissions, "financeiro.importacao", "create")) return { ok: false, error: "Sem permissão para importar." };
  if (rows.length > 2000) return { ok: false, error: "Máximo de 2.000 linhas." };
  const supabase = await createClient();
  const [cats, sups] = await Promise.all([
    supabase.from("financial_categories").select("id, name").eq("org_id", s.org.id).eq("kind", kind),
    supabase.from("suppliers").select("id, name").eq("org_id", s.org.id),
  ]);
  const norm = (x: string) => x.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  const catMap = new Map((cats.data ?? []).map((c) => [norm(c.name), c.id]));
  const supMap = new Map((sups.data ?? []).map((c) => [norm(c.name), c.id]));
  let inserted = 0, skipped = 0;
  for (const r of rows) {
    // Revalida no servidor: a prévia veio do navegador
    const v = validateTitles([{ descricao: r.description, valor: String(r.amount), vencimento: r.due_date, emissao: r.issue_date ?? "",
      competencia: r.competence_date ?? "", fornecedor: r.counterparty ?? "", documento: r.document_number ?? "" }], kind)[0]!;
    if (v.status !== "ok" || v.data!.hash !== r.hash) { skipped++; continue; }
    const { error } = await supabase.rpc("create_financial_entries", { p: {
      org_id: s.org.id, kind, description: r.description, amount: r.amount, first_due_date: r.due_date,
      issue_date: r.issue_date ?? "", competence_date: r.competence_date ?? "", counterparty: r.counterparty ?? "",
      supplier_id: r.counterparty ? supMap.get(norm(r.counterparty)) ?? "" : "",
      category_id: r.category ? catMap.get(norm(r.category)) ?? "" : "",
      document_number: r.document_number ?? "", barcode: r.barcode ?? "", notes: r.notes ?? "", import_hash: r.hash } });
    if (error) skipped++; else inserted++;   // hash duplicado (corrida) é recusado pelo índice único
  }
  refresh();
  return { ok: true, message: `${inserted} lançamento(s) importado(s)${skipped ? `, ${skipped} ignorado(s)` : ""}.`, data: { inserted, skipped } };
}

// ------------------------------------------------------------------ Conciliação (extrato)
export async function previewStatementImport(form: FormData): Promise<ActionResult<ImportPreview<StatementRow>>> {
  const s = await getSession();
  if (!can(s.permissions, "financeiro.conciliacao", "create")) return { ok: false, error: "Sem permissão." };
  const accountId = String(form.get("account_id") ?? "");
  if (!z.uuid().safeParse(accountId).success) return { ok: false, error: "Selecione a conta do extrato." };
  try {
    const rows = validateStatement(await readUpload(form), accountId);
    const hashes = rows.filter((r) => r.data).map((r) => r.data!.hash);
    if (hashes.length) {
      const supabase = await createClient();
      const { data } = await supabase.from("bank_statement_lines").select("import_hash").eq("org_id", s.org.id).in("import_hash", hashes);
      const existing = new Set((data ?? []).map((d) => d.import_hash));
      for (const r of rows) if (r.status === "ok" && existing.has(r.data!.hash)) { r.status = "duplicado"; r.errors = ["Já importada"]; }
    }
    return { ok: true, data: { rows, summary: summarize(rows) } };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function confirmStatementImport(accountId: string, rows: StatementRow[]): Promise<ActionResult> {
  const s = await getSession();
  if (!z.uuid().safeParse(accountId).success) return { ok: false, error: "Conta inválida." };
  const valid = rows.filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.line_date) && Number.isFinite(r.amount) && r.amount !== 0 && r.description && r.hash);
  const supabase = await createClient();
  const { error, count } = await supabase.from("bank_statement_lines").upsert(
    valid.map((r) => ({ org_id: s.org.id, account_id: accountId, line_date: r.line_date, description: r.description.slice(0, 300),
      amount: r.amount, document: r.document, import_hash: r.hash })),
    { onConflict: "org_id,import_hash", ignoreDuplicates: true, count: "exact" });
  if (error) return fromDbError(error);
  refresh();
  return { ok: true, message: `${count ?? valid.length} linha(s) do extrato importada(s).` };
}

export async function reconcile(lineId: string, paymentId: string | null, entryId: string | null): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("reconcile_line", { p_line: lineId, p_payment: paymentId, p_entry: entryId });
  if (error) return fromDbError(error);
  refresh();
  return { ok: true, message: "Linha conciliada." };
}
export async function ignoreLine(lineId: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error, count } = await supabase.from("bank_statement_lines").update({ status: "ignorado" }, { count: "exact" }).eq("id", lineId);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Sem permissão." };
  refresh();
  return { ok: true, message: "Linha ignorada." };
}
