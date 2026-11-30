import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { loadPeople, loadProjects } from "@/modules/agenda/queries";
import { NotesWorkspace } from "@/modules/agenda/ui/notes";

export const metadata: Metadata = { title: "Anotações" };

export default async function NotesPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { id } = await searchParams;
  const s = await getSession();
  const supabase = await createClient();
  const [{ data }, people, projects] = await Promise.all([supabase.from("notes").select("id, title, content, shared, pinned, project_id, updated_at, created_by").eq("org_id", s.org.id)
    .order("pinned", { ascending: false }).order("updated_at", { ascending: false }).limit(500), loadPeople(s.org.id), loadProjects(s.org.id, false)]);
  const notes = (data ?? []).map((n) => ({ ...n, mine: n.created_by === s.user.id, author: people.find((p) => p.id === n.created_by)?.name ?? "—" }));
  return <NotesWorkspace notes={notes} projects={projects} initialId={id} />;
}
