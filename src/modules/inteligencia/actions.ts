"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { fromDbError, fromZod, type ActionResult } from "@/lib/actions";
import { generateReport } from "@/lib/intelligence/server";

const done = <T,>(m: string, data?: T): ActionResult<T> => { revalidatePath("/inteligencia", "layout"); return { ok: true, message: m, data }; };
const DENIED: ActionResult<never> = { ok: false, error: "Você não tem permissão para esta ação." };
const txt = (max = 2000) => z.string().trim().max(max).optional().transform((v) => v || null);
const date = z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.")]).optional().transform((v) => v || null);
const bool = z.union([z.boolean(), z.literal("on"), z.literal("true"), z.literal("false"), z.literal("")]).optional().transform((v) => v === true || v === "on" || v === "true");
const num = (min: number, max: number) => z.union([z.string(), z.number()]).transform((v, c) => {
  const t = String(v).trim(); const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  if (t === "" || !Number.isFinite(n) || n < min || n > max) { c.addIssue({ code: "custom", message: `Use um valor entre ${min} e ${max}.` }); return z.NEVER; }
  return n;
});
const DEPARTMENTS = ["diretoria", "financeiro", "comercial", "compras", "estoque", "marketing", "crm", "ecommerce", "equipe", "administrativo", "geral"];

// ------------------------------------------------------------------ tarefas a partir de recomendações (sempre com confirmação na tela)
const taskSchema = z.object({
  title: z.string().trim().min(3, "Dê um título à tarefa.").max(200), description: txt(4000),
  priority: z.enum(["baixa", "media", "alta", "urgente"]).default("media"), due_date: date,
  assigned_to: z.union([z.literal(""), z.uuid()]).optional().transform((v) => v || null),
  department: z.string().optional().transform((v) => (v && DEPARTMENTS.includes(v) ? v : null)),
  alert_id: z.union([z.literal(""), z.uuid()]).optional().transform((v) => v || null),
  council_id: z.union([z.literal(""), z.uuid()]).optional().transform((v) => v || null),
  confirmed: z.literal(true, { error: "Confirme a criação da tarefa." }),
});
export async function createTaskFromAi(input: Record<string, unknown>): Promise<ActionResult<{ id: string }>> {
  const p = taskSchema.safeParse(input); if (!p.success) return fromZod(p.error);
  const s = await getSession();
  if (!can(s.permissions, "agenda", "create")) return { ok: false, error: "Você não tem permissão para criar tarefas na Agenda." };
  const supabase = await createClient();
  const t = p.data;
  const { data, error } = await supabase.from("tasks").insert({ org_id: s.org.id, title: t.title, description: t.description, priority: t.priority, due_date: t.due_date,
    assigned_to: t.assigned_to, department: t.department, source: "ia", module: "ia", status: "a_fazer", tags: ["inteligencia"] }).select("id").single();
  if (error) return fromDbError(error);
  if (t.alert_id) await supabase.from("ai_alerts").update({ task_id: data.id }).eq("id", t.alert_id);
  if (t.council_id) {
    const { data: c } = await supabase.from("ai_council_sessions").select("tasks_created").eq("id", t.council_id).maybeSingle();
    if (c) await supabase.from("ai_council_sessions").update({ tasks_created: c.tasks_created + 1 }).eq("id", t.council_id);
  }
  revalidatePath("/agenda", "layout");
  return done("Tarefa criada na Agenda.", { id: data.id as string });
}

export async function listAssignees(): Promise<[string, string][]> {
  const s = await getSession();
  const supabase = await createClient();
  const { data } = await supabase.from("memberships").select("user_id, profiles(full_name, email)").eq("org_id", s.org.id).eq("is_api", false).eq("active", true);
  return (data ?? []).map((m) => { const p = m.profiles as unknown as { full_name: string | null; email: string } | null; return [m.user_id as string, p?.full_name || p?.email || "Usuário"] as [string, string]; })
    .sort((a, b) => a[1].localeCompare(b[1]));
}

// ------------------------------------------------------------------ alertas
export async function setAlertStatus(id: string, status: "aberto" | "resolvido" | "ignorado"): Promise<ActionResult> {
  if (!["aberto", "resolvido", "ignorado"].includes(status)) return { ok: false, error: "Estado inválido." };
  const supabase = await createClient();
  const { error, count } = await supabase.from("ai_alerts").update({ status }, { count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return DENIED;
  return done(status === "aberto" ? "Alerta reaberto." : status === "resolvido" ? "Alerta marcado como resolvido." : "Alerta ignorado até a situação mudar.");
}
export async function refreshAlerts(): Promise<ActionResult> {
  const s = await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("ai_refresh_alerts", { p_org: s.org.id });
  if (error) return fromDbError(error);
  const d = data as { abertos?: number; desativado?: boolean };
  return done(d.desativado ? "Os alertas estão desativados nas configurações." : `Alertas atualizados: ${d.abertos ?? 0} aberto(s) na empresa.`);
}

// ------------------------------------------------------------------ relatórios
export async function generateReportNow(kind: "diario" | "semanal"): Promise<ActionResult<{ id: string }>> {
  const s = await getSession();
  if (!can(s.permissions, "ia.relatorios", "create")) return DENIED;
  if (kind !== "diario" && kind !== "semanal") return { ok: false, error: "Tipo inválido." };
  const supabase = await createClient();
  const r = await generateReport(supabase, s.org.id, kind, s.user.id);
  if (!r.ok) return { ok: false, error: r.error };
  const note = r.status === "ok" ? "" : r.status === "sem_ia" ? " (sem análise da IA: chave não configurada)" : r.status === "orcamento" ? " (sem análise: orçamento ou limite da IA atingido)" : r.status === "desativada" ? "" : " (a análise da IA falhou; os números estão completos)";
  return done(`Relatório gerado${note}.`, { id: r.id });
}
export async function deleteReport(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error, count } = await supabase.from("ai_reports").delete({ count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  return count ? done("Relatório excluído.") : DENIED;
}

// ------------------------------------------------------------------ memória empresarial
const CATS = ["historia", "identidade_visual", "posicionamento", "marcas", "procedimentos", "preferencias_comerciais", "estrategias", "campanhas_aprovadas", "decisoes", "metas", "regras_negocio"] as const;
const knowledgeSchema = z.object({
  category: z.enum(CATS), title: z.string().trim().min(2, "Dê um título.").max(160), content: z.string().trim().min(2, "Escreva o conteúdo.").max(6000),
  tags: z.union([z.string(), z.array(z.string())]).optional().transform((v) => (Array.isArray(v) ? v : (v ?? "").split(",")).map((x) => x.trim().toLowerCase()).filter(Boolean).slice(0, 12)),
  source: txt(200), valid_until: date, status: z.enum(["ativo", "desatualizado"]).default("ativo"), restricted: bool,
});
export async function saveKnowledge(input: Record<string, unknown>, id?: string): Promise<ActionResult<{ id: string }>> {
  const p = knowledgeSchema.safeParse(input); if (!p.success) return fromZod(p.error);
  const s = await getSession();
  const supabase = await createClient();
  const q = id ? supabase.from("knowledge_entries").update(p.data).eq("id", id).select("id").single() : supabase.from("knowledge_entries").insert({ ...p.data, org_id: s.org.id }).select("id").single();
  const { data, error } = await q;
  if (error) return fromDbError(error);
  return done("Memória atualizada.", { id: data.id as string });
}
export async function deleteKnowledge(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error, count } = await supabase.from("knowledge_entries").delete({ count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  return count ? done("Registro excluído da memória.") : DENIED;
}

// ------------------------------------------------------------------ configurações
const settingsSchema = z.object({
  enabled: bool, model: z.string().trim().max(60).optional().transform((v) => v || null).refine((v) => v === null || /^[a-z0-9.\-]{3,60}$/.test(v), "Modelo inválido."),
  monthly_budget_usd: num(0, 10000), user_daily_limit: num(0, 1000), price_input_mtok: num(0, 1000), price_output_mtok: num(0, 1000),
  daily_report: bool, weekly_report: bool, weekly_weekday: num(0, 6), report_ai_analysis: bool, alerts_enabled: bool,
  min_cash: num(-1e9, 1e9), revenue_drop_pct: num(1, 90), min_margin_pct: num(0, 95), inactive_days: num(30, 720), campaign_days: num(1, 90),
  report_recipients: z.union([z.string(), z.array(z.string())]).optional().transform((v) => (Array.isArray(v) ? v : v ? v.split(",") : []).filter((x) => /^[0-9a-f-]{36}$/i.test(x))),
});
export async function saveAiSettings(input: Record<string, unknown>): Promise<ActionResult> {
  const p = settingsSchema.safeParse(input); if (!p.success) return fromZod(p.error);
  const s = await getSession();
  if (!can(s.permissions, "ia.configuracoes", "edit")) return DENIED;
  const supabase = await createClient();
  const { error, count } = await supabase.from("ai_settings").update({ ...p.data, weekly_weekday: Math.round(p.data.weekly_weekday) }, { count: "exact" }).eq("org_id", s.org.id);
  if (error) return fromDbError(error);
  return count ? done("Configurações salvas.") : DENIED;
}

// ------------------------------------------------------------------ histórico
export async function deleteConversation(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.from("ai_conversations").delete().eq("id", id);
  return error ? fromDbError(error) : done("Conversa excluída.");
}
export async function deleteCouncil(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.from("ai_council_sessions").delete().eq("id", id);
  return error ? fromDbError(error) : done("Análise excluída.");
}
