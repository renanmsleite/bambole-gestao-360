"use client";
import * as React from "react";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MkFormDialog, type FieldDef } from "./mk-form";
import { DeleteButton } from "./status-actions";

export const planFields: FieldDef[] = [
  { name: "title", label: "Título", span: 2, placeholder: "Plano de dezembro / 1º trimestre 2027" },
  { name: "period_type", label: "Período", type: "select", options: [["mes", "Mensal"], ["trimestre", "Trimestral"], ["ano", "Anual"]] },
  { name: "period_start", label: "Início (o sistema alinha ao 1º dia do período)", type: "date" },
  { name: "budget", label: "Orçamento de marketing (R$)", type: "money" }, { name: "revenue_goal", label: "Meta de faturamento do período (R$)", type: "money", hint: "Deixe em branco para usar as metas do Comercial." },
  { name: "status", label: "Situação", type: "select", options: [["rascunho", "Rascunho"], ["aprovado", "Aprovado"], ["em_execucao", "Em execução"], ["concluido", "Concluído"]] },
  { name: "objectives", label: "Objetivos", type: "textarea", rows: 3, placeholder: "Ex.: bater R$ 120 mil em dezembro; crescer o Grupo VIP para 800 membros; girar estoque de inverno." },
  { name: "strategy", label: "Estratégia", type: "textarea", rows: 5, placeholder: "Campanhas, canais, cadência e verba por frente." },
  { name: "notes", label: "Observações", type: "textarea", rows: 2 },
];

export function PlanButtons({ plan, canEdit, canCreate }: { plan?: Record<string, unknown> & { id: string }; canEdit: boolean; canCreate: boolean }) {
  const [open, setOpen] = React.useState(false);
  return (
    <div className="flex items-center gap-1">
      {plan ? canEdit && <Button size="sm" variant="outline" onClick={() => setOpen(true)}><Pencil />Editar plano</Button> : canCreate && <Button size="sm" onClick={() => setOpen(true)}><Plus />Novo planejamento</Button>}
      {plan && canEdit && <DeleteButton entity="marketing_plans" id={plan.id} label="planejamento" />}
      <MkFormDialog entity="marketing_plans" title={plan ? "Editar planejamento" : "Novo planejamento"} fields={planFields} row={plan ?? null} defaults={{ period_type: "mes" }} open={open} onOpenChange={setOpen} />
    </div>
  );
}
