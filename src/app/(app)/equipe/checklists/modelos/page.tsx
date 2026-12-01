import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { CHECKLIST_CATEGORY, WEEKDAY_SHORT } from "@/lib/people";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { loadPeople } from "@/modules/agenda/queries";
import { PeopleFormButton, type PeopleField } from "@/modules/equipe/ui/form";
import { DeleteButton, SimpleAction, StartChecklist } from "@/modules/equipe/ui/controls";

export const metadata: Metadata = { title: "Modelos de checklist" };
type T = { id: string; name: string; category: string; unit_id: string | null; description: string | null; schedule: string; weekdays: number[]; due_time: string | null; assignee_user_id: string | null; active: boolean;
  checklist_template_items: { text: string; required: boolean; position: number }[] };

export default async function TemplatesPage() {
  const s = await getSession();
  const supabase = await createClient();
  const P = s.permissions;
  const [tpls, people] = await Promise.all([
    supabase.from("checklist_templates").select("id, name, category, unit_id, description, schedule, weekdays, due_time, assignee_user_id, active, checklist_template_items(text, required, position)").eq("org_id", s.org.id).order("category"),
    loadPeople(s.org.id)]);
  const rows = (tpls.data ?? []) as unknown as T[];
  const nameOf = new Map(people.map((p) => [p.id, p.name]));
  const fields: PeopleField[] = [
    { name: "name", label: "Nome" }, { name: "category", label: "Tipo", type: "select", options: Object.entries(CHECKLIST_CATEGORY) },
    { name: "schedule", label: "Quando", type: "select", options: [["agendado", "Agendado (gera sozinho nos dias escolhidos)"], ["sob_demanda", "Sob demanda (alguém inicia)"]] },
    { name: "due_time", label: "Concluir até", type: "time" },
    { name: "weekdays", label: "Dias (agendado)", type: "multi", options: [1, 2, 3, 4, 5, 6, 7].map((d) => [String(d), WEEKDAY_SHORT[d]!]) },
    { name: "assignee_user_id", label: "Responsável padrão", type: "select", allowEmpty: true, options: people.map((p) => [p.id, p.name]), hint: "Vazio: qualquer pessoa da equipe pode executar." },
    { name: "unit_id", label: "Unidade", type: "select", allowEmpty: true, options: s.units.map((u) => [u.id, u.name]) }, { name: "active", label: "Ativo", type: "checkbox" },
    { name: "items", label: "Itens (um por linha; comece com ? para opcional)", type: "textarea", rows: 10 }, { name: "description", label: "Orientações", type: "textarea" },
  ];
  const asRow = (t: T) => ({ ...t, weekdays: t.weekdays.map(String), items: [...t.checklist_template_items].sort((a, b) => a.position - b.position).map((i) => (i.required ? i.text : `? ${i.text}`)).join("\n") });
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><Link href="/equipe/checklists" className="text-[12px] text-muted hover:underline">← Checklists</Link>
        {can(P, "equipe.gestao", "create") && <div className="flex gap-2"><SimpleAction action="suggestedChecklists" label="Criar os 8 modelos sugeridos" />
          <PeopleFormButton action="checklistTemplate" title="Novo modelo" fields={fields} defaults={{ schedule: "agendado", weekdays: ["1", "2", "3", "4", "5", "6"], category: "abertura", active: true }} trigger={<Button size="sm">Novo modelo</Button>} /></div>}</div>
      {rows.length === 0 ? <EmptyState title="Nenhum modelo" description="Crie os modelos sugeridos (abertura, fechamento, araras, limpeza, reposição, conferência de caixa, recebimento e atendimento digital) e ajuste à rotina da loja." />
        : <div className="grid gap-3 md:grid-cols-2">{rows.map((t) => (
          <Card key={t.id} className={t.active ? undefined : "opacity-60"}><CardHeader><CardTitle>{t.name}</CardTitle>
            <div className="flex items-center gap-1">{!t.active && <Badge variant="outline">inativo</Badge>}
              {t.active && <StartChecklist templateId={t.id} people={people} label="Iniciar" />}
              {can(P, "equipe.gestao", "edit") && <PeopleFormButton action="checklistTemplate" title="Editar modelo" fields={fields} row={asRow(t) as unknown as Record<string, unknown> & { id: string }} trigger={<Button size="sm" variant="ghost">Editar</Button>} />}
              {can(P, "equipe.gestao", "delete") && <DeleteButton kind="checklistTemplate" id={t.id} what="este modelo" />}</div></CardHeader>
            <CardContent className="pt-2 text-[13px]">
              <p className="text-[12px] text-muted">{CHECKLIST_CATEGORY[t.category]} · {t.schedule === "agendado" ? t.weekdays.map((d) => WEEKDAY_SHORT[d]).join(", ") : "sob demanda"}{t.due_time ? ` · até ${t.due_time.slice(0, 5)}` : ""} · {t.assignee_user_id ? nameOf.get(t.assignee_user_id) : "qualquer pessoa"}</p>
              <ul className="mt-1 list-disc pl-5">{[...t.checklist_template_items].sort((a, b) => a.position - b.position).map((i, k) => <li key={k} className={i.required ? "" : "text-muted"}>{i.text}{!i.required && " (opcional)"}</li>)}</ul>
            </CardContent></Card>))}</div>}
    </div>
  );
}
