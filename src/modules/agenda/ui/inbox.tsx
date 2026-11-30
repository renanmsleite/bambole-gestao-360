"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Sparkles, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { formatDateTime } from "@/lib/format";
import { DEPARTMENTS, PRIORITIES } from "@/lib/productivity";
import { convertInbox, discardInbox } from "@/modules/agenda/actions";

type Sug = { tipo: string; titulo: string; departamento: string | null; prioridade: string; prazo: string | null; responsavel_id?: string | null; projeto_id?: string | null; motivo?: string; origem?: string };
type Item = { id: string; text: string; created_at: string; ai_suggestion: Sug | null };

export function InboxList({ items, people, projects, aiEnabled }: { items: Item[]; people: { id: string; name: string }[]; projects: { id: string; name: string }[]; aiEnabled: boolean }) {
  if (!items.length) return <p className="py-8 text-center text-[13px] text-muted">Caixa de entrada vazia. Use “Capturar” no topo para registrar ideias, tarefas, lembretes e solicitações sem interromper o que está fazendo.</p>;
  return <ul className="grid gap-3">{items.map((i) => <InboxRow key={i.id} item={i} people={people} projects={projects} aiEnabled={aiEnabled} />)}</ul>;
}

function InboxRow({ item, people, projects, aiEnabled }: { item: Item; people: { id: string; name: string }[]; projects: { id: string; name: string }[]; aiEnabled: boolean }) {
  const router = useRouter();
  const [sug, setSug] = React.useState<Sug | null>(item.ai_suggestion);
  const [busy, setBusy] = React.useState(false);
  const suggest = async () => {
    setBusy(true); const r = await fetch("/api/agenda/classify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: item.id, text: item.text }) });
    const j = await r.json().catch(() => ({})); setBusy(false); if (r.ok) setSug(j.sugestao); else toast.error(j.error ?? "Falha ao sugerir.");
  };
  return (
    <li className="rounded-lg border border-border bg-surface p-3">
      <div className="flex flex-wrap items-start justify-between gap-2"><p className="whitespace-pre-wrap text-[14px]">{item.text}</p><span className="text-[11px] text-muted">{formatDateTime(item.created_at)}</span></div>
      {!sug ? <div className="mt-2 flex gap-2"><Button size="sm" variant="outline" loading={busy} onClick={suggest}><Sparkles />{aiEnabled ? "Sugerir classificação (IA)" : "Sugerir classificação"}</Button>
        <Button size="sm" variant="ghost" onClick={() => setSug({ tipo: "tarefa", titulo: item.text.slice(0, 200), departamento: null, prioridade: "media", prazo: null })}>Classificar manualmente</Button>
        <Button size="sm" variant="ghost" onClick={async () => { await discardInbox(item.id); router.refresh(); }}><X />Descartar</Button></div> : (
        <form key={JSON.stringify(sug)} className="mt-3 grid gap-2 rounded-md bg-surface-2 p-3" onSubmit={async (e) => {
          e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
          setBusy(true); const r = await convertInbox(item.id, f); setBusy(false); if (r.ok) { toast.success(r.message); router.refresh(); } else toast.error(r.error);
        }}>
          {sug.motivo && <p className="text-[12px] text-muted">{sug.origem === "ia" ? "Sugestão da IA" : "Sugestão automática"}: {sug.motivo}. Revise e confirme — nada é criado sem você.</p>}
          <div className="grid gap-2 sm:grid-cols-4">
            <Field label="Tipo" htmlFor={`k-${item.id}`}><NativeSelect id={`k-${item.id}`} name="kind" defaultValue={sug.tipo}><option value="tarefa">Tarefa</option><option value="lembrete">Lembrete</option><option value="evento">Compromisso</option><option value="anotacao">Ideia / anotação</option></NativeSelect></Field>
            <Field label="Título" htmlFor={`t-${item.id}`} className="sm:col-span-3"><Input id={`t-${item.id}`} name="title" defaultValue={sug.titulo} /></Field>
            <Field label="Departamento" htmlFor={`d-${item.id}`}><NativeSelect id={`d-${item.id}`} name="department" defaultValue={sug.departamento ?? ""}><option value="">—</option>{DEPARTMENTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect></Field>
            <Field label="Prioridade" htmlFor={`p-${item.id}`}><NativeSelect id={`p-${item.id}`} name="priority" defaultValue={sug.prioridade}>{PRIORITIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect></Field>
            <Field label="Responsável" htmlFor={`a-${item.id}`}><NativeSelect id={`a-${item.id}`} name="assigned_to" defaultValue={sug.responsavel_id ?? ""}><option value="">—</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</NativeSelect></Field>
            <Field label="Prazo / data" htmlFor={`z-${item.id}`}><Input id={`z-${item.id}`} name="due_date" type="date" defaultValue={sug.prazo ?? ""} /></Field>
            <Field label="Hora (lembrete/compromisso)" htmlFor={`h-${item.id}`}><Input id={`h-${item.id}`} name="time" type="time" /></Field>
            <Field label="Projeto" htmlFor={`j-${item.id}`} className="sm:col-span-2"><NativeSelect id={`j-${item.id}`} name="project_id" defaultValue={sug.projeto_id ?? ""}><option value="">—</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</NativeSelect></Field>
          </div>
          <div className="flex justify-end gap-2"><Button type="button" size="sm" variant="ghost" onClick={async () => { await discardInbox(item.id); router.refresh(); }}><X />Descartar</Button>
            <Button type="submit" size="sm" loading={busy}><Check />Confirmar</Button></div>
        </form>)}
    </li>
  );
}
