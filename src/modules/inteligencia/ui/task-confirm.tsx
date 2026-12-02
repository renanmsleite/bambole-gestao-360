"use client";
import * as React from "react";
import { ListPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { listAssignees } from "@/modules/inteligencia/actions";
import { IaFormBody, type IaField } from "@/modules/inteligencia/ui/form";

const AREAS: [string, string][] = [["diretoria", "Diretoria"], ["financeiro", "Financeiro"], ["comercial", "Comercial"], ["compras", "Compras"], ["estoque", "Estoque"],
  ["marketing", "Marketing"], ["crm", "CRM"], ["ecommerce", "E-commerce"], ["equipe", "Equipe"], ["administrativo", "Administrativo"], ["geral", "Geral"]];
const plusDays = (n: number | null | undefined) => { if (n === null || n === undefined) return ""; const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }); };

/** Converte uma recomendação em tarefa só depois que a pessoa revisa os campos e confirma. */
export function TaskConfirm({ title, description, priority, days, area, alertId, councilId, label = "Criar tarefa", size = "sm" }: {
  title: string; description?: string; priority?: string; days?: number | null; area?: string | null; alertId?: string; councilId?: string; label?: string; size?: "sm" | "default";
}) {
  const [open, setOpen] = React.useState(false);
  const [people, setPeople] = React.useState<[string, string][] | null>(null);
  React.useEffect(() => { if (open && !people) void listAssignees().then(setPeople).catch(() => setPeople([])); }, [open, people]);
  const dep = area ? AREAS.find(([k, l]) => k === area.toLowerCase() || l.toLowerCase() === area.toLowerCase())?.[0] ?? "" : "";
  const fields: IaField[] = [
    { name: "title", label: "Tarefa", span: 2 }, { name: "description", label: "Descrição", type: "textarea", rows: 3 },
    { name: "priority", label: "Prioridade", type: "select", options: [["baixa", "Baixa"], ["media", "Média"], ["alta", "Alta"], ["urgente", "Urgente"]] },
    { name: "due_date", label: "Prazo", type: "date" },
    { name: "assigned_to", label: "Responsável", type: "select", options: people ?? [], allowEmpty: true },
    { name: "department", label: "Área", type: "select", options: AREAS, allowEmpty: true },
    { name: "alert_id", label: "", type: "hidden" }, { name: "council_id", label: "", type: "hidden" },
    { name: "confirmed", label: "Confirmo a criação desta tarefa na Agenda", type: "checkbox" },
  ];
  return (<>
    <Button size={size} variant="outline" onClick={() => setOpen(true)}><ListPlus className="size-4" /> {label}</Button>
    <Dialog open={open} onOpenChange={setOpen}>{open && <DialogContent title="Criar tarefa a partir da recomendação" description="Revise antes de confirmar. Nada é criado sem a sua confirmação.">
      {people === null ? <p className="py-6 text-center text-[13px] text-muted">Carregando a equipe…</p> :
        <IaFormBody action="task" fields={fields} columns={2} submitLabel="Criar tarefa" onDone={() => setOpen(false)}
          defaults={{ title: title.slice(0, 200), description: description ?? "", priority: ["baixa", "media", "alta", "urgente"].includes(priority ?? "") ? priority : "media",
            due_date: plusDays(days), department: dep, alert_id: alertId ?? "", council_id: councilId ?? "", confirmed: false }} />}
    </DialogContent>}</Dialog>
  </>);
}
