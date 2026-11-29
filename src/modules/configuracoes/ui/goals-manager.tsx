"use client";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { SubmitButton, fieldError } from "@/components/ui/form-bits";
import { ConfirmAction } from "@/components/ui/confirm";
import { DataTable } from "@/components/ui/data-table";
import { saveGoal, deleteGoal } from "@/modules/configuracoes/actions";
import { formatBRL, formatMonthLabel, todayISO } from "@/lib/format";
import { ActionForm } from "./action-form";

type Goal = { id: string; month: string; amount: number; notes: string | null; unit: string; unit_id: string | null };

export function GoalsManager({ goals, units, canCreate, canDelete }: { goals: Goal[]; units: { id: string; name: string }[]; canCreate: boolean; canDelete: boolean }) {
  return (
    <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
      {canCreate && (
        <Card className="h-fit">
          <CardHeader><div><CardTitle>Definir meta mensal</CardTitle><CardDescription>Se já existir meta para o mês e escopo, ela é atualizada.</CardDescription></div></CardHeader>
          <CardContent>
            <ActionForm action={saveGoal} className="grid gap-4">
              {(st) => (<>
                <Field label="Mês" htmlFor="month" error={fieldError(st, "month")}><Input id="month" name="month" type="month" defaultValue={todayISO().slice(0, 7)} /></Field>
                {units.length > 1 && (
                  <Field label="Escopo" htmlFor="unit_id">
                    <NativeSelect id="unit_id" name="unit_id" defaultValue=""><option value="">Empresa (todas as unidades)</option>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</NativeSelect>
                  </Field>
                )}
                <Field label="Meta de faturamento (R$)" htmlFor="amount" error={fieldError(st, "amount")} hint="Objetivo estratégico: R$ 100 mil → 200 mil → 300 mil.">
                  <Input id="amount" name="amount" inputMode="decimal" placeholder="100.000,00" />
                </Field>
                <Field label="Observação" htmlFor="notes"><Input id="notes" name="notes" placeholder="Ex.: Black Friday + Natal" /></Field>
                <SubmitButton>Salvar meta</SubmitButton>
              </>)}
            </ActionForm>
          </CardContent>
        </Card>
      )}
      <DataTable rows={goals} rowKey={(r) => r.id} exportName="metas" emptyTitle="Nenhuma meta cadastrada" emptyDescription="Cadastre a meta do mês para a Central calcular ritmo e meta diária."
        columns={[
          { key: "month", header: "Mês", value: (r) => r.month, sortable: true, cell: (r) => <span className="font-medium">{formatMonthLabel(r.month, "long")}</span> },
          { key: "unit", header: "Escopo", value: (r) => r.unit, cell: (r) => r.unit },
          { key: "amount", header: "Meta", value: (r) => r.amount, sortable: true, align: "right", cell: (r) => formatBRL(r.amount) },
          { key: "notes", header: "Observação", value: (r) => r.notes, cell: (r) => <span className="text-muted">{r.notes ?? "—"}</span> },
          { key: "x", header: "", cell: (r) => canDelete && (
            <ConfirmAction danger title="Excluir meta?" description={`A meta de ${formatMonthLabel(r.month, "long")} (${formatBRL(r.amount)}) será excluída. A exclusão fica na auditoria.`}
              confirmLabel="Excluir" onConfirm={async () => { const x = await deleteGoal(r.id); if (x.ok) toast.success(x.message); else toast.error(x.error); }}
              trigger={<Button variant="ghost" size="icon" aria-label="Excluir meta"><Trash2 /></Button>} />) },
        ]} />
    </div>
  );
}
