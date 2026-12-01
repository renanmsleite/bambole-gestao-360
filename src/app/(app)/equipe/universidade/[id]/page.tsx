import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatDateTime } from "@/lib/format";
import { LESSON_KIND, questionsToText, TRACK_CATEGORY, videoEmbed, type Question } from "@/lib/people";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { loadPeople } from "@/modules/agenda/queries";
import { loadEmployees, loadJobRoles, nameOf } from "@/modules/equipe/queries";
import { lessonFields, trackFields } from "@/modules/equipe/university";
import { PeopleFormButton } from "@/modules/equipe/ui/form";
import { AssessmentTaker, DeleteButton, LessonDoneToggle, LessonFiles } from "@/modules/equipe/ui/controls";

export const metadata: Metadata = { title: "Trilha de treinamento" };
type L = { id: string; kind: string; title: string; body: string | null; video_url: string | null; scheduled_at: string | null; location: string | null; duration_min: number | null; position: number; track_id: string };

export default async function TrackPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ aula?: string }> }) {
  const { id } = await params; const sp = await searchParams;
  const s = await getSession();
  const supabase = await createClient();
  const { data: track } = await supabase.from("training_tracks").select("id, category, title, description, published, position, required_role_ids").eq("id", id).eq("org_id", s.org.id).maybeSingle();
  if (!track) notFound();
  const P = s.permissions, editor = can(P, "equipe.universidade", "edit"), oversight = editor || can(P, "equipe.gestao");
  const [lessons, prog, assess, myAttempts, editorAssess, roles, people, emps, assigns, teamProg, teamAttempts] = await Promise.all([
    supabase.from("training_lessons").select("id, kind, title, body, video_url, scheduled_at, location, duration_min, position, track_id").eq("track_id", id).order("position").order("created_at"),
    supabase.from("training_progress").select("lesson_id").eq("user_id", s.user.id),
    supabase.rpc("get_assessment", { p_track: id }),
    supabase.from("training_attempts").select("score_pct, passed, created_at, training_assessments!inner(track_id)").eq("user_id", s.user.id).eq("training_assessments.track_id", id).order("created_at", { ascending: false }).limit(1),
    editor ? supabase.from("training_assessments").select("id, title, pass_pct, questions").eq("track_id", id).maybeSingle() : Promise.resolve({ data: null }),
    loadJobRoles(s.org.id), loadPeople(s.org.id), loadEmployees(s.org.id),
    oversight ? supabase.from("training_assignments").select("user_id, due_on").eq("track_id", id) : Promise.resolve({ data: [] }),
    oversight ? supabase.from("training_progress").select("lesson_id, user_id") : Promise.resolve({ data: [] }),
    oversight ? supabase.from("training_attempts").select("user_id, score_pct, passed, training_assessments!inner(track_id)").eq("training_assessments.track_id", id) : Promise.resolve({ data: [] }),
  ]);
  const ls = (lessons.data ?? []) as L[];
  const done = new Set((prog.data ?? []).map((p) => p.lesson_id));
  const current = ls.find((l) => l.id === sp.aula) ?? ls.find((l) => !done.has(l.id)) ?? ls[0];
  const embed = videoEmbed(current?.video_url);
  const a = assess.data as { id: string; title: string; pass_pct: number; questions: { q: string; options: string[] }[] } | null;
  const last = (myAttempts.data ?? [])[0] as { score_pct: number; passed: boolean } | undefined;
  const ea = editorAssess.data as { title: string; pass_pct: number; questions: Question[] } | null;
  const idx = current ? ls.findIndex((l) => l.id === current.id) : -1;
  const lessonIds = new Set(ls.map((l) => l.id));
  const learners = emps.filter((e) => e.user_id && ((assigns.data ?? []).some((x) => x.user_id === e.user_id) || (e.job_role_id && track.required_role_ids.includes(e.job_role_id))
    || (teamProg.data ?? []).some((p) => p.user_id === e.user_id && lessonIds.has(p.lesson_id))));
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><Link href="/equipe/universidade" className="text-[12px] text-muted hover:underline">← Universidade Bambolê</Link>
          <h2 className="text-lg font-semibold">{track.title} {!track.published && <Badge variant="outline">rascunho</Badge>}</h2>
          <p className="text-[13px] text-muted">{TRACK_CATEGORY[track.category]?.label}{track.description ? ` · ${track.description}` : ""}</p></div>
        {editor && <div className="flex flex-wrap gap-2">
          <PeopleFormButton action="lesson" title="Nova aula" fields={lessonFields()} defaults={{ track_id: id, kind: "texto", position: ls.length }} trigger={<Button size="sm">Nova aula</Button>} />
          <PeopleFormButton action="assessment" title="Prova da trilha" columns={1} targetId={id} row={ea ? { title: ea.title, pass_pct: ea.pass_pct, questions: questionsToText(ea.questions) } : null}
            defaults={{ title: "Avaliação", pass_pct: 70 }} description="Uma questão por bloco, separados por linha em branco. Primeira linha: enunciado. Depois, as alternativas; marque a correta com *."
            fields={[{ name: "title", label: "Título" }, { name: "pass_pct", label: "Nota mínima (%)", type: "number" },
              { name: "questions", label: "Questões", type: "textarea", rows: 14, placeholder: "Em quanto tempo devemos cumprimentar quem entra?\n* Em até 10 segundos\n- Depois de terminar o que estou fazendo\n- Só se a pessoa pedir ajuda" }]}
            trigger={<Button size="sm" variant="outline">{ea ? `Prova (${ea.questions.length})` : "Criar prova"}</Button>} />
          <PeopleFormButton action="assign" title="Atribuir treinamento" columns={1} defaults={{ track_id: id }} fields={[{ name: "track_id", label: "", type: "hidden" },
            { name: "user_ids", label: "Pessoas", type: "multi", options: people.map((p) => [p.id, p.name]) }, { name: "due_on", label: "Concluir até", type: "date" }]} trigger={<Button size="sm" variant="outline">Atribuir</Button>} />
          <PeopleFormButton action="track" title="Editar trilha" fields={trackFields(roles.map((r) => [r.id, r.name]))} row={track as unknown as Record<string, unknown> & { id: string }} trigger={<Button size="sm" variant="ghost">Editar</Button>} />
          {can(P, "equipe.universidade", "delete") && <DeleteButton kind="track" id={id} what="esta trilha e todas as aulas" />}</div>}
      </div>
      <div className="grid gap-3 lg:grid-cols-[260px_1fr]">
        <Card className="h-fit"><CardContent className="p-2">{ls.length === 0 ? <p className="p-2 text-[13px] text-muted">Nenhuma aula ainda.</p> : (
          <ol className="grid gap-0.5">{ls.map((l, i) => <li key={l.id}><Link href={`?aula=${l.id}`} className={`flex items-start gap-2 rounded-md px-2 py-1.5 text-[13px] hover:bg-surface-2 ${current?.id === l.id ? "bg-surface-2 font-medium" : ""}`}>
            <span className={`mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border text-[9px] ${done.has(l.id) ? "border-success bg-success text-white" : "border-border"}`}>{done.has(l.id) ? "✓" : i + 1}</span>
            <span>{l.title}<span className="block text-[11px] font-normal text-muted">{LESSON_KIND[l.kind]}{l.duration_min ? ` · ${l.duration_min} min` : ""}</span></span></Link></li>)}
            {a && <li><a href="#prova" className="flex items-center gap-2 rounded-md px-2 py-1.5 text-[13px] hover:bg-surface-2"><span className={`grid size-4 place-items-center rounded-full border text-[9px] ${last?.passed ? "border-success bg-success text-white" : "border-border"}`}>{last?.passed ? "✓" : "?"}</span>Prova</a></li>}</ol>)}</CardContent></Card>
        <div className="grid content-start gap-3">
          {current && <Card><CardHeader><CardTitle>{current.title}</CardTitle>
            {editor && <div className="flex items-center gap-1"><PeopleFormButton action="lesson" title="Editar aula" fields={lessonFields()} row={current as unknown as Record<string, unknown> & { id: string }} trigger={<Button size="sm" variant="ghost">Editar</Button>} />
              <DeleteButton kind="lesson" id={current.id} what="esta aula" /></div>}</CardHeader>
            <CardContent className="grid gap-3 pt-2 text-[14px] leading-relaxed">
              {current.kind === "aula" && current.scheduled_at && <p className="rounded-md bg-info/10 px-3 py-2 text-[13px] text-info">Encontro em {formatDateTime(current.scheduled_at)}{current.location ? ` · ${current.location}` : ""}</p>}
              {embed ? <div className="aspect-video overflow-hidden rounded-md border border-border"><iframe src={embed} title={current.title} className="size-full" allow="accelerometer; encrypted-media; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" /></div>
                : current.video_url && <a href={current.video_url} target="_blank" rel="noopener noreferrer" className="text-[13px] underline">Abrir vídeo em nova aba</a>}
              {current.body ? <div className="whitespace-pre-line">{current.body}</div> : !embed && !current.video_url && <p className="text-[13px] text-muted">Sem conteúdo escrito.</p>}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                <div className="flex gap-2"><LessonDoneToggle lessonId={current.id} done={done.has(current.id)} /><LessonFiles orgId={s.org.id} lessonId={current.id} canEdit={editor} /></div>
                <div className="flex gap-2 text-[13px]">{idx > 0 && <Link href={`?aula=${ls[idx - 1]!.id}`} className="underline">← anterior</Link>}{idx < ls.length - 1 && <Link href={`?aula=${ls[idx + 1]!.id}`} className="underline">próxima →</Link>}</div>
              </div></CardContent></Card>}
          {a && <Card id="prova"><CardHeader><CardTitle>{a.title}</CardTitle></CardHeader><CardContent className="pt-2"><AssessmentTaker assessment={a} last={last ?? null} /></CardContent></Card>}
          {oversight && learners.length > 0 && <Card><CardHeader><CardTitle>Progresso da equipe</CardTitle></CardHeader>
            <CardContent className="overflow-x-auto pt-2"><table className="w-full text-[12px]"><thead className="text-left text-muted"><tr><th className="py-1">Pessoa</th><th>Aulas</th><th>Melhor nota</th><th>Prazo</th></tr></thead>
              <tbody className="divide-y divide-border">{learners.map((e) => { const d = (teamProg.data ?? []).filter((p) => p.user_id === e.user_id && lessonIds.has(p.lesson_id)).length;
                const best = Math.max(-1, ...(teamAttempts.data ?? []).filter((x) => x.user_id === e.user_id).map((x) => x.score_pct));
                const due = (assigns.data ?? []).find((x) => x.user_id === e.user_id)?.due_on; return (
                <tr key={e.id}><td className="py-1.5">{nameOf(e)}</td><td>{d}/{ls.length}</td><td>{best >= 0 ? `${best}%` : "—"}</td><td>{due ? formatDate(due) : e.job_role_id && track.required_role_ids.includes(e.job_role_id) ? "obrigatória pelo cargo" : "—"}</td></tr>); })}</tbody></table></CardContent></Card>}
        </div>
      </div>
    </div>
  );
}
