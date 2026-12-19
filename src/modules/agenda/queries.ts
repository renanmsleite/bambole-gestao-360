import "server-only";
import { createClient } from "@/lib/supabase/server";

export type Person = { id: string; name: string };
export type TaskRow = { id: string; title: string; description: string | null; status: string; priority: string; due_date: string | null; due_time: string | null; assigned_to: string | null;
  department: string | null; project_id: string | null; parent_id: string | null; recurrence: unknown; created_at: string; created_by: string | null; tags: string[]; series_id: string | null;
  projects: { name: string } | null; checklist: { done: boolean }[] };
export const TASK_SELECT = "id, title, description, status, priority, due_date, due_time, assigned_to, department, project_id, parent_id, recurrence, created_at, created_by, tags, series_id, projects(name), checklist:task_checklist_items(done)";

export async function loadPeople(orgId: string): Promise<Person[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("memberships").select("user_id, profiles(full_name, email)").eq("org_id", orgId).eq("is_api", false).eq("active", true);
  return (data ?? []).map((m) => { const p = m.profiles as unknown as { full_name: string | null; email: string } | null; return { id: m.user_id, name: p?.full_name || p?.email || "Usuário" }; })
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}
export async function loadProjects(orgId: string, open = true) {
  const supabase = await createClient();
  let q = supabase.from("projects").select("id, name, status, color").eq("org_id", orgId).order("name");
  if (open) q = q.in("status", ["planejado", "em_andamento", "pausado"]);
  const { data } = await q;
  return data ?? [];
}

/** Conta subtarefas por tarefa (evita o embed ambíguo da chave autorreferente). */
export async function withSubtaskCounts<T extends { id: string }>(orgId: string, rows: T[]): Promise<(T & { subtasks: { count: number }[] })[]> {
  if (!rows.length) return [];
  const supabase = await createClient();
  const { data } = await supabase.from("tasks").select("parent_id").eq("org_id", orgId).not("parent_id", "is", null).limit(5000);
  const m = new Map<string, number>();
  for (const r of data ?? []) m.set(r.parent_id as string, (m.get(r.parent_id as string) ?? 0) + 1);
  return rows.map((r) => ({ ...r, subtasks: [{ count: m.get(r.id) ?? 0 }] }));
}
