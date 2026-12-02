"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/ui/confirm";
import { Field, NativeSelect, Textarea } from "@/components/ui/input";
import type { ActionResult } from "@/lib/actions";
import { COUNCIL_PROBLEMS, PROBLEM_BY_KEY } from "@/lib/intelligence/problems";
import { KNOWLEDGE_LABEL, SPECIALISTS, type SpecialistId } from "@/lib/intelligence/specialists";
import * as A from "@/modules/inteligencia/actions";
import { IaFormButton, IaFormBody, type IaField } from "@/modules/inteligencia/ui/form";

function useRun() {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const run = async <T,>(p: () => Promise<ActionResult<T>>) => {
    setBusy(true); const r = await p(); setBusy(false);
    if (r.ok) { if (r.message) toast.success(r.message); router.refresh(); } else toast.error(r.error);
    return r;
  };
  return { run, busy };
}
const trash = <Button size="sm" variant="ghost" aria-label="Excluir"><Trash2 className="size-4" /></Button>;

export function DeleteConversation({ id }: { id: string }) {
  const { run } = useRun(); const router = useRouter();
  return <ConfirmAction danger title="Excluir esta conversa?" description="As mensagens são apagadas para sempre." confirmLabel="Excluir" trigger={trash}
    onConfirm={async () => { const r = await run(() => A.deleteConversation(id)); if (r.ok) router.push("/inteligencia"); }} />;
}
export function DeleteCouncil({ id, redirect }: { id: string; redirect?: boolean }) {
  const { run } = useRun(); const router = useRouter();
  return <ConfirmAction danger title="Excluir esta análise do conselho?" description="As tarefas já criadas continuam na Agenda." confirmLabel="Excluir" trigger={trash}
    onConfirm={async () => { const r = await run(() => A.deleteCouncil(id)); if (r.ok && redirect) router.push("/inteligencia/conselho"); }} />;
}
export function DeleteReport({ id }: { id: string }) {
  const { run } = useRun(); const router = useRouter();
  return <ConfirmAction danger title="Excluir este relatório?" description="Ele pode ser gerado de novo depois, com os dados do momento." confirmLabel="Excluir" trigger={trash}
    onConfirm={async () => { const r = await run(() => A.deleteReport(id)); if (r.ok) router.push("/inteligencia/relatorios"); }} />;
}

export function AlertActions({ id, status }: { id: string; status: string }) {
  const { run, busy } = useRun();
  if (status !== "aberto") return <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run(() => A.setAlertStatus(id, "aberto"))}>Reabrir</Button>;
  return (<>
    <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run(() => A.setAlertStatus(id, "resolvido"))}>Resolvido</Button>
    <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run(() => A.setAlertStatus(id, "ignorado"))}>Ignorar</Button>
  </>);
}
export function RefreshAlerts() {
  const { run, busy } = useRun();
  return <Button size="sm" variant="outline" loading={busy} onClick={() => void run(() => A.refreshAlerts())}><RefreshCw className="size-4" /> Verificar agora</Button>;
}
export function GenerateReport({ kind }: { kind: "diario" | "semanal" }) {
  const { run, busy } = useRun(); const router = useRouter();
  return <Button size="sm" variant={kind === "diario" ? "default" : "outline"} loading={busy}
    onClick={async () => { const r = await run(() => A.generateReportNow(kind)); if (r.ok && r.data?.id) router.push(`/inteligencia/relatorios/${r.data.id}`); }}>
    Gerar {kind === "diario" ? "relatório diário" : "relatório semanal"} agora</Button>;
}

/** Pedido ao conselho: problema, contexto e especialistas convocados. */
export function CouncilForm() {
  const router = useRouter();
  const [key, setKey] = React.useState(COUNCIL_PROBLEMS[0]!.key);
  const [details, setDetails] = React.useState("");
  const [chosen, setChosen] = React.useState<SpecialistId[]>(COUNCIL_PROBLEMS[0]!.specialists);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const pick = (k: string) => { setKey(k); setChosen(PROBLEM_BY_KEY[k]!.specialists); };
  const toggle = (id: SpecialistId) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : c.length >= 6 ? c : [...c, id]));
  async function submit() {
    setBusy(true); setError(null);
    try {
      const res = await fetch("/api/ia/council", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ problem_key: key, details, specialists: chosen }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Não foi possível consultar o conselho.");
      router.push(`/inteligencia/conselho/${json.id}`);
    } catch (e) { setError((e as Error).message); setBusy(false); }
  }
  return (
    <div className="grid gap-3">
      <Field label="Problema" htmlFor="cp"><NativeSelect id="cp" value={key} onChange={(e) => pick(e.target.value)}>{COUNCIL_PROBLEMS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}</NativeSelect></Field>
      <p className="-mt-2 text-[12px] text-muted">{PROBLEM_BY_KEY[key]!.description}</p>
      <Field label={key === "personalizado" ? "Descreva o problema" : "Contexto adicional (opcional)"} htmlFor="cd">
        <Textarea id="cd" rows={3} maxLength={3000} value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Ex.: queremos abrir no domingo; a fornecedora X pediu antecipação…" /></Field>
      <div><p className="mb-1 text-[13px] font-medium">Especialistas convocados <span className="font-normal text-muted">(2 a 6)</span></p>
        <div className="flex flex-wrap gap-1.5">{SPECIALISTS.map((s) => { const on = chosen.includes(s.id); return (
          <button key={s.id} type="button" onClick={() => toggle(s.id)} aria-pressed={on} title={s.summary}
            className={`rounded-full border px-2.5 py-1 text-[12px] ${on ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-surface-2"}`}>{s.name}</button>); })}</div></div>
      {error && <p role="alert" className="rounded-md border border-danger/30 bg-danger/8 px-3 py-2 text-[13px] text-danger">{error}</p>}
      <div className="flex items-center gap-3"><Button loading={busy} disabled={chosen.length < 2} onClick={() => void submit()}>Pedir análise do conselho</Button>
        {busy && <span className="text-[12px] text-muted">Os especialistas estão analisando os dados (pode levar até 1 minuto)…</span>}</div>
    </div>
  );
}

const KNOWLEDGE_FIELDS: IaField[] = [
  { name: "category", label: "Categoria", type: "select", options: Object.entries(KNOWLEDGE_LABEL) }, { name: "title", label: "Título" },
  { name: "content", label: "Conteúdo", type: "textarea", rows: 6 }, { name: "tags", label: "Etiquetas", placeholder: "verão, vip" },
  { name: "source", label: "Origem", placeholder: "Reunião de sócios 10/11, manual da marca…" }, { name: "valid_until", label: "Válido até", type: "date" },
  { name: "status", label: "Situação", type: "select", options: [["ativo", "Ativo (a IA usa)"], ["desatualizado", "Desatualizado (a IA ignora)"]] },
  { name: "restricted", label: "Restrito (só quem tem Memória empresarial vê e a IA só usa para essas pessoas)", type: "checkbox" },
];
export function KnowledgeForm({ row, category }: { row?: Record<string, unknown>; category?: string }) {
  return <IaFormButton action="knowledge" title={row ? "Editar memória" : "Novo registro na memória"} fields={KNOWLEDGE_FIELDS} columns={2}
    row={row ? { ...row, tags: ((row.tags as string[]) ?? []).join(", ") } as never : undefined} defaults={{ category: category ?? "historia", status: "ativo" }}
    trigger={row ? <Button size="sm" variant="ghost" aria-label="Editar"><Pencil className="size-4" /></Button> : <Button size="sm"><Plus className="size-4" /> Novo registro</Button>} />;
}
export function DeleteKnowledge({ id }: { id: string }) {
  const { run } = useRun();
  return <ConfirmAction danger title="Excluir este registro da memória?" description="Se for só uma informação antiga, prefira marcar como desatualizada para manter o histórico." confirmLabel="Excluir"
    trigger={trash} onConfirm={async () => { await run(() => A.deleteKnowledge(id)); }} />;
}

const WEEKDAYS: [string, string][] = [["1", "Segunda"], ["2", "Terça"], ["3", "Quarta"], ["4", "Quinta"], ["5", "Sexta"], ["6", "Sábado"], ["0", "Domingo"]];
export function SettingsForm({ row, people }: { row: Record<string, unknown>; people: [string, string][] }) {
  const fields: IaField[] = [
    { name: "enabled", label: "Inteligência ativa (consultas à IA)", type: "checkbox" },
    { name: "model", label: "Modelo (vazio = padrão do servidor)", placeholder: "claude-sonnet-5-5" },
    { name: "monthly_budget_usd", label: "Orçamento mensal (US$)", type: "number" }, { name: "user_daily_limit", label: "Consultas por pessoa por dia", type: "number" },
    { name: "price_input_mtok", label: "Preço de entrada (US$ por milhão de tokens)", type: "number" }, { name: "price_output_mtok", label: "Preço de saída (US$ por milhão de tokens)", type: "number" },
    { name: "daily_report", label: "Gerar relatório diário automaticamente (07h)", type: "checkbox" }, { name: "weekly_report", label: "Gerar relatório semanal automaticamente", type: "checkbox" },
    { name: "weekly_weekday", label: "Dia do relatório semanal", type: "select", options: WEEKDAYS }, { name: "report_ai_analysis", label: "Incluir análise da IA nos relatórios", type: "checkbox" },
    { name: "report_recipients", label: "Avisar quando o relatório ficar pronto", type: "multi", options: people, hint: "Vazio = proprietários. Só recebe quem tem acesso aos relatórios." },
    { name: "alerts_enabled", label: "Alertas proativos ativos", type: "checkbox" }, { name: "min_cash", label: "Caixa mínimo (R$)", type: "number" },
    { name: "revenue_drop_pct", label: "Queda de faturamento que gera alerta (%)", type: "number" }, { name: "min_margin_pct", label: "Margem bruta mínima (%)", type: "number" },
    { name: "inactive_days", label: "Cliente inativo após (dias)", type: "number" }, { name: "campaign_days", label: "Avisar campanhas com antecedência de (dias)", type: "number" },
  ];
  return <IaFormBody action="settings" fields={fields} columns={2} row={{ ...row, weekly_weekday: String(row.weekly_weekday) } as never} submitLabel="Salvar configurações" onDone={() => undefined} />;
}
