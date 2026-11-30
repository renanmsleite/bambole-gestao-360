"use server";
import { revalidatePath } from "next/cache";
import { randomBytes, createHash } from "node:crypto";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { fromDbError, fromZod, type ActionResult } from "@/lib/actions";
import { taskSchema } from "@/lib/schemas";
import { todayISO } from "@/lib/format";
import { PROJECT_TEMPLATES } from "@/lib/productivity";

const done = <T,>(m: string, data?: T): ActionResult<T> => { revalidatePath("/agenda", "layout"); revalidatePath("/"); return { ok: true, message: m, data }; };
const txt = (max = 500) => z.string().trim().max(max).optional().transform((v) => v || null);
const uuidOpt = z.union([z.literal(""), z.uuid()]).optional().transform((v) => v || null);
const dateOpt = z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.")]).optional().transform((v) => v || null);
const STATUS = z.enum(["caixa_entrada", "a_fazer", "em_andamento", "aguardando", "em_revisao", "concluida", "cancelada"]);
const DEPT = z.union([z.literal(""), z.enum(["diretoria", "financeiro", "comercial", "compras", "estoque", "marketing", "crm", "ecommerce", "equipe", "administrativo", "geral"])]).optional().transform((v) => v || null);
const recurrence = z.object({ freq: z.enum(["daily", "weekly", "monthly", "yearly"]), interval: z.coerce.number().int().min(1).max(365).optional(),
  weekdays: z.array(z.coerce.number().int().min(1).max(7)).max(7).optional(), monthday: z.coerce.number().int().min(1).max(31).optional(),
  until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }).nullable().optional();

/** Criação rápida (Novo › Tarefa) — mantida para o menu global. */
export async function createTask(input: z.input<typeof taskSchema>): Promise<ActionResult> {
  const parsed = taskSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const s = await getSession();
  const supabase = await createClient();
  const { error } = await supabase.from("tasks").insert({ org_id: s.org.id, ...parsed.data, description: parsed.data.description || null });
  if (error) return fromDbError(error);
  return done("Tarefa criada.");
}

const fullTask = z.object({
  title: z.string().trim().min(2, "Informe o título.").max(200), description: txt(10000), department: DEPT, project_id: uuidOpt, parent_id: uuidOpt,
  assigned_to: uuidOpt, due_date: dateOpt, due_time: z.union([z.literal(""), z.string().regex(/^\d{2}:\d{2}$/)]).optional().transform((v) => v || null),
  priority: z.enum(["baixa", "media", "alta", "urgente"]).default("media"), status: STATUS.default("a_fazer"), recurrence,
  tags: z.union([z.array(z.string()), z.string()]).optional().transform((v) => (Array.isArray(v) ? v : (v ?? "").split(",")).map((x) => x.trim()).filter(Boolean).slice(0, 10)),
});
export async function saveTask(input: Record<string, unknown>, id?: string): Promise<ActionResult<{ id: string }>> {
  const p = fullTask.partial({ status: true, priority: true }).extend({ title: fullTask.shape.title }).safeParse(input);
  if (!p.success) return fromZod(p.error);
  if (p.data.recurrence && !p.data.due_date) return { ok: false, error: "Tarefa recorrente precisa de prazo (data da primeira ocorrência).", fieldErrors: { due_date: "Obrigatório na recorrência." } };
  const s = await getSession();
  const supabase = await createClient();
  const row = Object.fromEntries(Object.entries(p.data).filter(([, v]) => v !== undefined));
  if (id) {
    const { error, count } = await supabase.from("tasks").update(row, { count: "exact" }).eq("id", id);
    if (error) return fromDbError(error);
    if (!count) return { ok: false, error: "Sem permissão para alterar esta tarefa." };
    return done("Tarefa salva.", { id });
  }
  const { data, error } = await supabase.from("tasks").insert({ status: "a_fazer", priority: "media", ...row, org_id: s.org.id, unit_id: s.unitId ?? null }).select("id").single();
  return error ? fromDbError(error) : done("Tarefa criada.", { id: data.id });
}
export async function setTaskStatus(id: string, status: z.infer<typeof STATUS>): Promise<ActionResult> {
  if (!STATUS.safeParse(status).success) return { ok: false, error: "Status inválido." };
  const supabase = await createClient();
  const { error, count } = await supabase.from("tasks").update({ status }, { count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Tarefa não encontrada ou sem permissão." };
  return done(status === "concluida" ? "Tarefa concluída." : "Tarefa atualizada.");
}
export async function moveTask(id: string, patch: { status?: string; due_date?: string | null }): Promise<ActionResult> {
  const supabase = await createClient();
  const row: Record<string, unknown> = {};
  if (patch.status) { if (!STATUS.safeParse(patch.status).success) return { ok: false, error: "Status inválido." }; row.status = patch.status; }
  if (patch.due_date !== undefined) row.due_date = patch.due_date;
  const { error } = await supabase.from("tasks").update(row).eq("id", id);
  return error ? fromDbError(error) : done("Tarefa movida.");
}
export async function deleteTask(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error, count } = await supabase.from("tasks").delete({ count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  return count ? done("Tarefa excluída.") : { ok: false, error: "Sem permissão para excluir." };
}

// checklist, comentários e dependências
export async function addChecklistItem(taskId: string, text: string): Promise<ActionResult> {
  if (!text.trim()) return { ok: false, error: "Escreva o item." };
  const s = await getSession();
  const supabase = await createClient();
  const { count } = await supabase.from("task_checklist_items").select("*", { count: "exact", head: true }).eq("task_id", taskId);
  const { error } = await supabase.from("task_checklist_items").insert({ org_id: s.org.id, task_id: taskId, text: text.trim().slice(0, 300), position: count ?? 0 });
  return error ? fromDbError(error) : done("Item adicionado.");
}
export async function toggleChecklistItem(id: string, doneFlag: boolean): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.from("task_checklist_items").update({ done: doneFlag }).eq("id", id);
  return error ? fromDbError(error) : done(doneFlag ? "Item feito." : "Item reaberto.");
}
export async function removeChecklistItem(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.from("task_checklist_items").delete().eq("id", id);
  return error ? fromDbError(error) : done("Item removido.");
}
export async function addComment(taskId: string, body: string): Promise<ActionResult> {
  if (!body.trim()) return { ok: false, error: "Escreva o comentário." };
  const s = await getSession();
  const supabase = await createClient();
  const { error } = await supabase.from("task_comments").insert({ org_id: s.org.id, task_id: taskId, body: body.trim().slice(0, 4000) });
  return error ? fromDbError(error) : done("Comentário publicado.");
}
export async function addDependency(taskId: string, dependsOn: string): Promise<ActionResult> {
  const s = await getSession();
  const supabase = await createClient();
  const { error } = await supabase.from("task_dependencies").insert({ org_id: s.org.id, task_id: taskId, depends_on: dependsOn });
  return error ? fromDbError(error) : done("Dependência adicionada.");
}
export async function removeDependency(taskId: string, dependsOn: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.from("task_dependencies").delete().eq("task_id", taskId).eq("depends_on", dependsOn);
  return error ? fromDbError(error) : done("Dependência removida.");
}

// projetos
const projectSchema = z.object({ name: z.string().trim().min(2).max(120), description: txt(4000), department: DEPT, owner_id: uuidOpt,
  status: z.enum(["planejado", "em_andamento", "pausado", "concluido", "cancelado"]).default("planejado"), start_on: dateOpt, due_on: dateOpt,
  color: z.enum(["primary", "info", "success", "warning", "danger", "accent"]).default("primary"), template_key: txt(30) });
export async function saveProject(input: Record<string, unknown>, id?: string): Promise<ActionResult<{ id: string }>> {
  const p = projectSchema.safeParse(input);
  if (!p.success) return fromZod(p.error);
  const s = await getSession();
  const supabase = await createClient();
  const { template_key, ...row } = p.data;
  if (id) {
    const { error } = await supabase.from("projects").update(row).eq("id", id);
    return error ? fromDbError(error) : done("Projeto salvo.", { id });
  }
  const tpl = template_key ? PROJECT_TEMPLATES[template_key] : null;
  const start = row.start_on ?? todayISO();
  const due = row.due_on ?? (tpl ? new Date(Date.parse(start + "T12:00:00Z") + tpl.days * 864e5).toISOString().slice(0, 10) : null);
  const { data, error } = await supabase.from("projects").insert({ ...row, start_on: start, due_on: due, department: row.department ?? tpl?.department ?? null,
    description: row.description ?? tpl?.description ?? null, owner_id: row.owner_id ?? s.user.id, org_id: s.org.id, template_key }).select("id").single();
  if (error) return fromDbError(error);
  if (tpl) {
    const rows = tpl.tasks.map((t, i) => ({ org_id: s.org.id, project_id: data.id, title: t.t, department: t.d, priority: t.p ?? "media", status: "a_fazer", source: "modelo", position: i,
      due_date: new Date(Date.parse(start + "T12:00:00Z") + t.o * 864e5).toISOString().slice(0, 10) }));
    const { data: created, error: e2 } = await supabase.from("tasks").insert(rows).select("id, position");
    if (e2) return fromDbError(e2);
    const byPos = new Map((created ?? []).map((c) => [c.position, c.id]));
    const deps = tpl.tasks.flatMap((t, i) => (t.after ?? []).map((a) => ({ org_id: s.org.id, task_id: byPos.get(i)!, depends_on: byPos.get(a)! })));
    if (deps.length) { const { error: e3 } = await supabase.from("task_dependencies").insert(deps); if (e3) return fromDbError(e3); }
  }
  return done(tpl ? `Projeto criado com ${tpl.tasks.length} tarefas do modelo. Ajuste responsáveis e prazos.` : "Projeto criado.", { id: data.id });
}

// eventos
const eventSchema = z.object({ title: z.string().trim().min(2).max(200), kind: z.enum(["compromisso", "reuniao_representante", "reuniao_equipe", "gravacao", "entrega_mercadoria", "lancamento", "data_comemorativa", "administrativo", "outro"]),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data."), start: z.union([z.literal(""), z.string().regex(/^\d{2}:\d{2}$/)]).optional(), end: z.union([z.literal(""), z.string().regex(/^\d{2}:\d{2}$/)]).optional(),
  location: txt(200), description: txt(4000), visibility: z.enum(["equipe", "privado"]).default("equipe"), attendees: z.array(z.uuid()).max(50).default([]),
  remind_minutes: z.union([z.literal(""), z.coerce.number().int().min(0).max(20160)]).optional().transform((v) => (v === "" || v === undefined ? null : v)),
  repeat: z.union([z.literal(""), z.enum(["daily", "weekly", "monthly", "yearly"])]).optional(), project_id: uuidOpt });
export async function saveEvent(input: Record<string, unknown>, id?: string): Promise<ActionResult<{ id: string }>> {
  const p = eventSchema.safeParse(input);
  if (!p.success) return fromZod(p.error);
  const s = await getSession();
  const allDay = !p.data.start;
  const startsAt = new Date(`${p.data.date}T${p.data.start || "00:00"}:00-03:00`).toISOString();
  const endsAt = p.data.end && p.data.start ? new Date(`${p.data.date}T${p.data.end}:00-03:00`).toISOString() : null;
  if (endsAt && endsAt < startsAt) return { ok: false, error: "O término é antes do início.", fieldErrors: { end: "Antes do início." } };
  const row = { title: p.data.title, kind: p.data.kind, starts_at: startsAt, ends_at: endsAt, all_day: allDay, location: p.data.location, description: p.data.description,
    visibility: p.data.visibility, attendees: p.data.attendees, remind_minutes: p.data.remind_minutes, recurrence: p.data.repeat ? { freq: p.data.repeat } : null, project_id: p.data.project_id };
  const supabase = await createClient();
  const q = id ? supabase.from("calendar_events").update(row).eq("id", id).select("id").single() : supabase.from("calendar_events").insert({ ...row, org_id: s.org.id }).select("id").single();
  const { data, error } = await q;
  return error ? fromDbError(error) : done("Compromisso salvo.", { id: data.id });
}
export async function deleteEvent(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error, count } = await supabase.from("calendar_events").delete({ count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  return count ? done("Compromisso excluído.") : { ok: false, error: "Sem permissão." };
}

// anotações
export async function saveNote(input: { title: string; content: string; shared?: boolean; pinned?: boolean; project_id?: string | null }, id?: string): Promise<ActionResult<{ id: string }>> {
  const title = input.title?.trim() || "Sem título";
  if (title.length > 200 || (input.content ?? "").length > 100000) return { ok: false, error: "Anotação muito longa." };
  const s = await getSession();
  const supabase = await createClient();
  const row = { title, content: input.content ?? "", shared: Boolean(input.shared), pinned: Boolean(input.pinned), project_id: input.project_id || null };
  const q = id ? supabase.from("notes").update(row).eq("id", id).select("id").single() : supabase.from("notes").insert({ ...row, org_id: s.org.id }).select("id").single();
  const { data, error } = await q;
  return error ? fromDbError(error) : done("Anotação salva.", { id: data.id });
}
export async function deleteNote(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error, count } = await supabase.from("notes").delete({ count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  return count ? done("Anotação excluída.") : { ok: false, error: "Só quem criou pode excluir." };
}

// lembretes
const reminderSchema = z.object({ title: z.string().trim().min(2).max(200), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data."), time: z.string().regex(/^\d{2}:\d{2}$/, "Informe a hora."),
  notes: txt(1000), task_id: uuidOpt });
export async function saveReminder(input: Record<string, unknown>): Promise<ActionResult<{ id: string }>> {
  const p = reminderSchema.safeParse(input);
  if (!p.success) return fromZod(p.error);
  const s = await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase.from("reminders").insert({ org_id: s.org.id, title: p.data.title, notes: p.data.notes, task_id: p.data.task_id,
    remind_at: new Date(`${p.data.date}T${p.data.time}:00-03:00`).toISOString() }).select("id").single();
  return error ? fromDbError(error) : done("Lembrete criado. Você recebe a notificação na plataforma no horário.", { id: data.id });
}
export async function dismissReminder(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.from("reminders").update({ status: "dispensado" }).eq("id", id);
  return error ? fromDbError(error) : done("Lembrete dispensado.");
}

// caixa de entrada
export async function captureInbox(text: string): Promise<ActionResult<{ id: string }>> {
  const t = text.trim();
  if (t.length < 2) return { ok: false, error: "Escreva algo." };
  const s = await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase.from("inbox_items").insert({ org_id: s.org.id, text: t.slice(0, 2000) }).select("id").single();
  return error ? fromDbError(error) : done("Capturado na caixa de entrada.", { id: data.id });
}
export async function saveInboxSuggestion(id: string, suggestion: unknown): Promise<void> {
  const supabase = await createClient();
  await supabase.from("inbox_items").update({ ai_suggestion: suggestion }).eq("id", id);
}
const convertSchema = z.object({ kind: z.enum(["tarefa", "lembrete", "anotacao", "evento"]), title: z.string().trim().min(2).max(200), department: DEPT,
  priority: z.enum(["baixa", "media", "alta", "urgente"]).default("media"), assigned_to: uuidOpt, due_date: dateOpt, project_id: uuidOpt, time: z.string().optional() });
/** Confirmação explícita do usuário: só aqui a sugestão vira registro. */
export async function convertInbox(id: string, input: Record<string, unknown>): Promise<ActionResult> {
  const p = convertSchema.safeParse(input);
  if (!p.success) return fromZod(p.error);
  const supabase = await createClient();
  const { data: item } = await supabase.from("inbox_items").select("text").eq("id", id).single();
  if (!item) return { ok: false, error: "Item não encontrado." };
  let r: ActionResult<{ id: string }>;
  if (p.data.kind === "tarefa") r = await saveTask({ title: p.data.title, description: item.text, department: p.data.department ?? "", priority: p.data.priority, assigned_to: p.data.assigned_to ?? "", due_date: p.data.due_date ?? "", project_id: p.data.project_id ?? "", status: p.data.due_date || p.data.assigned_to ? "a_fazer" : "caixa_entrada" });
  else if (p.data.kind === "lembrete") r = await saveReminder({ title: p.data.title, date: p.data.due_date ?? todayISO(), time: p.data.time || "09:00", notes: item.text });
  else if (p.data.kind === "evento") r = await saveEvent({ title: p.data.title, kind: "compromisso", date: p.data.due_date ?? todayISO(), start: p.data.time || "", description: item.text });
  else r = await saveNote({ title: p.data.title, content: item.text, project_id: p.data.project_id });
  if (!r.ok) return r;
  await supabase.from("inbox_items").update({ status: "processado", converted_kind: p.data.kind, converted_id: r.data?.id ?? null, processed_at: new Date().toISOString() }).eq("id", id);
  return done({ tarefa: "Tarefa criada.", lembrete: "Lembrete criado.", anotacao: "Anotação criada.", evento: "Compromisso criado." }[p.data.kind]);
}
export async function discardInbox(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.from("inbox_items").update({ status: "descartado", processed_at: new Date().toISOString() }).eq("id", id);
  return error ? fromDbError(error) : done("Item descartado.");
}

// feed ICS (Google Calendar)
export async function createFeedToken(): Promise<ActionResult<{ token: string }>> {
  const s = await getSession();
  const supabase = await createClient();
  const token = randomBytes(24).toString("base64url");
  const hash = createHash("sha256").update(token).digest("hex");
  await supabase.from("calendar_feed_tokens").delete().eq("user_id", s.user.id).eq("org_id", s.org.id);
  const { error } = await supabase.from("calendar_feed_tokens").insert({ user_id: s.user.id, org_id: s.org.id, token_hash: hash });
  return error ? fromDbError(error) : done("Novo link gerado. O link anterior deixou de funcionar.", { token });
}
export async function revokeFeedToken(): Promise<ActionResult> {
  const s = await getSession();
  const supabase = await createClient();
  const { error } = await supabase.from("calendar_feed_tokens").delete().eq("user_id", s.user.id).eq("org_id", s.org.id);
  return error ? fromDbError(error) : done("Link revogado.");
}
