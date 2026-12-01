import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDate, todayISO } from "@/lib/format";
import { TRACK_CATEGORY } from "@/lib/people";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { loadEmployees, loadJobRoles } from "@/modules/equipe/queries";
import { trackFields } from "@/modules/equipe/university";
import { PeopleFormButton } from "@/modules/equipe/ui/form";
import { SimpleAction } from "@/modules/equipe/ui/controls";

export const metadata: Metadata = { title: "Universidade Bambolê" };
type T = { id: string; category: string; title: string; description: string | null; published: boolean; position: number; required_role_ids: string[] };

export default async function UniversityPage() {
  const s = await getSession();
  const supabase = await createClient();
  const P = s.permissions, editor = can(P, "equipe.universidade", "edit"), today = todayISO();
  const [tracks, lessons, prog, assigns, attempts, roles, emps] = await Promise.all([
    supabase.from("training_tracks").select("id, category, title, description, published, position, required_role_ids").eq("org_id", s.org.id).order("position"),
    supabase.from("training_lessons").select("id, track_id, duration_min").eq("org_id", s.org.id),
    supabase.from("training_progress").select("lesson_id").eq("user_id", s.user.id),
    supabase.from("training_assignments").select("track_id, due_on").eq("user_id", s.user.id),
    supabase.from("training_attempts").select("assessment_id, passed, training_assessments(track_id)").eq("user_id", s.user.id).eq("passed", true),
    loadJobRoles(s.org.id), loadEmployees(s.org.id)]);
  const me = emps.find((e) => e.user_id === s.user.id);
  const done = new Set((prog.data ?? []).map((p) => p.lesson_id));
  const passed = new Set((attempts.data ?? []).map((a) => (a.training_assessments as unknown as { track_id: string } | null)?.track_id));
  const rows = (tracks.data ?? []) as T[];
  const order = Object.keys(TRACK_CATEGORY);
  const groups = order.map((k) => [k, rows.filter((t) => t.category === k)] as const).filter(([, l]) => l.length);
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-2xl text-[13px] text-muted">Trilhas de treinamento da loja com aulas em texto, vídeo, documentos e encontros presenciais, e provas corrigidas no servidor.</p>
        {editor && <div className="flex gap-2"><SimpleAction action="suggestedTracks" label="Criar as 11 trilhas sugeridas" />
          <PeopleFormButton action="track" title="Nova trilha" fields={trackFields(roles.map((r) => [r.id, r.name]))} defaults={{ category: "atendimento", position: rows.length }} trigger={<Button size="sm">Nova trilha</Button>} /></div>}
      </div>
      {rows.length === 0 ? <EmptyState title="Nenhuma trilha publicada" description={editor ? "Comece pelas trilhas sugeridas (história, cultura, posicionamento, atendimento, vendas, marcas, produtos, organização da loja, WhatsApp, pós-venda e procedimentos) e escreva o conteúdo de cada uma." : "A gestão ainda não publicou treinamentos."} />
        : groups.map(([k, list]) => (
          <section key={k}><h2 className="mb-2 text-[13px] font-semibold">{TRACK_CATEGORY[k]!.label}</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{list.map((t) => {
              const ls = (lessons.data ?? []).filter((l) => l.track_id === t.id), d = ls.filter((l) => done.has(l.id)).length;
              const pct = ls.length ? Math.round((100 * d) / ls.length) : 0;
              const a = (assigns.data ?? []).find((x) => x.track_id === t.id);
              const required = me?.job_role_id && t.required_role_ids.includes(me.job_role_id);
              const mins = ls.reduce((s2, l) => s2 + (l.duration_min ?? 0), 0);
              return (
                <Link key={t.id} href={`/equipe/universidade/${t.id}`}><Card className="h-full transition-colors hover:border-primary/40"><CardContent className="grid gap-2 py-4">
                  <div className="flex items-start justify-between gap-2"><span className="font-medium">{t.title}</span>{!t.published && <Badge variant="outline">rascunho</Badge>}</div>
                  {t.description && <p className="line-clamp-2 text-[12px] text-muted">{t.description}</p>}
                  <div className="flex flex-wrap gap-1">{(required || a) && <Badge variant={a?.due_on && a.due_on < today && pct < 100 ? "danger" : "warning"}>{a?.due_on ? `até ${formatDate(a.due_on)}` : "obrigatória"}</Badge>}
                    {passed.has(t.id) && <Badge variant="success">prova aprovada</Badge>}</div>
                  <div className="h-1.5 rounded-full bg-surface-2"><div className={`h-1.5 rounded-full ${pct === 100 ? "bg-success" : "bg-primary"}`} style={{ width: `${pct}%` }} /></div>
                  <p className="text-[11px] text-muted">{d}/{ls.length} aula(s){mins ? ` · ${mins} min` : ""}</p>
                </CardContent></Card></Link>);
            })}</div></section>))}
    </div>
  );
}
