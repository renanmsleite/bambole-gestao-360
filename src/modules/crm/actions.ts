"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { fromDbError, fromZod, type ActionResult } from "@/lib/actions";
import { parseBRL } from "@/lib/format";
import { MAX_IMPORT_BYTES, readSpreadsheet } from "@/lib/finance/import";
import { buildCustomerPreview, type CustomerImportRow, type CustomerPreview } from "@/lib/crm";

const txt = (max = 2000) => z.string().trim().max(max).optional().transform((v) => v || null);
const date = z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.")]).optional().transform((v) => v || null);
const uuidOpt = z.union([z.literal(""), z.uuid()]).optional().transform((v) => v || null);
const money = z.union([z.string(), z.number()]).optional().transform((v) => (v === "" || v === undefined || v === null ? null : parseBRL(v)));
const intOpt = z.union([z.string(), z.number()]).optional().transform((v) => (v === "" || v === undefined || v === null ? null : Math.round(Number(String(v).replace(",", ".")))));
const arr = z.union([z.array(z.string()), z.string()]).optional().transform((v) => (Array.isArray(v) ? v : (v ?? "").split(/[;,]/)).map((x) => x.trim()).filter(Boolean).slice(0, 20));
const bool = z.union([z.boolean(), z.literal("on"), z.literal("true"), z.literal("false"), z.literal("")]).optional().transform((v) => v === true || v === "on" || v === "true");

const done = (m: string, data?: { id: string }): ActionResult<{ id: string }> => { revalidatePath("/clientes", "layout"); return { ok: true, message: m, data }; };

// ------------------------------------------------------------------ cadastro
const customerSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome do responsável.").max(120),
  phone: txt(30), email: z.union([z.literal(""), z.email("E-mail inválido.")]).optional().transform((v) => v?.toLowerCase() || null),
  city: txt(80), instagram: txt(80), registered_on: date, source_channel_id: uuidOpt,
  preferred_brand_ids: z.array(z.uuid()).optional().default([]), usual_sizes: arr, interest_categories: arr,
  preferred_contact: z.union([z.literal(""), z.enum(["whatsapp", "email", "ligacao", "loja", "instagram"])]).optional().transform((v) => v || null),
  notes: txt(2000),
}).refine((c) => !c.phone || /^\D*(\d\D*){10,13}$/.test(c.phone), { path: ["phone"], message: "Telefone com DDD (10 ou 11 dígitos)." });

export async function saveCustomer(input: Record<string, unknown>, id?: string): Promise<ActionResult<{ id: string }>> {
  const p = customerSchema.safeParse(input);
  if (!p.success) return fromZod(p.error);
  const s = await getSession();
  const supabase = await createClient();
  const { data: dup } = await supabase.rpc("find_customer_duplicate", { p_org: s.org.id, p_phone: p.data.phone, p_email: p.data.email, p_except: id ?? null });
  if (dup) return { ok: false, error: "Já existe cliente com este telefone ou e-mail.", fieldErrors: { phone: "Cliente já cadastrado." } };
  const row = { ...p.data, registered_on: p.data.registered_on ?? undefined, instagram: p.data.instagram?.replace(/^@/, "") ?? null };
  if (id) {
    const { error } = await supabase.from("customers").update(row).eq("id", id).eq("org_id", s.org.id);
    return error ? fromDbError(error) : done("Cliente atualizado.", { id });
  }
  const { data, error } = await supabase.from("customers").insert({ ...row, org_id: s.org.id, unit_id: s.unitId ?? null }).select("id").single();
  return error ? fromDbError(error) : done("Cliente cadastrado.", { id: data.id });
}

export async function anonymizeCustomer(id: string): Promise<ActionResult> {
  const s = await getSession();
  if (!can(s.permissions, "crm", "delete")) return { ok: false, error: "Sem permissão para anonimizar." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("anonymize_customer", { p_customer: id });
  if (error) return fromDbError(error);
  revalidatePath("/clientes", "layout");
  return { ok: true, message: "Dados pessoais removidos. O histórico de vendas ficou sem identificação." };
}

// ------------------------------------------------------------------ consentimento e crianças
const consentSchema = z.object({ customer_id: z.uuid(), channel: z.enum(["whatsapp", "email", "sms", "ligacao"]), purpose: z.enum(["marketing", "pos_venda", "pesquisa"]),
  granted: bool, source: z.enum(["loja", "whatsapp", "site", "formulario", "importacao", "outro"]), evidence: txt(500) });
export async function recordConsent(input: Record<string, unknown>): Promise<ActionResult<{ id: string }>> {
  const p = consentSchema.safeParse(input);
  if (!p.success) return fromZod(p.error);
  const s = await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase.from("customer_consents").insert({ ...p.data, org_id: s.org.id }).select("id").single();
  return error ? fromDbError(error) : done(p.data.granted ? "Consentimento registrado." : "Recusa registrada: o cliente não receberá ofertas por este canal.", { id: data.id });
}

const childSchema = z.object({ customer_id: z.uuid(), nickname: txt(30), birth_month: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}$/, "Use mês/ano.")]).optional().transform((v) => (v ? `${v}-01` : null)),
  current_size: txt(10), guardian_consent: bool.refine((v) => v, "Sem o consentimento específico do responsável, o dado da criança não pode ser registrado.") });
export async function addChild(input: Record<string, unknown>): Promise<ActionResult<{ id: string }>> {
  const p = childSchema.safeParse(input);
  if (!p.success) return fromZod(p.error);
  const s = await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase.from("customer_children").insert({ ...p.data, current_size: p.data.current_size?.toUpperCase() ?? null, org_id: s.org.id }).select("id").single();
  return error ? fromDbError(error) : done("Informação registrada.", { id: data.id });
}
export async function removeChild(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.from("customer_children").delete().eq("id", id);
  if (error) return fromDbError(error);
  revalidatePath("/clientes", "layout");
  return { ok: true, message: "Informação da criança excluída." };
}

// ------------------------------------------------------------------ atendimentos e tarefas
const interactionSchema = z.object({ customer_id: z.uuid(), channel: z.enum(["whatsapp", "loja", "ligacao", "email", "instagram", "outro"]),
  kind: z.enum(["atendimento", "pos_venda", "oferta", "reclamacao", "troca", "duvida", "relacionamento"]), summary: z.string().trim().min(2, "Descreva o atendimento.").max(2000),
  outcome: z.union([z.literal(""), z.enum(["respondeu", "sem_resposta", "comprou", "agendou", "nao_quer_contato", "resolvido"])]).optional().transform((v) => v || null),
  seller_id: uuidOpt, task_id: uuidOpt });
export async function logInteraction(input: Record<string, unknown>): Promise<ActionResult<{ id: string }>> {
  const p = interactionSchema.safeParse(input);
  if (!p.success) return fromZod(p.error);
  const s = await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase.from("customer_interactions").insert({ ...p.data, org_id: s.org.id }).select("id").single();
  if (error) return fromDbError(error);
  // "Não quer contato" vira recusa formal de marketing no WhatsApp (prova de opt-out)
  if (p.data.outcome === "nao_quer_contato") {
    await supabase.from("customer_consents").insert({ org_id: s.org.id, customer_id: p.data.customer_id, channel: "whatsapp", purpose: "marketing", granted: false, source: "whatsapp", evidence: "Registrado em atendimento" });
  }
  return done("Atendimento registrado.", { id: data.id });
}

const taskSchema = z.object({ customer_id: z.uuid(), kind: z.enum(["agradecimento", "satisfacao", "novidades", "reativacao", "relacionamento", "recompra", "oferta", "complementar", "upgrade", "fidelizacao", "aniversario"]),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data."), seller_id: uuidOpt, reason: txt(500) });
export async function createTask(input: Record<string, unknown>): Promise<ActionResult<{ id: string }>> {
  const p = taskSchema.safeParse(input);
  if (!p.success) return fromZod(p.error);
  const s = await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase.from("crm_tasks").insert({ ...p.data, org_id: s.org.id, source: "manual" }).select("id").single();
  return error ? fromDbError(error) : done("Tarefa criada.", { id: data.id });
}

/** Conclui a tarefa e registra o atendimento correspondente (o envio em si foi feito pela pessoa, fora da plataforma). */
export async function finishTask(input: { id: string; status: "feita" | "sem_resposta" | "cancelada"; result?: string; outcome?: string; channel?: string }): Promise<ActionResult> {
  const s = await getSession();
  const supabase = await createClient();
  const { data: t, error: e1 } = await supabase.from("crm_tasks").select("id, customer_id, kind, seller_id").eq("id", input.id).eq("org_id", s.org.id).maybeSingle();
  if (e1 || !t) return { ok: false, error: "Tarefa não encontrada." };
  const { error } = await supabase.from("crm_tasks").update({ status: input.status, result: input.result?.slice(0, 1000) || null, done_at: new Date().toISOString(), done_by: s.user.id }).eq("id", input.id);
  if (error) return fromDbError(error);
  if (input.status !== "cancelada") {
    const kind = ["agradecimento", "satisfacao"].includes(t.kind) ? "pos_venda" : ["relacionamento", "aniversario", "fidelizacao"].includes(t.kind) ? "relacionamento" : "oferta";
    const r = await logInteraction({ customer_id: t.customer_id, channel: input.channel ?? "whatsapp", kind, task_id: t.id, seller_id: t.seller_id ?? "",
      summary: input.result?.trim() || `Contato de ${t.kind.replace("_", " ")}`, outcome: input.status === "sem_resposta" ? "sem_resposta" : (input.outcome ?? "") });
    if (!r.ok) return r;
  }
  revalidatePath("/clientes", "layout");
  return { ok: true, message: input.status === "cancelada" ? "Tarefa cancelada." : "Tarefa concluída e atendimento registrado." };
}

export async function generateQueue(): Promise<ActionResult> {
  const s = await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("generate_crm_queue", { p_org: s.org.id, p_max: 30 });
  if (error) return fromDbError(error);
  revalidatePath("/clientes", "layout");
  return { ok: true, message: Number(data) ? `${data} contato(s) adicionados à fila de hoje.` : "Nenhuma oportunidade nova para hoje." };
}

// ------------------------------------------------------------------ segmentos
const segSchema = z.object({ name: z.string().trim().min(2, "Dê um nome.").max(80), description: txt(300),
  min_spent: money, max_spent: money, min_orders: intOpt, max_orders: intOpt, min_days: intOpt, max_days: intOpt, brand_id: uuidOpt, size: txt(10), category: txt(60), city: txt(80),
  channel: txt(80), rfm: txt(40), auto: txt(30), consent: bool });
export async function saveSegment(input: Record<string, unknown>, id?: string): Promise<ActionResult<{ id: string }>> {
  const p = segSchema.safeParse(input);
  if (!p.success) return fromZod(p.error);
  const s = await getSession();
  const { name, description, ...rules } = p.data;
  const clean = Object.fromEntries(Object.entries(rules).filter(([, v]) => v !== null && v !== "" && v !== false));
  const supabase = await createClient();
  const q = id ? supabase.from("crm_segments").update({ name, description, rules: clean }).eq("id", id).select("id").single()
    : supabase.from("crm_segments").insert({ org_id: s.org.id, name, description, rules: clean }).select("id").single();
  const { data, error } = await q;
  return error ? fromDbError(error) : done("Segmento salvo.", { id: data.id });
}
export async function removeSegment(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.from("crm_segments").delete().eq("id", id);
  if (error) return fromDbError(error);
  revalidatePath("/clientes", "layout");
  return { ok: true, message: "Segmento excluído." };
}

// ------------------------------------------------------------------ fidelidade
const programSchema = z.object({
  points_enabled: bool, points_per_real: money.transform((v) => v ?? 1), point_value: z.union([z.string(), z.number()]).optional().transform((v) => Number(String(v ?? "0.05").replace(",", ".")) || 0),
  points_validity_days: intOpt.transform((v) => v ?? 365), min_points_redeem: intOpt.transform((v) => v ?? 100),
  cashback_enabled: bool, cashback_pct: money.transform((v) => v ?? 5), cashback_validity_days: intOpt.transform((v) => v ?? 90), cashback_min_purchase: money.transform((v) => v ?? 0),
  max_redeem_pct: money.transform((v) => v ?? 30), vip_benefits: txt(2000), rules_text: txt(4000),
});
export async function saveLoyaltyProgram(input: Record<string, unknown>): Promise<ActionResult> {
  const p = programSchema.safeParse(input);
  if (!p.success) return fromZod(p.error);
  const s = await getSession();
  const supabase = await createClient();
  const { data: cur } = await supabase.from("loyalty_programs").select("status").eq("org_id", s.org.id).maybeSingle();
  const { error } = cur ? await supabase.from("loyalty_programs").update(p.data).eq("org_id", s.org.id)
    : await supabase.from("loyalty_programs").insert({ ...p.data, org_id: s.org.id });
  if (error) return fromDbError(error);
  revalidatePath("/clientes", "layout");
  const { data: after } = await supabase.from("loyalty_programs").select("status").eq("org_id", s.org.id).maybeSingle();
  return { ok: true, message: cur?.status === "ativo" && after?.status === "aguardando_aprovacao" ? "Regras salvas. Como mudaram valores, o programa voltou para aprovação dos proprietários." : "Regras salvas." };
}
export async function setLoyaltyStatus(status: "rascunho" | "aguardando_aprovacao" | "ativo" | "pausado"): Promise<ActionResult> {
  const s = await getSession();
  if (status === "ativo" && s.role !== "proprietario") return { ok: false, error: "Somente proprietários ativam benefícios financeiros." };
  const supabase = await createClient();
  const { error } = await supabase.from("loyalty_programs").update({ status }).eq("org_id", s.org.id);
  if (error) return fromDbError(error);
  revalidatePath("/clientes", "layout");
  return { ok: true, message: { ativo: "Programa ativado: compras com cliente passam a acumular.", pausado: "Programa pausado: nada acumula; saldos continuam valendo.",
    aguardando_aprovacao: "Enviado para aprovação dos proprietários.", rascunho: "Voltou para rascunho." }[status] };
}

const couponSchema = z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,30}$/, "Use 3 a 30 letras, números, - ou _."), description: txt(300),
  kind: z.enum(["percentual", "valor", "brinde"]), value: money.transform((v) => v ?? 0), min_purchase: money.transform((v) => v ?? 0),
  valid_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe o início."), valid_until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe o fim."),
  max_uses: intOpt, customer_id: uuidOpt, segment_id: uuidOpt })
  .refine((c) => c.valid_until >= c.valid_from, { path: ["valid_until"], message: "Fim antes do início." })
  .refine((c) => c.kind !== "percentual" || c.value <= 100, { path: ["value"], message: "Percentual até 100." });
export async function saveCoupon(input: Record<string, unknown>, id?: string): Promise<ActionResult<{ id: string }>> {
  const p = couponSchema.safeParse(input);
  if (!p.success) return fromZod(p.error);
  const s = await getSession();
  const supabase = await createClient();
  const q = id ? supabase.from("loyalty_coupons").update(p.data).eq("id", id).select("id").single()
    : supabase.from("loyalty_coupons").insert({ ...p.data, org_id: s.org.id }).select("id").single();
  const { data, error } = await q;
  return error ? fromDbError(error) : done("Cupom salvo como rascunho.", { id: data.id });
}
export async function setCouponStatus(id: string, status: "ativo" | "encerrado" | "rascunho"): Promise<ActionResult> {
  const s = await getSession();
  if (status === "ativo" && s.role !== "proprietario") return { ok: false, error: "Somente proprietários ativam cupons." };
  const supabase = await createClient();
  const { error } = await supabase.from("loyalty_coupons").update({ status }).eq("id", id);
  if (error) return fromDbError(error);
  revalidatePath("/clientes", "layout");
  return { ok: true, message: status === "ativo" ? "Cupom ativo." : status === "encerrado" ? "Cupom encerrado." : "Cupom em rascunho." };
}
export async function removeCoupon(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error, count } = await supabase.from("loyalty_coupons").delete({ count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Só cupons em rascunho podem ser excluídos." };
  revalidatePath("/clientes", "layout");
  return { ok: true, message: "Cupom excluído." };
}

const redeemSchema = z.object({ customer_id: z.uuid(), kind: z.enum(["pontos_resgate", "cashback_uso", "cupom_uso"]), value: money.transform((v) => v ?? 0), coupon_id: uuidOpt, notes: txt(300) });
export async function redeemLoyalty(input: Record<string, unknown>): Promise<ActionResult> {
  const p = redeemSchema.safeParse(input);
  if (!p.success) return fromZod(p.error);
  const supabase = await createClient();
  const { error } = await supabase.rpc("redeem_loyalty", { p_customer: p.data.customer_id, p_kind: p.data.kind, p_value: p.data.value, p_sale: null, p_coupon: p.data.coupon_id, p_notes: p.data.notes });
  if (error) return fromDbError(error);
  revalidatePath("/clientes", "layout");
  return { ok: true, message: "Uso registrado. Aplique o desconto correspondente na venda." };
}
export async function adjustLoyalty(input: { customer_id: string; points?: number; amount?: number; notes: string }): Promise<ActionResult> {
  if (!input.notes?.trim()) return { ok: false, error: "Explique o motivo do ajuste." };
  const s = await getSession();
  const supabase = await createClient();
  const { error } = await supabase.from("loyalty_ledger").insert({ org_id: s.org.id, customer_id: input.customer_id, kind: "ajuste", points: Math.round(input.points ?? 0), amount: input.amount ?? 0, notes: input.notes.trim().slice(0, 300) });
  if (error) return fromDbError(error);
  revalidatePath("/clientes", "layout");
  return { ok: true, message: "Ajuste registrado." };
}

// ------------------------------------------------------------------ configurações
const settingsSchema = z.object({ crm_new_days: intOpt.transform((v) => v ?? 30), crm_vip_min_spent: money.transform((v) => v ?? 2000), crm_recurrent_min_orders: intOpt.transform((v) => v ?? 3),
  crm_auto_post_sale: bool, crm_thanks_days: intOpt.transform((v) => v ?? 0), crm_satisfaction_days: intOpt.transform((v) => v ?? 7) });
export async function saveCrmSettings(input: Record<string, unknown>): Promise<ActionResult> {
  const p = settingsSchema.safeParse(input);
  if (!p.success) return fromZod(p.error);
  const s = await getSession();
  if (!["proprietario", "administrador"].includes(s.role)) return { ok: false, error: "Somente proprietários e administradores alteram as regras do CRM." };
  const supabase = await createClient();
  const { error } = await supabase.from("organizations").update(p.data).eq("id", s.org.id);
  if (error) return fromDbError(error);
  revalidatePath("/clientes", "layout");
  return { ok: true, message: "Regras do CRM salvas." };
}

// ------------------------------------------------------------------ importação
export async function previewCustomerImport(form: FormData): Promise<ActionResult<{ rows: CustomerPreview[]; summary: { ok: number; erro: number; duplicado: number } }>> {
  const s = await getSession();
  if (!can(s.permissions, "crm.importacao", "create")) return { ok: false, error: "Sem permissão para importar clientes." };
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Selecione um arquivo." };
  if (file.size > MAX_IMPORT_BYTES) return { ok: false, error: "Arquivo maior que 5 MB." };
  try {
    const rows = await readSpreadsheet(file.name, await file.arrayBuffer(), 10000);
    return { ok: true, data: buildCustomerPreview(rows) };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
export async function confirmCustomerImport(input: { rows: CustomerImportRow[]; mode: "mesclar" | "ignorar"; fileName: string }):
  Promise<ActionResult<{ criados: number; mesclados: number; ignorados: number; erros: { linha: number; erro: string }[] }>> {
  const s = await getSession();
  if (!can(s.permissions, "crm.importacao", "create")) return { ok: false, error: "Sem permissão para importar clientes." };
  if (!input.rows.length) return { ok: false, error: "Nenhum cliente válido." };
  if (input.rows.length > 10000) return { ok: false, error: "Máximo de 10.000 clientes por arquivo." };
  const supabase = await createClient();
  const total = { criados: 0, mesclados: 0, ignorados: 0, erros: [] as { linha: number; erro: string }[] };
  for (let i = 0; i < input.rows.length; i += 1000) {
    const { data, error } = await supabase.rpc("import_customers", { p_org: s.org.id, p_rows: input.rows.slice(i, i + 1000), p_mode: input.mode, p_file: input.fileName.slice(0, 200) });
    if (error) return fromDbError(error);
    const r = data as typeof total;
    total.criados += r.criados; total.mesclados += r.mesclados; total.ignorados += r.ignorados;
    total.erros.push(...r.erros.map((e) => ({ ...e, linha: e.linha + i })));
  }
  revalidatePath("/clientes", "layout");
  return { ok: true, message: `${total.criados} cliente(s) novo(s), ${total.mesclados} atualizado(s).`, data: total };
}
