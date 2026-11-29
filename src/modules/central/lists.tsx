"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/ui/confirm";
import { EmptyState } from "@/components/ui/empty-state";
import { setTaskStatus } from "@/modules/agenda/actions";
import { settleEntry } from "@/modules/financeiro/actions";
import { formatBRL, formatDate } from "@/lib/format";
import type { CommandCenterData } from "@/types/command-center";
import { CalendarCheck, Wallet } from "lucide-react";

const PRIORITY: Record<string, { label: string; variant: "danger" | "warning" | "default" | "outline" }> = {
  urgente: { label: "Urgente", variant: "danger" }, alta: { label: "Alta", variant: "warning" },
  media: { label: "Média", variant: "default" }, baixa: { label: "Baixa", variant: "outline" },
};

export function PriorityTasks({ tasks, today, canEdit, userId }: { tasks: CommandCenterData["tasks"]; today: string; canEdit: boolean; userId: string }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<string | null>(null);
  if (tasks.length === 0) return <EmptyState icon={CalendarCheck} compact title="Nenhuma tarefa em aberto" description="Crie tarefas pelo botão Novo › Tarefa." />;
  return (
    <ul className="divide-y divide-border">
      {tasks.map((t) => {
        const late = t.due_date && t.due_date < today;
        const editable = canEdit || t.assigned_to === userId;
        return (
          <li key={t.id} className="flex items-center gap-3 py-2.5">
            <button disabled={!editable || busy === t.id} aria-label={`Concluir ${t.title}`}
              onClick={async () => { setBusy(t.id); const r = await setTaskStatus(t.id, "concluida"); setBusy(null);
                if (r.ok) { toast.success(r.message); router.refresh(); } else toast.error(r.error); }}
              className="flex size-5 shrink-0 items-center justify-center rounded-full border border-border-strong text-transparent hover:border-success hover:text-success disabled:opacity-40">
              <Check className="size-3" />
            </button>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm">{t.title}</p>
              {t.due_date && <p className={`text-[12px] ${late ? "text-danger" : "text-subtle"}`}>{late ? "Atrasada · " : "Prazo "}{formatDate(t.due_date)}</p>}
            </div>
            <Badge variant={PRIORITY[t.priority]!.variant}>{PRIORITY[t.priority]!.label}</Badge>
          </li>
        );
      })}
    </ul>
  );
}

export function UpcomingEntries({ items, today, canSettle }: { items: NonNullable<CommandCenterData["finance"]>["upcoming"]; today: string; canSettle: boolean }) {
  const router = useRouter();
  if (items.length === 0) return <EmptyState icon={Wallet} compact title="Nada vencendo nos próximos 7 dias" />;
  return (
    <ul className="divide-y divide-border">
      {items.map((e) => {
        const late = e.due_date < today;
        return (
          <li key={e.id} className="flex items-center gap-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm">{e.description}</p>
              <p className={`text-[12px] ${late ? "text-danger" : "text-subtle"}`}>
                {e.kind === "pagar" ? "Pagar" : "Receber"} · {late ? "venceu " : "vence "}{formatDate(e.due_date)}{e.counterparty ? ` · ${e.counterparty}` : ""}
              </p>
            </div>
            <span className={`text-sm font-medium tabular ${e.kind === "pagar" ? "text-foreground" : "text-success"}`}>
              {e.kind === "pagar" ? "−" : "+"}{formatBRL(e.amount)}
            </span>
            {canSettle && (
              <ConfirmAction title="Confirmar baixa" confirmLabel="Dar baixa"
                description={`Marcar "${e.description}" (${formatBRL(e.amount)}) como ${e.kind === "pagar" ? "paga" : "recebida"} hoje? A alteração fica registrada na auditoria.`}
                onConfirm={async () => { const r = await settleEntry(e.id); if (r.ok) { toast.success(r.message); router.refresh(); } else toast.error(r.error); }}
                trigger={<Button variant="outline" size="sm">Baixar</Button>} />
            )}
          </li>
        );
      })}
    </ul>
  );
}
