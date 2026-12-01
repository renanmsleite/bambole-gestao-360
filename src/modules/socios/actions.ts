"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { fromDbError, fromZod, type ActionResult } from "@/lib/actions";
import { parseBRL } from "@/lib/format";
import { isSimKind, normalizeInputs, SIMULATORS, type SimKind } from "@/lib/partners/simulators";
import { partnerContext } from "@/modules/socios/access";

const DENIED: ActionResult<never> = { ok: false, error: "Acesso restrito aos sócios autorizados." };
const done = <T,>(m: string, data?: T): ActionResult<T> => { revalidatePath("/socios", "layout"); return { ok: true, message: m, data }; };
const txt = (max = 2000) => z.string().trim().max(max).optional().transform((v) => v || null);
const uuidOpt = z.union([z.literal(""), z.uuid()]).optional().transform((v) => v || null);
const date = z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.")]).optional().transform((v) => v || null);
const dateReq = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data.");
const bool = z.union([z.boolean(), z.literal("on"), z.literal("true"), z.literal("false"), z.literal("")]).optional().transform((v) => v === true || v === "on" || v === "true");
const money = z.union([z.string(), z.number()]).optional().transform((v) => (v === "" || v === undefined || v === null ? null : parseBRL(v)));
const moneyReq = z.union([z.string(), z.number()]).transform((v, ctx) => { const n = parseBRL(v); if (n === null || n <= 0) { ctx.addIssue({ code: "custom", message: "Informe um valor maior que zero." }); return z.NEVER; } return n; });
const num = (min: number, max: number, req = false) => z.union([z.string(), z.number()]).optional().transform((v, ctx) => {
  if (v === "" || v === undefined || v === null) { if (req) { ctx.addIssue({ code: "custom", message: "Obrigatório." }); return z.NEVER; } return null; }
  const t = String(v).trim(); const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  if (!Number.isFinite(n) || n < min || n > max) { ctx.addIssue({ code: "custom", message: `Use um valor entre ${min} e ${max}.` }); return z.NEVER; }
  return n;
});
const pctNum = (min = -1000, max = 1000) => z.union([z.string(), z.number()]).optional().transform((v, ctx) => {
  if (v === "" || v === undefined || v === null) return null;
  const n = Number(String(v).replace(",", "."));
  if (!Number.isFinite(n) || n < min || n > max) { ctx.addIssue({ code: "custom", message: "Percentual inválido." }); return z.NEVER; }
  return n;
});

async function ctx() {
  const c = await partnerContext();
  return c.ok ? { s: c.s, supabase: await createClient() } : null;
}
async function upsert(table: string, row: Record<string, unknown>, id?: string, msg = "Salvo."): Promise<ActionResult<{ id: string }>> {
  const c = await ctx(); if (!c) return DENIED;
  const q = id ? c.supabase.from(table).update(row).eq("id", id).select("id").single() : c.supabase.from(table).insert({ ...row, org_id: c.s.org.id }).select("id").single();
  const { data, error } = await q;
  if (error) return fromDbError(error);
  return done(msg, { id: data.id as string });
}
async function remove(table: string, id: string, msg: string): Promise<ActionResult> {
  const c = await ctx(); if (!c) return DENIED;
  const { error, count } = await c.supabase.from(table).delete({ count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Registro inexistente ou vinculado a um título do Financeiro." };
  return done(msg);
}

// ------------------------------------------------------------------ acesso
export async function authorizePartner(userId: string): Promise<ActionResult> {
  const c = await ctx(); if (!c) return DENIED;
  const { error } = await c.supabase.rpc("partner_authorize", { p_org: c.s.org.id, p_user: userId });
  return error ? fromDbError(error) : done("Sócio autorizado.");
}
export async function revokePartner(userId: string): Promise<ActionResult> {
  const c = await ctx(); if (!c) return DENIED;
  const { error } = await c.supabase.rpc("partner_revoke", { p_org: c.s.org.id, p_user: userId });
  return error ? fromDbError(error) : done("Acesso revogado.");
}

// ------------------------------------------------------------------ sócios e movimentações
const partnerSchema = z.object({ name: z.string().trim().min(2, "Informe o nome.").max(120), user_id: uuidOpt, share_pct: num(0, 100, true), joined_on: date, active: bool, notes: txt() });
export async function savePartner(input: Record<string, unknown>, id?: string) {
  const p = partnerSchema.safeParse({ active: true, ...input }); if (!p.success) return fromZod(p.error);
  return upsert("partners", p.data, id, "Sócio salvo.");
}
export async function deletePartner(id: string) { return remove("partners", id, "Sócio excluído."); }

const KINDS = ["aporte", "retirada", "pro_labore", "distribuicao", "emprestimo_socio", "devolucao_emprestimo"] as const;
const movementSchema = z.object({ partner_id: z.uuid("Escolha o sócio."), kind: z.enum(KINDS), amount: moneyReq, movement_date: dateReq, description: txt(500),
  create_entry: bool, paid: bool, account_id: uuidOpt })
  .refine((m) => !m.paid || m.create_entry, { path: ["paid"], message: "Só é possível marcar como pago ao lançar no Financeiro." });
export async function registerMovement(input: Record<string, unknown>): Promise<ActionResult<{ id: string }>> {
  const p = movementSchema.safeParse(input); if (!p.success) return fromZod(p.error);
  const c = await ctx(); if (!c) return DENIED;
  const m = p.data;
  const { data, error } = await c.supabase.rpc("partner_register_movement", { p_org: c.s.org.id, p_partner: m.partner_id, p_kind: m.kind, p_amount: m.amount, p_date: m.movement_date,
    p_description: m.description, p_create_entry: m.create_entry, p_paid: m.paid, p_account: m.account_id });
  if (error) return fromDbError(error);
  revalidatePath("/financeiro", "layout");
  return done(m.create_entry ? "Movimentação registrada e lançada no Financeiro." : "Movimentação registrada.", { id: data as string });
}
const movementEdit = z.object({ description: txt(500), movement_date: dateReq });
export async function editMovement(input: Record<string, unknown>, id?: string) {
  const p = movementEdit.safeParse(input); if (!p.success) return fromZod(p.error);
  if (!id) return { ok: false as const, error: "Movimentação inválida." };
  return upsert("partner_movements", p.data, id, "Movimentação atualizada.");
}
export async function deleteMovement(id: string) { return remove("partner_movements", id, "Movimentação excluída."); }

// ------------------------------------------------------------------ patrimônio
const ASSET_CATS = ["imovel", "veiculo", "equipamento", "mobiliario", "benfeitoria", "tecnologia", "marca", "aplicacao", "outro"] as const;
const assetSchema = z.object({ name: z.string().trim().min(2, "Informe o bem.").max(120), category: z.enum(ASSET_CATS), acquired_on: date, acquisition_value: money,
  current_value: money.refine((v) => v !== null && v >= 0, "Informe o valor atual."), valued_on: date, active: bool, notes: txt() });
export async function saveAsset(input: Record<string, unknown>, id?: string) {
  const p = assetSchema.safeParse({ active: true, ...input }); if (!p.success) return fromZod(p.error);
  return upsert("business_assets", p.data, id, "Bem salvo.");
}
export async function deleteAsset(id: string) { return remove("business_assets", id, "Bem excluído."); }

// ------------------------------------------------------------------ planejamento
const objectiveSchema = z.object({ title: z.string().trim().min(3, "Descreva o objetivo.").max(160), perspective: z.enum(["financeira", "clientes", "processos", "pessoas"]),
  description: txt(), year: num(2020, 2100, true), status: z.enum(["ativo", "concluido", "cancelado"]).default("ativo") });
export async function saveObjective(input: Record<string, unknown>, id?: string) {
  const p = objectiveSchema.safeParse(input); if (!p.success) return fromZod(p.error);
  return upsert("strategic_objectives", p.data, id, "Objetivo salvo.");
}
export async function deleteObjective(id: string) { return remove("strategic_objectives", id, "Objetivo excluído."); }

const METRICS = ["faturamento", "resultado_operacional", "margem_operacional", "ticket_medio", "pedidos_online", "manual"] as const;
const goalSchema = z.object({ title: z.string().trim().min(3, "Descreva a meta.").max(160), objective_id: uuidOpt, period_type: z.enum(["anual", "trimestral", "mensal"]),
  period: z.string().regex(/^\d{4}(-\d{2})?$/, "Período inválido."), metric: z.enum(METRICS), unit: z.enum(["moeda", "percentual", "numero"]),
  target_value: num(-1e12, 1e12, true), manual_value: num(-1e12, 1e12), status: z.enum(["ativa", "atingida", "nao_atingida", "cancelada"]).default("ativa") })
  .transform((g, c) => {
    const [y, m] = g.period.split("-").map(Number) as [number, number | undefined];
    let start: string;
    if (g.period_type === "anual") start = `${y}-01-01`;
    else if (!m) { c.addIssue({ code: "custom", path: ["period"], message: "Escolha o mês." }); return z.NEVER; }
    else if (g.period_type === "trimestral") start = `${y}-${String(Math.floor((m - 1) / 3) * 3 + 1).padStart(2, "0")}-01`;
    else start = `${y}-${String(m).padStart(2, "0")}-01`;
    const unit = g.metric === "margem_operacional" ? "percentual" : g.metric === "pedidos_online" ? "numero" : g.metric === "manual" ? g.unit : "moeda";
    const { period: _p, ...rest } = g; void _p;
    return { ...rest, unit, period_start: start };
  });
export async function saveGoal(input: Record<string, unknown>, id?: string) {
  const p = goalSchema.safeParse(input); if (!p.success) return fromZod(p.error);
  return upsert("strategic_goals", p.data, id, "Meta salva.");
}
export async function deleteGoal(id: string) { return remove("strategic_goals", id, "Meta excluída."); }

const kpiSchema = z.object({ name: z.string().trim().min(2, "Informe o indicador.").max(120), objective_id: uuidOpt, description: txt(),
  source: z.enum(["faturamento", "resultado_operacional", "margem_operacional", "ticket_medio", "pedidos_online", "capital_de_giro", "endividamento", "manual"]),
  unit: z.enum(["moeda", "percentual", "numero"]), target: num(-1e12, 1e12), direction: z.enum(["maior", "menor"]), active: bool });
export async function saveKpi(input: Record<string, unknown>, id?: string) {
  const p = kpiSchema.safeParse({ active: true, ...input }); if (!p.success) return fromZod(p.error);
  const unit = ({ faturamento: "moeda", resultado_operacional: "moeda", ticket_medio: "moeda", capital_de_giro: "moeda", margem_operacional: "percentual", endividamento: "percentual", pedidos_online: "numero" } as Record<string, string>)[p.data.source] ?? p.data.unit;
  return upsert("kpis", { ...p.data, unit }, id, "Indicador salvo.");
}
export async function deleteKpi(id: string) { return remove("kpis", id, "Indicador excluído."); }
const kpiValueSchema = z.object({ month: z.string().regex(/^\d{4}-\d{2}$/, "Escolha o mês."), value: num(-1e12, 1e12, true), note: txt(300) });
export async function saveKpiValue(input: Record<string, unknown>, kpiId?: string): Promise<ActionResult<{ id: string }>> {
  const p = kpiValueSchema.safeParse(input); if (!p.success) return fromZod(p.error);
  const c = await ctx(); if (!c) return DENIED;
  if (!kpiId) return { ok: false, error: "Indicador inválido." };
  const { error } = await c.supabase.from("kpi_values").upsert({ kpi_id: kpiId, org_id: c.s.org.id, month: `${p.data.month}-01`, value: p.data.value, note: p.data.note });
  if (error) return fromDbError(error);
  return done("Valor registrado.", { id: kpiId });
}

const planSchema = z.object({ title: z.string().trim().min(3, "O que será feito?").max(200), objective_id: uuidOpt, why: txt(), where_txt: txt(300), due_on: date, who: txt(200),
  how: txt(), how_much: money, status: z.enum(["planejado", "em_andamento", "concluido", "cancelado"]).default("planejado"), progress: num(0, 100) });
export async function saveActionPlan(input: Record<string, unknown>, id?: string) {
  const p = planSchema.safeParse(input); if (!p.success) return fromZod(p.error);
  return upsert("action_plans", { ...p.data, progress: p.data.status === "concluido" ? 100 : p.data.progress ?? 0 }, id, "Plano de ação salvo.");
}
export async function deleteActionPlan(id: string) { return remove("action_plans", id, "Plano excluído."); }

const swotSchema = z.object({ quadrant: z.enum(["forca", "fraqueza", "oportunidade", "ameaca"]), text: z.string().trim().min(2, "Descreva o item.").max(500), impact: num(1, 5, true),
  analysis: z.string().trim().min(1).max(60).default("Atual") });
export async function saveSwot(input: Record<string, unknown>, id?: string) {
  const p = swotSchema.safeParse(input); if (!p.success) return fromZod(p.error);
  return upsert("swot_items", p.data, id, "Item salvo.");
}
export async function deleteSwot(id: string) { return remove("swot_items", id, "Item excluído."); }

const projectSchema = z.object({ title: z.string().trim().min(3, "Nome do projeto.").max(160), kind: z.enum(["crescimento", "expansao"]), description: txt(), stage_id: uuidOpt,
  investment_estimate: money, expected_monthly_revenue: money, expected_margin_pct: pctNum(), start_on: date, due_on: date,
  status: z.enum(["ideia", "planejado", "em_andamento", "concluido", "cancelado"]).default("ideia"), simulation_id: uuidOpt });
export async function saveProject(input: Record<string, unknown>, id?: string) {
  const p = projectSchema.safeParse(input); if (!p.success) return fromZod(p.error);
  return upsert("growth_projects", p.data, id, "Projeto salvo.");
}
export async function deleteProject(id: string) { return remove("growth_projects", id, "Projeto excluído."); }

// ------------------------------------------------------------------ jornada
const stageSchema = z.object({ name: z.string().trim().min(2, "Nome da etapa.").max(80), position: num(1, 99, true), revenue_target: moneyReq, margin_target_pct: pctNum(),
  stock_target: money, working_capital_target: money, capacity_target: num(0, 1e7), team_target: num(0, 10000), marketing_target: money, notes: txt(), reached_on: date });
export async function saveStage(input: Record<string, unknown>, id?: string) {
  const p = stageSchema.safeParse(input); if (!p.success) return fromZod(p.error);
  return upsert("growth_stages", p.data, id, "Etapa salva.");
}
export async function deleteStage(id: string) { return remove("growth_stages", id, "Etapa excluída."); }

// ------------------------------------------------------------------ decisões
const decisionSchema = z.object({ title: z.string().trim().min(3, "Qual foi a decisão?").max(200), decided_on: dateReq, context: txt(4000), justification: txt(4000), data_used: txt(4000),
  investment: money, risks: txt(4000), expected_result: txt(4000), review_on: date, tags: z.union([z.string(), z.array(z.string())]).optional()
    .transform((v) => (Array.isArray(v) ? v : (v ?? "").split(",")).map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 10)) })
  .refine((d) => !d.review_on || d.review_on >= d.decided_on, { path: ["review_on"], message: "A avaliação deve ser depois da decisão." });
export async function saveDecision(input: Record<string, unknown>, id?: string) {
  const p = decisionSchema.safeParse(input); if (!p.success) return fromZod(p.error);
  return upsert("decision_log", p.data, id, "Decisão registrada.");
}
const reviewSchema = z.object({ outcome: z.enum(["pendente", "acertou", "parcial", "errou"]), actual_result: txt(4000) })
  .refine((r) => r.outcome === "pendente" || (r.actual_result?.length ?? 0) >= 3, { path: ["actual_result"], message: "Descreva o resultado efetivo." });
export async function reviewDecision(input: Record<string, unknown>, id?: string) {
  const p = reviewSchema.safeParse(input); if (!p.success) return fromZod(p.error);
  return upsert("decision_log", p.data, id, "Avaliação registrada.");
}
export async function deleteDecision(id: string) { return remove("decision_log", id, "Decisão excluída."); }

// ------------------------------------------------------------------ simulações
const simSchema = z.object({ kind: z.string().refine(isSimKind, "Simulador inválido."), title: z.string().trim().min(3, "Dê um nome à simulação.").max(160), notes: txt() });
export async function createSimulation(input: Record<string, unknown>): Promise<ActionResult<{ id: string }>> {
  const p = simSchema.safeParse(input); if (!p.success) return fromZod(p.error);
  const kind = p.data.kind as SimKind;
  return upsert("expansion_simulations", { ...p.data, inputs: structuredClone(SIMULATORS[kind].defaults) }, undefined, "Simulação criada.");
}
export async function saveSimulationInputs(id: string, kind: string, inputs: unknown, title?: string): Promise<ActionResult<{ id: string }>> {
  if (!isSimKind(kind)) return { ok: false, error: "Simulador inválido." };
  const t = title?.trim();
  if (t !== undefined && (t.length < 3 || t.length > 160)) return { ok: false, error: "O nome deve ter de 3 a 160 caracteres." };
  return upsert("expansion_simulations", { inputs: normalizeInputs(kind, inputs), ...(t ? { title: t } : {}) }, id, "Premissas salvas.");
}
export async function deleteSimulation(id: string) { return remove("expansion_simulations", id, "Simulação excluída."); }
