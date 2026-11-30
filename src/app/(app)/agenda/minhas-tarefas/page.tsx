import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { loadPeople, loadProjects, TASK_SELECT, withSubtaskCounts } from "@/modules/agenda/queries";
import { TaskViews, type ViewTask } from "@/modules/agenda/ui/task-views";

export const metadata: Metadata = { title: "Minhas tarefas" };

export default async function MyTasksPage() {
  const s = await getSession();
  const supabase = await createClient();
  const [tasks, people, projects] = await Promise.all([
    supabase.from("tasks").select(TASK_SELECT).eq("org_id", s.org.id).eq("assigned_to", s.user.id).is("parent_id", null).order("due_date", { nullsFirst: false }).limit(800),
    loadPeople(s.org.id), loadProjects(s.org.id)]);
  return <TaskViews tasks={(await withSubtaskCounts(s.org.id, (tasks.data ?? []) as unknown as ViewTask[]))} opts={{ people, projects }} defaults={{ assigned_to: s.user.id }} showAssignee={false} />;
}
