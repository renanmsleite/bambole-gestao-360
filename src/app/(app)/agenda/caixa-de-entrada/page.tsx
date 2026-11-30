import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { loadPeople, loadProjects } from "@/modules/agenda/queries";
import { InboxList } from "@/modules/agenda/ui/inbox";

export const metadata: Metadata = { title: "Caixa de entrada" };

export default async function InboxPage() {
  const s = await getSession();
  const supabase = await createClient();
  const [{ data }, people, projects, done] = await Promise.all([
    supabase.from("inbox_items").select("id, text, created_at, ai_suggestion").eq("org_id", s.org.id).eq("status", "novo").order("created_at", { ascending: false }).limit(200),
    loadPeople(s.org.id), loadProjects(s.org.id),
    supabase.from("inbox_items").select("id", { count: "exact", head: true }).eq("org_id", s.org.id).eq("status", "processado")]);
  return (
    <Card><CardHeader><div><CardTitle>Caixa de entrada ({(data ?? []).length})</CardTitle>
      <CardDescription>Capture primeiro, organize depois. A sugestão (IA quando configurada, ou regras automáticas) indica tipo, departamento, prioridade, responsável e prazo; você revisa e confirma. {done.count ? `${done.count} item(ns) já organizados.` : ""}</CardDescription></div></CardHeader>
      <CardContent className="pt-2"><InboxList items={(data ?? []) as never} people={people} projects={projects} aiEnabled={Boolean(process.env.ANTHROPIC_API_KEY)} /></CardContent></Card>
  );
}
