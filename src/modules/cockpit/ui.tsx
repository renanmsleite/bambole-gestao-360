"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { setTaskStatus } from "@/modules/agenda/actions";
import { refreshKommo } from "./actions";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

const minutesSince = (iso: string) => Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));

/** Atualiza o Kommo sozinho quando os dados têm mais de 5 minutos, e oferece o botão "Atualizar". */
export function KommoRefresh({ lastSync, connected }: { lastSync: string | null; connected: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const run = React.useCallback(async (force: boolean) => {
    setBusy(true);
    const r = await refreshKommo(force);
    setBusy(false);
    if (!r.ok) { if (force) toast.error(r.error); return; }
    if (r.data?.synced) router.refresh();
  }, [router]);
  React.useEffect(() => {
    if (!connected || (lastSync && minutesSince(lastSync) <= 5)) return;
    const t = setTimeout(() => void run(false), 0);
    return () => clearTimeout(t);
  }, [connected, lastSync, run]);
  if (!connected) return null;
  const mins = lastSync ? minutesSince(lastSync) : null;
  return (
    <div className="flex items-center gap-2 text-[12px] text-muted">
      <span>{busy ? "Atualizando o Kommo…" : mins === null ? "Kommo ainda não sincronizado" : mins < 1 ? "Kommo atualizado agora" : `Kommo atualizado há ${mins} min`}</span>
      <Button variant="ghost" size="sm" onClick={() => run(true)} disabled={busy} aria-label="Atualizar dados do Kommo"><RefreshCw className={cn(busy && "animate-spin")} />Atualizar</Button>
    </div>
  );
}

type Task = { id: string; title: string; due_date: string | null; due_time: string | null; priority: string };
const PRIORITY_DOT: Record<string, string> = { urgente: "bg-danger", alta: "bg-warning", media: "bg-border-strong", baixa: "bg-border" };

export function TaskChecklist({ tasks, today, limit = 8 }: { tasks: Task[]; today: string; limit?: number }) {
  const router = useRouter();
  const [done, setDone] = React.useState<Set<string>>(new Set());
  const visible = tasks.filter((t) => !done.has(t.id)).slice(0, limit);
  if (!visible.length) return <p className="py-3 text-[13px] text-muted">Nenhuma tarefa para hoje. 🎉</p>;
  return (
    <ul className="divide-y divide-border">
      {visible.map((t) => {
        const late = t.due_date && t.due_date < today;
        return (
          <li key={t.id} className="flex items-center gap-3 py-2">
            <button aria-label={`Concluir ${t.title}`}
              onClick={async () => { setDone((d) => new Set(d).add(t.id)); const r = await setTaskStatus(t.id, "concluida");
                if (r.ok) { toast.success("Tarefa concluída."); router.refresh(); } else { toast.error(r.error); setDone((d) => { const n = new Set(d); n.delete(t.id); return n; }); } }}
              className="flex size-5 shrink-0 items-center justify-center rounded-full border border-border-strong text-transparent hover:border-success hover:text-success">
              <Check className="size-3" />
            </button>
            <span className={cn("size-1.5 shrink-0 rounded-full", PRIORITY_DOT[t.priority] ?? "bg-border")} title={`Prioridade ${t.priority}`} />
            <p className="min-w-0 flex-1 truncate text-sm">{t.title}</p>
            <span className={cn("shrink-0 text-[12px]", late ? "text-danger" : "text-subtle")}>
              {t.due_date ? (late ? `Atrasada · ${formatDate(t.due_date)}` : t.due_time ? t.due_time.slice(0, 5) : "Hoje") : "Sem prazo"}
            </span>
          </li>
        );
      })}
      {tasks.length - done.size > limit && <li className="pt-2 text-[12px]"><Link href="/agenda/minhas-tarefas" className="text-muted hover:text-foreground">Ver todas as {tasks.length - done.size} tarefas →</Link></li>}
    </ul>
  );
}
