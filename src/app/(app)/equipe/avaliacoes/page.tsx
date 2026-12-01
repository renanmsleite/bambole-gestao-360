import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDate, todayISO } from "@/lib/format";
import { REVIEW_CRITERIA } from "@/lib/people";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { loadEmployees, nameOf } from "@/modules/equipe/queries";
import { PeopleFormButton, type PeopleField } from "@/modules/equipe/ui/form";
import { AckReview, DeleteButton } from "@/modules/equipe/ui/controls";

export const metadata: Metadata = { title: "Avaliações de desempenho" };
type R = { id: string; employee_id: string; reviewer_id: string | null; period_label: string; review_date: string; scores: Record<string, number>; overall: number | null; strengths: string | null;
  improvements: string | null; action_plan: string | null; status: string; employee_ack_at: string | null; employee_comment: string | null };

export default async function ReviewsPage() {
  const s = await getSession();
  const supabase = await createClient();
  const P = s.permissions;
  const [emps, revs] = await Promise.all([loadEmployees(s.org.id),
    supabase.from("performance_reviews").select("id, employee_id, reviewer_id, period_label, review_date, scores, overall, strengths, improvements, action_plan, status, employee_ack_at, employee_comment").eq("org_id", s.org.id).order("review_date", { ascending: false })]);
  const byId = new Map(emps.map((e) => [e.id, e]));
  const me = emps.find((e) => e.user_id === s.user.id);
  const rows = (revs.data ?? []) as R[];
  const mine = rows.filter((r) => r.employee_id === me?.id);
  const others = rows.filter((r) => r.employee_id !== me?.id);
  const fields: PeopleField[] = [
    { name: "employee_id", label: "Colaborador", type: "select", options: emps.filter((e) => e.user_id !== s.user.id).map((e) => [e.id, nameOf(e)]) },
    { name: "period_label", label: "Período", placeholder: "Ex.: 2º semestre 2026" }, { name: "review_date", label: "Data", type: "date" },
    ...REVIEW_CRITERIA.map(([k, l]) => ({ name: `score_${k}`, label: l, type: "select", allowEmpty: true, options: [["1", "1 — abaixo do esperado"], ["2", "2"], ["3", "3 — dentro do esperado"], ["4", "4"], ["5", "5 — referência"]] } as PeopleField)),
    { name: "strengths", label: "Pontos fortes", type: "textarea" }, { name: "improvements", label: "O que desenvolver", type: "textarea" }, { name: "action_plan", label: "Plano de ação combinado", type: "textarea" },
    { name: "share", label: "Compartilhar com o colaborador agora", type: "checkbox", hint: "Rascunhos ficam visíveis só para quem avalia e para quem tem a permissão de avaliações." },
  ];
  const asRow = (r: R) => ({ ...r, ...Object.fromEntries(Object.entries(r.scores).map(([k, v]) => [`score_${k}`, String(v)])), share: r.status === "compartilhada" });
  const Review = ({ r, showName }: { r: R; showName: boolean }) => (
    <li className="grid gap-1 py-3 text-[13px]">
      <div className="flex flex-wrap items-center justify-between gap-2"><span>{showName && <b>{byId.get(r.employee_id) ? nameOf(byId.get(r.employee_id)!) : "—"} · </b>}{r.period_label} <span className="text-[11px] text-muted">· {formatDate(r.review_date)}</span></span>
        <span className="flex items-center gap-1"><span className="tabular font-medium">{r.overall ? `${Number(r.overall).toFixed(1)} / 5` : "—"}</span>
          <Badge variant={r.status === "compartilhada" ? (r.employee_ack_at ? "success" : "info") : "outline"}>{r.status === "rascunho" ? "Rascunho" : r.employee_ack_at ? "Ciência registrada" : "Compartilhada"}</Badge>
          {showName && (can(P, "equipe.avaliacoes", "edit") || r.reviewer_id === s.user.id) && <PeopleFormButton action="review" title="Editar avaliação" fields={fields} row={asRow(r) as unknown as Record<string, unknown> & { id: string }} trigger={<Button size="sm" variant="ghost">Editar</Button>} />}
          {showName && (can(P, "equipe.avaliacoes", "delete") || (r.reviewer_id === s.user.id && r.status === "rascunho")) && <DeleteButton kind="review" id={r.id} what="esta avaliação" />}</span></div>
      <div className="flex flex-wrap gap-x-3 text-[12px] text-muted">{REVIEW_CRITERIA.filter(([k]) => r.scores[k]).map(([k, l]) => <span key={k}>{l}: <b className="text-foreground">{r.scores[k]}</b></span>)}</div>
      {r.strengths && <p><span className="text-muted">Pontos fortes: </span>{r.strengths}</p>}
      {r.improvements && <p><span className="text-muted">Desenvolver: </span>{r.improvements}</p>}
      {r.action_plan && <p><span className="text-muted">Plano de ação: </span>{r.action_plan}</p>}
      {r.employee_comment && <p className="text-[12px]"><span className="text-muted">Comentário do colaborador: </span>{r.employee_comment}</p>}
      {!showName && r.status === "compartilhada" && !r.employee_ack_at && <AckReview id={r.id} />}
    </li>);
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Card><CardHeader><CardTitle>Minhas avaliações</CardTitle></CardHeader>
        <CardContent className="pt-0">{mine.length === 0 ? <p className="text-[13px] text-muted">Nenhuma avaliação compartilhada com você.</p> : <ul className="divide-y divide-border">{mine.map((r) => <Review key={r.id} r={r} showName={false} />)}</ul>}</CardContent></Card>
      {(can(P, "equipe.avaliacoes") || others.length > 0) && <Card><CardHeader><CardTitle>Avaliações da equipe</CardTitle>
        {can(P, "equipe.avaliacoes", "create") && <PeopleFormButton action="review" title="Nova avaliação" fields={fields} defaults={{ review_date: todayISO() }} trigger={<Button size="sm">Nova avaliação</Button>} />}</CardHeader>
        <CardContent className="pt-0">{others.length === 0 ? <p className="text-[13px] text-muted">Nenhuma avaliação registrada.</p> : <ul className="divide-y divide-border">{others.map((r) => <Review key={r.id} r={r} showName />)}</ul>}
          <p className="mt-2 text-[11px] text-muted">Notas de 1 a 5 por critério; a média é calculada no banco. O colaborador vê a avaliação só depois de compartilhada e pode registrar ciência e comentário.</p></CardContent></Card>}
    </div>
  );
}
