"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { fromDbError, fromZod, type ActionResult } from "@/lib/actions";
import { parseBRL } from "@/lib/format";
import { cpfValid, parseQuestions, SUGGESTED_CHECKLISTS, SUGGESTED_TRACK_ORDER, TRACK_CATEGORY, addDaysISO } from "@/lib/people";

const done = <T,>(m: string, data?: T): ActionResult<T> => { revalidatePath("/equipe", "layout"); revalidatePath("/agenda"); return { ok: true, message: m, data }; };
const txt = (max = 500) => z.string().trim().max(max).optional().transform((v) => v || null);
const uuidOpt = z.union([z.literal(""), z.uuid()]).optional().transform((v) => v || null);
const date = z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.")]).optional().transform((v) => v || null);
const dateReq = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data.");
const time = z.union([z.literal(""), z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, "Hora inválida.")]).optional().transform((v) => (v ? v.slice(0, 5) : null));
const bool = z.union([z.boolean(), z.literal("on"), z.literal("true"), z.literal("false"), z.literal("")]).optional().transform((v) => v === true || v === "on" || v === "true");
const money = z.union([z.string(), z.number()]).optional().transform((v) => (v === "" || v === undefined || v === null ? null : parseBRL(v)));
const num = (min: number, max: number) => z.union([z.string(), z.number()]).optional().transform((v, ctx) => {
  if (v === "" || v === undefined || v === null) return null;
  const n = Number(String(v).replace(",", "."));
  if (!Number.isFinite(n) || n < min || n > max) { ctx.addIssue({ code: "custom", message: `Use um valor entre ${min} e ${max}.` }); return z.NEVER; }
  return n;
});
const lines = z.union([z.string(), z.array(z.string())]).optional().transform((v) => (Array.isArray(v) ? v : (v ?? "").split("\n")).map((x) => x.trim()).filter(Boolean).slice(0, 60));
const uuids = z.union([z.string(), z.array(z.string())]).optional().transform((v) => (Array.isArray(v) ? v : v ? [v] : []).filter((x) => /^[0-9a-f-]{36}$/i.test(x)));
const DEPTS = ["diretoria", "financeiro", "comercial", "compras", "estoque", "marketing", "crm", "ecommerce", "equipe", "administrativo", "geral"] as const;

async function ctx() { const s = await getSession(); return { s, supabase: await createClient() }; }
async function upsert(table: string, row: Record<string, unknown>, id?: string, msg = "Salvo."): Promise<ActionResult<{ id: string }>> {
  const { supabase } = await ctx();
  const q = id ? supabase.from(table).update(row).eq("id", id).select("id").single() : supabase.from(table).insert(row).select("id").single();
  const { data, error } = await q;
  if (error) return fromDbError(error);
  return done(msg, { id: data.id as string });
}
async function remove(table: string, id: string, msg: string): Promise<ActionResult> {
  const { supabase } = await ctx();
  const { error, count } = await supabase.from(table).delete({ count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Sem permissão ou registro inexistente." };
  return done(msg);
}

// ------------------------------------------------------------------ cargos
const roleSchema = z.object({ name: z.string().trim().min(2, "Informe o nome do cargo.").max(80), department: z.union([z.literal(""), z.enum(DEPTS)]).optional().transform((v) => v || null),
  description: txt(2000), responsibilities: lines, suggested_role: z.union([z.literal(""), z.enum(["administrador", "financeiro", "marketing", "vendedor", "colaborador"])]).optional().transform((v) => v || null), active: bool });
export async function saveJobRole(input: Record<string, unknown>, id?: string) {
  const p = roleSchema.safeParse({ active: true, ...input }); if (!p.success) return fromZod(p.error);
  const { s } = await ctx(); return upsert("job_roles", { ...p.data, ...(id ? {} : { org_id: s.org.id }) }, id, "Cargo salvo.");
}
export async function deleteJobRole(id: string) { return remove("job_roles", id, "Cargo excluído."); }

// ------------------------------------------------------------------ colaboradores
const employeeSchema = z.object({
  full_name: z.string().trim().min(2, "Informe o nome.").max(120), display_name: txt(60), job_role_id: uuidOpt, unit_id: uuidOpt, user_id: uuidOpt, seller_id: uuidOpt, manager_id: uuidOpt,
  contract_type: z.enum(["clt", "pj", "estagio", "temporario", "autonomo", "socio", "outro"]).default("clt"), status: z.enum(["ativo", "afastado", "desligado"]).default("ativo"),
  hire_date: date, end_date: date, work_email: z.union([z.literal(""), z.email("E-mail inválido.")]).optional().transform((v) => v || null), work_phone: txt(30),
  responsibilities: txt(4000), weekly_hours: num(1, 60),
}).refine((e) => e.status !== "desligado" || e.end_date, { path: ["end_date"], message: "Informe a data de desligamento." });
export async function saveEmployee(input: Record<string, unknown>, id?: string) {
  const p = employeeSchema.safeParse(input); if (!p.success) return fromZod(p.error);
  const { s } = await ctx(); return upsert("employees", { ...p.data, ...(id ? {} : { org_id: s.org.id }) }, id, "Ficha salva.");
}
/** Cria fichas para os usuários da empresa que ainda não têm uma (nome do perfil, vínculo com vendedor pelo usuário). */
export async function importMembers(): Promise<ActionResult> {
  const { s, supabase } = await ctx();
  const [m, e, sl] = await Promise.all([
    supabase.from("memberships").select("user_id, unit_id, profiles(full_name, email)").eq("org_id", s.org.id).eq("is_api", false).eq("active", true),
    supabase.from("employees").select("user_id, seller_id").eq("org_id", s.org.id),
    supabase.from("sellers").select("id, user_id").eq("org_id", s.org.id)]);
  const have = new Set((e.data ?? []).map((x) => x.user_id)), sellerTaken = new Set((e.data ?? []).map((x) => x.seller_id));
  const rows = (m.data ?? []).filter((x) => !have.has(x.user_id)).map((x) => {
    const p = x.profiles as unknown as { full_name: string | null; email: string } | null;
    const seller = (sl.data ?? []).find((v) => v.user_id === x.user_id && !sellerTaken.has(v.id));
    return { org_id: s.org.id, user_id: x.user_id, unit_id: x.unit_id, full_name: (p?.full_name || p?.email || "Colaborador").slice(0, 120), seller_id: seller?.id ?? null };
  });
  if (!rows.length) return { ok: true, message: "Todos os usuários já têm ficha." };
  const { error } = await supabase.from("employees").insert(rows);
  if (error) return fromDbError(error);
  return done(`${rows.length} ficha(s) criada(s). Complete cargo, unidade e admissão.`);
}

const privateSchema = z.object({
  cpf: z.string().optional().transform((v) => (v ?? "").replace(/\D/g, "") || null).refine((v) => v === null || cpfValid(v), "CPF inválido."),
  birth_date: date, personal_phone: txt(30), personal_email: z.union([z.literal(""), z.email("E-mail inválido.")]).optional().transform((v) => v || null),
  address: txt(300), emergency_name: txt(120), emergency_phone: txt(30), notes: txt(1000),
});
export async function savePrivate(input: Record<string, unknown>, employeeId: string): Promise<ActionResult<{ id: string }>> {
  const p = privateSchema.safeParse(input); if (!p.success) return fromZod(p.error);
  const { s, supabase } = await ctx();
  const { error } = await supabase.from("employee_private").upsert({ employee_id: employeeId, org_id: s.org.id, ...p.data }, { onConflict: "employee_id" });
  if (error) return fromDbError(error);
  return done("Dados pessoais salvos.", { id: employeeId });
}
const compSchema = z.object({ valid_from: dateReq, base_salary: money.refine((v) => v !== null && v >= 0, "Informe o salário."), notes: txt(300) });
export async function addCompensation(input: Record<string, unknown>, employeeId: string) {
  const p = compSchema.safeParse(input); if (!p.success) return fromZod(p.error);
  const { s } = await ctx(); return upsert("employee_compensation", { org_id: s.org.id, employee_id: employeeId, ...p.data }, undefined, "Remuneração registrada.");
}

// ------------------------------------------------------------------ escalas
const shiftSchema = z.object({ employee_id: z.uuid("Escolha o colaborador."), day: dateReq, kind: z.enum(["trabalho", "folga", "treinamento"]).default("trabalho"),
  starts_at: time, ends_at: time, break_minutes: num(0, 240), notes: txt(200) })
  .refine((v) => v.kind === "folga" || (v.starts_at && v.ends_at && v.ends_at > v.starts_at), { path: ["ends_at"], message: "O fim deve ser depois do início." });
export async function saveShift(input: Record<string, unknown>, id?: string) {
  const p = shiftSchema.safeParse(input); if (!p.success) return fromZod(p.error);
  const { s } = await ctx();
  const row = { ...p.data, break_minutes: p.data.kind === "folga" ? 0 : p.data.break_minutes ?? 0, starts_at: p.data.kind === "folga" ? null : p.data.starts_at, ends_at: p.data.kind === "folga" ? null : p.data.ends_at };
  return upsert("shifts", { ...row, ...(id ? {} : { org_id: s.org.id }) }, id, "Escala salva.");
}
export async function deleteShift(id: string) { return remove("shifts", id, "Turno removido."); }
/** Copia a semana anterior para a semana informada (só onde ainda não há turno no dia). */
export async function copyPreviousWeek(monday: string): Promise<ActionResult> {
  const { s, supabase } = await ctx();
  const prev = addDaysISO(monday, -7);
  const [src, cur] = await Promise.all([
    supabase.from("shifts").select("employee_id, day, kind, starts_at, ends_at, break_minutes, notes, unit_id").eq("org_id", s.org.id).gte("day", prev).lte("day", addDaysISO(prev, 6)),
    supabase.from("shifts").select("employee_id, day").eq("org_id", s.org.id).gte("day", monday).lte("day", addDaysISO(monday, 6))]);
  const taken = new Set((cur.data ?? []).map((x) => `${x.employee_id}|${x.day}`));
  const rows = (src.data ?? []).map((x) => ({ ...x, org_id: s.org.id, day: addDaysISO(x.day as string, 7) })).filter((x) => !taken.has(`${x.employee_id}|${x.day}`));
  if (!rows.length) return { ok: false, error: "Nada para copiar: a semana anterior está vazia ou esta já está preenchida." };
  const { error } = await supabase.from("shifts").insert(rows);
  if (error) return fromDbError(error);
  return done(`${rows.length} turno(s) copiado(s).`);
}

// ------------------------------------------------------------------ jornada
export async function clock(kind: string): Promise<ActionResult> {
  const k = z.enum(["entrada", "inicio_intervalo", "fim_intervalo", "saida"]).safeParse(kind); if (!k.success) return { ok: false, error: "Registro inválido." };
  const { s, supabase } = await ctx();
  const { data: me } = await supabase.from("employees").select("id").eq("org_id", s.org.id).eq("user_id", s.user.id).maybeSingle();
  if (!me) return { ok: false, error: "Você ainda não tem ficha de colaborador. Peça à gestão para criá-la." };
  const { error } = await supabase.from("time_entries").insert({ org_id: s.org.id, employee_id: me.id, kind: k.data, source: "proprio" });
  if (error) return fromDbError(error);
  return done("Registro feito.");
}
const adjustSchema = z.object({ employee_id: z.uuid("Escolha o colaborador."), kind: z.enum(["entrada", "inicio_intervalo", "fim_intervalo", "saida"]), day: dateReq,
  time: z.string().regex(/^\d{2}:\d{2}$/, "Hora inválida."), reason: z.string().trim().min(5, "Explique o motivo do ajuste (mín. 5 caracteres).").max(300) });
export async function adjustEntry(input: Record<string, unknown>): Promise<ActionResult<{ id: string }>> {
  const p = adjustSchema.safeParse(input); if (!p.success) return fromZod(p.error);
  const { s } = await ctx();
  return upsert("time_entries", { org_id: s.org.id, employee_id: p.data.employee_id, kind: p.data.kind, source: "ajuste", reason: p.data.reason,
    at: `${p.data.day}T${p.data.time}:00-03:00` }, undefined, "Ajuste registrado.");
}
export async function voidEntry(id: string, reason: string): Promise<ActionResult> {
  if (reason.trim().length < 5) return { ok: false, error: "Explique o motivo (mín. 5 caracteres)." };
  const { supabase } = await ctx();
  const { error, count } = await supabase.from("time_entries").update({ void_reason: reason.trim().slice(0, 300) }, { count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Sem permissão." };
  return done("Registro anulado (fica no histórico).");
}

// ------------------------------------------------------------------ ausências
const offSchema = z.object({ employee_id: z.uuid("Escolha o colaborador."), kind: z.enum(["folga", "ferias", "compensacao", "afastamento", "outro"]), starts_on: dateReq, ends_on: dateReq,
  notes: txt(500), status: z.enum(["solicitado", "aprovado"]).optional() }).refine((v) => v.ends_on >= v.starts_on, { path: ["ends_on"], message: "O fim deve ser igual ou depois do início." });
export async function requestTimeOff(input: Record<string, unknown>) {
  const p = offSchema.safeParse(input); if (!p.success) return fromZod(p.error);
  const { s } = await ctx(); return upsert("time_off_requests", { org_id: s.org.id, ...p.data, status: p.data.status ?? "solicitado" }, undefined, "Solicitação registrada.");
}
export async function decideTimeOff(id: string, status: "aprovado" | "recusado" | "cancelado", note?: string): Promise<ActionResult> {
  const { supabase } = await ctx();
  const { error, count } = await supabase.from("time_off_requests").update({ status, decision_note: note?.trim().slice(0, 300) || null }, { count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Sem permissão." };
  return done(status === "aprovado" ? "Aprovado." : status === "recusado" ? "Recusado." : "Cancelado.");
}

// ------------------------------------------------------------------ metas individuais
const goalSchema = z.object({ employee_id: z.uuid("Escolha o colaborador."), title: z.string().trim().min(3, "Informe a meta.").max(160), description: txt(1000),
  metric: z.enum(["numero", "percentual", "moeda", "sim_nao"]).default("numero"), target_value: money.refine((v) => v !== null && v > 0, "Informe o alvo."),
  current_value: money.transform((v) => v ?? 0), starts_on: date, due_on: date, status: z.enum(["em_andamento", "atingida", "nao_atingida", "cancelada"]).default("em_andamento") });
export async function saveGoal(input: Record<string, unknown>, id?: string) {
  const p = goalSchema.safeParse(input); if (!p.success) return fromZod(p.error);
  const { s } = await ctx(); return upsert("employee_goals", { ...p.data, ...(id ? {} : { org_id: s.org.id }) }, id, "Meta salva.");
}
export async function updateGoalProgress(input: Record<string, unknown>, id?: string): Promise<ActionResult<{ id: string }>> {
  const p = z.object({ current_value: money.transform((v) => v ?? 0), progress_note: txt(500) }).safeParse(input); if (!p.success) return fromZod(p.error);
  if (!id) return { ok: false, error: "Meta inválida." };
  return upsert("employee_goals", p.data, id, "Progresso atualizado.");
}
export async function deleteGoal(id: string) { return remove("employee_goals", id, "Meta excluída."); }

// ------------------------------------------------------------------ comercial da equipe
export async function saveAttendance(input: Record<string, unknown>): Promise<ActionResult<{ id: string }>> {
  const p = z.object({ seller_id: z.uuid("Escolha o vendedor."), day: dateReq, attendances: num(0, 500).refine((v) => v !== null, "Informe os atendimentos.") }).safeParse(input);
  if (!p.success) return fromZod(p.error);
  const { s, supabase } = await ctx();
  const { data, error } = await supabase.from("seller_attendances").upsert({ org_id: s.org.id, ...p.data }, { onConflict: "seller_id,day" }).select("id").single();
  if (error) return fromDbError(error);
  return done("Atendimentos registrados.", { id: data.id as string });
}
export async function saveSellerCommission(input: Record<string, unknown>, id?: string): Promise<ActionResult<{ id: string }>> {
  const p = z.object({ commission_pct: num(0, 100).transform((v) => v ?? 0), commission_bonus_pct: num(0, 100).transform((v) => v ?? 0) }).safeParse(input);
  if (!p.success) return fromZod(p.error);
  if (!id) return { ok: false, error: "Vendedor inválido." };
  return upsert("sellers", p.data, id, "Regra de comissão salva.");
}
export async function closeCommission(sellerId: string, month: string, due: string | null): Promise<ActionResult> {
  const { s, supabase } = await ctx();
  const { error } = await supabase.rpc("close_commission", { p_org: s.org.id, p_seller: sellerId, p_month: month, p_due: due || null });
  if (error) return fromDbError(error);
  revalidatePath("/financeiro", "layout");
  return done(due ? "Comissão fechada e conta a pagar criada." : "Comissão fechada.");
}
export async function reopenCommission(id: string): Promise<ActionResult> {
  const { supabase } = await ctx();
  const { error } = await supabase.rpc("reopen_commission", { p_closing: id });
  if (error) return fromDbError(error);
  revalidatePath("/financeiro", "layout");
  return done("Fechamento desfeito.");
}

// ------------------------------------------------------------------ Universidade
const trackSchema = z.object({ category: z.enum(Object.keys(TRACK_CATEGORY) as [string, ...string[]]), title: z.string().trim().min(3, "Informe o título.").max(120),
  description: txt(2000), position: num(0, 999).transform((v) => v ?? 0), published: bool, required_role_ids: uuids });
export async function saveTrack(input: Record<string, unknown>, id?: string) {
  const p = trackSchema.safeParse(input); if (!p.success) return fromZod(p.error);
  const { s } = await ctx(); return upsert("training_tracks", { ...p.data, ...(id ? {} : { org_id: s.org.id }) }, id, "Trilha salva.");
}
export async function deleteTrack(id: string) { return remove("training_tracks", id, "Trilha excluída."); }
export async function createSuggestedTracks(): Promise<ActionResult> {
  const { s, supabase } = await ctx();
  const { data: existing } = await supabase.from("training_tracks").select("category").eq("org_id", s.org.id);
  const have = new Set((existing ?? []).map((x) => x.category));
  const rows = SUGGESTED_TRACK_ORDER.filter((k) => !have.has(k)).map((k, i) => ({ org_id: s.org.id, category: k, title: TRACK_CATEGORY[k]!.label, description: TRACK_CATEGORY[k]!.hint, position: i, published: false }));
  if (!rows.length) return { ok: true, message: "As trilhas sugeridas já existem." };
  const { error } = await supabase.from("training_tracks").insert(rows);
  if (error) return fromDbError(error);
  return done(`${rows.length} trilha(s) criada(s) em rascunho. Adicione aulas e publique.`);
}
const lessonSchema = z.object({ track_id: z.uuid(), kind: z.enum(["texto", "video", "documento", "aula"]), title: z.string().trim().min(2, "Informe o título.").max(160),
  body: txt(50000), video_url: z.union([z.literal(""), z.url("Link inválido.").refine((u) => u.startsWith("https://"), "Use um link https://")]).optional().transform((v) => v || null),
  scheduled_at: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/)]).optional().transform((v) => (v ? `${v.slice(0, 16)}:00-03:00` : null)),
  location: txt(200), duration_min: num(1, 600), position: num(0, 999).transform((v) => v ?? 0) })
  .refine((l) => l.kind !== "video" || l.video_url, { path: ["video_url"], message: "Informe o link do vídeo." });
export async function saveLesson(input: Record<string, unknown>, id?: string) {
  const p = lessonSchema.safeParse(input); if (!p.success) return fromZod(p.error);
  const { s } = await ctx(); return upsert("training_lessons", { ...p.data, ...(id ? {} : { org_id: s.org.id }) }, id, "Aula salva.");
}
export async function deleteLesson(id: string) { return remove("training_lessons", id, "Aula excluída."); }
export async function toggleLessonDone(lessonId: string, doneFlag: boolean): Promise<ActionResult> {
  const { s, supabase } = await ctx();
  const { error } = doneFlag
    ? await supabase.from("training_progress").upsert({ lesson_id: lessonId, user_id: s.user.id, org_id: s.org.id }, { onConflict: "lesson_id,user_id" })
    : await supabase.from("training_progress").delete().eq("lesson_id", lessonId).eq("user_id", s.user.id);
  if (error) return fromDbError(error);
  return done(doneFlag ? "Aula concluída." : "Marcação removida.");
}
export async function saveAssessment(input: Record<string, unknown>, trackId?: string): Promise<ActionResult<{ id: string }>> {
  if (!trackId) return { ok: false, error: "Trilha inválida." };
  const p = z.object({ title: z.string().trim().min(2).max(120).default("Avaliação"), pass_pct: num(1, 100).transform((v) => v ?? 70), questions: z.string().default("") }).safeParse(input);
  if (!p.success) return fromZod(p.error);
  const parsed = parseQuestions(p.data.questions);
  if (parsed.errors.length) return { ok: false, error: parsed.errors.join(" "), fieldErrors: { questions: parsed.errors[0]! } };
  const { s, supabase } = await ctx();
  const { data, error } = await supabase.from("training_assessments").upsert({ org_id: s.org.id, track_id: trackId, title: p.data.title, pass_pct: p.data.pass_pct, questions: parsed.questions },
    { onConflict: "track_id" }).select("id").single();
  if (error) return fromDbError(error);
  return done(`Avaliação salva com ${parsed.questions.length} questão(ões).`, { id: data.id as string });
}
export async function submitAssessment(assessmentId: string, answers: number[]): Promise<ActionResult<{ score_pct: number; passed: boolean; acertos: number; total: number; erradas: number[] }>> {
  const { supabase } = await ctx();
  const { data, error } = await supabase.rpc("submit_assessment", { p_assessment: assessmentId, p_answers: answers });
  if (error) return fromDbError(error);
  return done("Avaliação enviada.", data as { score_pct: number; passed: boolean; acertos: number; total: number; erradas: number[] });
}
export async function assignTrack(input: Record<string, unknown>): Promise<ActionResult<{ id: string }>> {
  const p = z.object({ track_id: z.uuid(), user_ids: uuids.refine((v) => v.length > 0, "Escolha ao menos uma pessoa."), due_on: date }).safeParse(input);
  if (!p.success) return fromZod(p.error);
  const { s, supabase } = await ctx();
  const { error } = await supabase.from("training_assignments").upsert(p.data.user_ids.map((u) => ({ org_id: s.org.id, track_id: p.data.track_id, user_id: u, due_on: p.data.due_on })),
    { onConflict: "track_id,user_id", ignoreDuplicates: true });
  if (error) return fromDbError(error);
  return done("Treinamento atribuído.", { id: p.data.track_id });
}

// ------------------------------------------------------------------ avaliações
export async function saveReview(input: Record<string, unknown>, id?: string): Promise<ActionResult<{ id: string }>> {
  const scores: Record<string, number> = {};
  for (const [k, v] of Object.entries(input)) if (k.startsWith("score_") && v !== "" && v !== undefined) {
    const n = Number(v); if (!Number.isInteger(n) || n < 1 || n > 5) return { ok: false, error: "Notas vão de 1 a 5.", fieldErrors: { [k]: "1 a 5" } };
    scores[k.slice(6)] = n;
  }
  const p = z.object({ employee_id: z.uuid("Escolha o colaborador."), period_label: z.string().trim().min(2, "Informe o período.").max(60), review_date: dateReq,
    strengths: txt(3000), improvements: txt(3000), action_plan: txt(3000), share: bool }).safeParse(input);
  if (!p.success) return fromZod(p.error);
  if (!Object.keys(scores).length) return { ok: false, error: "Dê nota a pelo menos um critério." };
  const { s } = await ctx();
  const { share, ...rest } = p.data;
  return upsert("performance_reviews", { ...rest, scores, ...(share ? { status: "compartilhada" } : {}), ...(id ? {} : { org_id: s.org.id }) }, id, share ? "Avaliação compartilhada com o colaborador." : "Avaliação salva como rascunho.");
}
export async function ackReview(id: string, comment: string): Promise<ActionResult> {
  const { supabase } = await ctx();
  const { error, count } = await supabase.from("performance_reviews").update({ employee_ack_at: new Date().toISOString(), employee_comment: comment.trim().slice(0, 2000) || null }, { count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Sem permissão." };
  return done("Ciência registrada.");
}
export async function deleteReview(id: string) { return remove("performance_reviews", id, "Avaliação excluída."); }

// ------------------------------------------------------------------ documentos
const docSchema = z.object({ employee_id: z.uuid(), category: z.enum(["contrato", "admissao", "identificacao", "certificado", "politica", "ferias", "atestado", "advertencia", "desligamento", "outro"]),
  title: z.string().trim().min(2).max(160), storage_path: z.string().min(10), file_name: z.string().min(1).max(200), mime_type: z.string().max(120).optional(), size_bytes: z.number().int().positive().max(15 * 1024 * 1024),
  confidential: z.boolean(), visible_to_employee: z.boolean(), expires_on: date });
export async function registerDocument(input: z.input<typeof docSchema>): Promise<ActionResult<{ id: string }>> {
  const p = docSchema.safeParse(input); if (!p.success) return fromZod(p.error);
  const { s, supabase } = await ctx();
  if (!p.data.storage_path.startsWith(`${s.org.id}/${p.data.employee_id}/`)) return { ok: false, error: "Caminho de arquivo inválido." };
  const { data, error } = await supabase.from("employee_documents").insert({ org_id: s.org.id, ...p.data }).select("id").single();
  if (error) { await supabase.storage.from("hr-documents").remove([p.data.storage_path]); return fromDbError(error); }
  return done("Documento anexado.", { id: data.id as string });
}
export async function documentUrl(path: string): Promise<string | null> {
  const { supabase } = await ctx();
  const { data } = await supabase.storage.from("hr-documents").createSignedUrl(path, 60);
  return data?.signedUrl ?? null;
}
export async function deleteDocument(id: string, path: string): Promise<ActionResult> {
  const r = await remove("employee_documents", id, "Documento excluído.");
  if (r.ok) { const { supabase } = await ctx(); await supabase.storage.from("hr-documents").remove([path]); }
  return r;
}

// ------------------------------------------------------------------ comunicados
const annSchema = z.object({ title: z.string().trim().min(3, "Informe o título.").max(160), body: z.string().trim().min(1, "Escreva o comunicado.").max(10000),
  audience: z.enum(["todos", "cargos", "unidade"]).default("todos"), role_ids: uuids, unit_id: uuidOpt, pinned: bool, requires_ack: bool, expires_on: date, publish: bool })
  .refine((a) => a.audience !== "cargos" || a.role_ids.length > 0, { path: ["role_ids"], message: "Escolha ao menos um cargo." })
  .refine((a) => a.audience !== "unidade" || a.unit_id, { path: ["unit_id"], message: "Escolha a unidade." });
export async function saveAnnouncement(input: Record<string, unknown>, id?: string) {
  const p = annSchema.safeParse(input); if (!p.success) return fromZod(p.error);
  const { s } = await ctx();
  const { publish, ...rest } = p.data;
  return upsert("announcements", { ...rest, ...(publish ? { published_at: new Date().toISOString() } : {}), ...(id ? {} : { org_id: s.org.id }) }, id, publish ? "Comunicado publicado e equipe avisada." : "Rascunho salvo.");
}
export async function deleteAnnouncement(id: string) { return remove("announcements", id, "Comunicado excluído."); }
export async function markAnnouncement(id: string, ack: boolean): Promise<ActionResult> {
  const { s, supabase } = await ctx();
  const { error } = await supabase.from("announcement_reads").upsert({ announcement_id: id, user_id: s.user.id, org_id: s.org.id, ...(ack ? { acknowledged_at: new Date().toISOString() } : {}) }, { onConflict: "announcement_id,user_id" });
  if (error) return fromDbError(error);
  return done(ack ? "Ciência registrada." : "Marcado como lido.");
}

// ------------------------------------------------------------------ checklists
const tplSchema = z.object({ name: z.string().trim().min(3, "Informe o nome.").max(120), category: z.enum(["abertura", "fechamento", "araras", "limpeza", "reposicao", "caixa", "recebimento", "digital", "outro"]),
  unit_id: uuidOpt, description: txt(1000), schedule: z.enum(["agendado", "sob_demanda"]).default("agendado"),
  weekdays: z.union([z.string(), z.array(z.string())]).optional().transform((v) => (Array.isArray(v) ? v : v ? [v] : []).map(Number).filter((n) => n >= 1 && n <= 7)),
  due_time: time, assignee_user_id: uuidOpt, active: bool, items: lines })
  .refine((t) => t.schedule === "sob_demanda" || t.weekdays.length > 0, { path: ["weekdays"], message: "Escolha os dias." })
  .refine((t) => t.items.length > 0, { path: ["items"], message: "Inclua ao menos um item (um por linha; comece com ? para opcional)." });
export async function saveChecklistTemplate(input: Record<string, unknown>, id?: string): Promise<ActionResult<{ id: string }>> {
  const p = tplSchema.safeParse({ active: true, ...input }); if (!p.success) return fromZod(p.error);
  const { s, supabase } = await ctx();
  const { items, ...row } = p.data;
  const r = await upsert("checklist_templates", { ...row, ...(id ? {} : { org_id: s.org.id }) }, id, "Modelo salvo.");
  if (!r.ok || !r.data) return r;
  const tid = r.data.id;
  await supabase.from("checklist_template_items").delete().eq("template_id", tid);
  const { error } = await supabase.from("checklist_template_items").insert(items.map((t, i) => ({ org_id: s.org.id, template_id: tid, text: t.replace(/^\?\s*/, "").slice(0, 300), required: !t.startsWith("?"), position: i })));
  if (error) return fromDbError(error);
  return r;
}
export async function deleteChecklistTemplate(id: string) { return remove("checklist_templates", id, "Modelo excluído (execuções passadas ficam no histórico)."); }
export async function createSuggestedChecklists(): Promise<ActionResult> {
  const { s, supabase } = await ctx();
  const { data: existing } = await supabase.from("checklist_templates").select("category").eq("org_id", s.org.id);
  const have = new Set((existing ?? []).map((x) => x.category));
  let n = 0;
  for (const t of SUGGESTED_CHECKLISTS.filter((t) => !have.has(t.category))) {
    const { data, error } = await supabase.from("checklist_templates").insert({ org_id: s.org.id, name: t.name, category: t.category, due_time: t.due_time, weekdays: t.weekdays.length ? t.weekdays : [1, 2, 3, 4, 5, 6], schedule: t.schedule }).select("id").single();
    if (error) return fromDbError(error);
    const r = await supabase.from("checklist_template_items").insert(t.items.map(([text, required], i) => ({ org_id: s.org.id, template_id: data.id, text, required, position: i })));
    if (r.error) return fromDbError(r.error);
    n++;
  }
  return done(n ? `${n} modelo(s) criado(s). Revise os itens e defina os responsáveis.` : "Os modelos sugeridos já existem.");
}
export async function startChecklist(templateId: string, assignee?: string | null): Promise<ActionResult<{ id: string }>> {
  const { supabase } = await ctx();
  const { data, error } = await supabase.rpc("start_checklist", { p_template: templateId, p_day: null, p_assignee: assignee || null });
  if (error) return fromDbError(error);
  return done("Checklist iniciado.", { id: data as string });
}
export async function toggleRunItem(id: string, doneFlag: boolean, note?: string): Promise<ActionResult> {
  const { supabase } = await ctx();
  const { error, count } = await supabase.from("checklist_run_items").update({ done: doneFlag, ...(note !== undefined ? { note: note.slice(0, 300) || null } : {}) }, { count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Só o responsável pelo checklist ou a gestão pode marcar." };
  return done(doneFlag ? "Item feito." : "Item desmarcado.");
}
export async function setRunStatus(id: string, status: "pendente" | "em_andamento" | "concluido" | "nao_realizado", notes?: string): Promise<ActionResult> {
  const { supabase } = await ctx();
  const { error, count } = await supabase.from("checklist_runs").update({ status, ...(notes !== undefined ? { notes: notes.slice(0, 500) || null } : {}) }, { count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Só o responsável pelo checklist ou a gestão pode alterar." };
  return done(status === "concluido" ? "Checklist concluído." : status === "nao_realizado" ? "Registrado como não realizado." : "Checklist reaberto.");
}
export async function reassignRun(id: string, userId: string | null): Promise<ActionResult> {
  const { supabase } = await ctx();
  const { error, count } = await supabase.from("checklist_runs").update({ assigned_to: userId || null }, { count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Sem permissão." };
  return done("Responsável alterado.");
}
