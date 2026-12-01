"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/ui/confirm";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import type { ActionResult } from "@/lib/actions";
import { formatBRL, formatBRLCompact } from "@/lib/format";
import { SCENARIO_LABEL, SCENARIOS, SIMULATORS, simulate, type Scenario, type ScenarioInputs, type SimKind } from "@/lib/partners/simulators";
import * as A from "@/modules/socios/actions";
import { fieldsFor, FORM_TITLE, type Opts } from "@/modules/socios/fields";
import { PFormBody, PFormButton, type PAction } from "@/modules/socios/ui/form";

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

/** Formulário do módulo: campos montados no cliente a partir do tipo. */
export function SocForm({ kind, row, defaults, opts, label, edit, targetId, size = "sm", variant = "outline" }: {
  kind: PAction; row?: Record<string, unknown> | null; defaults?: Record<string, unknown>; opts?: Opts; label?: string; edit?: boolean; targetId?: string;
  size?: "sm" | "default"; variant?: "outline" | "default" | "ghost";
}) {
  const fields = fieldsFor(kind, opts);
  const trigger = edit
    ? <Button size="sm" variant="ghost" aria-label="Editar"><Pencil className="size-4" /></Button>
    : <Button size={size} variant={variant}>{label ?? <><Plus className="size-4" /> {FORM_TITLE[kind]}</>}</Button>;
  return <PFormButton action={kind} title={FORM_TITLE[kind] ?? "Editar"} fields={fields} row={row as never} defaults={defaults} trigger={trigger} targetId={targetId}
    columns={fields.length > 4 ? 2 : 1} />;
}

const DELETE = { partner: A.deletePartner, movement: A.deleteMovement, asset: A.deleteAsset, objective: A.deleteObjective, goal: A.deleteGoal, kpi: A.deleteKpi,
  plan: A.deleteActionPlan, swot: A.deleteSwot, project: A.deleteProject, stage: A.deleteStage, decision: A.deleteDecision, simulation: A.deleteSimulation } as const;
export function DeleteButton({ kind, id, what, redirectTo }: { kind: keyof typeof DELETE; id: string; what: string; redirectTo?: string }) {
  const { run } = useRun();
  const router = useRouter();
  return <ConfirmAction danger title={`Excluir ${what}?`} description="Esta ação não pode ser desfeita." confirmLabel="Excluir"
    trigger={<Button size="sm" variant="ghost" aria-label="Excluir"><Trash2 className="size-4" /></Button>}
    onConfirm={async () => { const r = await run(() => DELETE[kind](id)); if (r.ok && redirectTo) router.push(redirectTo); }} />;
}

export function AccessButton({ userId, mode, name }: { userId: string; mode: "autorizar" | "revogar"; name: string }) {
  const { run } = useRun();
  return mode === "autorizar"
    ? <ConfirmAction title={`Autorizar ${name}?`} description="Esta pessoa passa a ver todas as informações estratégicas, patrimoniais e financeiras do Espaço dos Sócios." confirmLabel="Autorizar"
        trigger={<Button size="sm">Autorizar</Button>} onConfirm={async () => { await run(() => A.authorizePartner(userId)); }} />
    : <ConfirmAction danger title={`Revogar o acesso de ${name}?`} description="A pessoa deixa de ver o Espaço dos Sócios imediatamente. Pode ser autorizada de novo depois." confirmLabel="Revogar"
        trigger={<Button size="sm" variant="outline">Revogar</Button>} onConfirm={async () => { await run(() => A.revokePartner(userId)); }} />;
}

export function NewSimulation() {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const fields = [
    { name: "kind", label: "Simulador", type: "select" as const, options: Object.entries(SIMULATORS).map(([k, v]) => [k, v.label] as [string, string]) },
    { name: "title", label: "Nome", placeholder: "Ex.: Segunda loja no centro" }, { name: "notes", label: "Observações", type: "textarea" as const, rows: 2 },
  ];
  return (<>
    <Button size="sm" onClick={() => setOpen(true)}><Plus className="size-4" /> Nova simulação</Button>
    <Dialog open={open} onOpenChange={setOpen}>{open && <DialogContent title="Nova simulação" description="Começa com premissas de exemplo, que você ajusta para cada cenário.">
      <PFormBody action="simulation" fields={fields} columns={1} submitLabel="Criar" onDone={(id) => { setOpen(false); if (id) router.push(`/socios/expansao/${id}`); }} />
    </DialogContent>}</Dialog>
  </>);
}

const COLORS: Record<Scenario, string> = { pessimista: "var(--chart-1)", base: "var(--chart-2)", otimista: "var(--chart-3)" };
const fmtPct = (n: number | null | undefined) => (n === null || n === undefined ? "—" : `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
const toInput = (v: number, type: string) => (type === "int" ? String(v) : v.toLocaleString("pt-BR", { maximumFractionDigits: 2, useGrouping: false }));
const parse = (s: string) => { const t = s.trim(); const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t); return Number.isFinite(n) && n >= 0 ? n : null; };

/** Editor de premissas por cenário com resultado recalculado na hora. */
export function SimulatorEditor({ id, kind, title, initial }: { id: string; kind: SimKind; title: string; initial: ScenarioInputs }) {
  const sim = SIMULATORS[kind];
  const [inputs, setInputs] = React.useState<ScenarioInputs>(initial);
  const [text, setText] = React.useState<Record<string, string>>(() => Object.fromEntries(SCENARIOS.flatMap((s) => sim.fields.map((f) => [`${s}.${f.key}`, toInput(initial[s][f.key] ?? 0, f.type)]))));
  const [name, setName] = React.useState(title);
  const [dirty, setDirty] = React.useState(false);
  const { run, busy } = useRun();
  const res = React.useMemo(() => simulate(kind, inputs), [kind, inputs]);
  const set = (s: Scenario, key: string, v: string) => {
    setText((t) => ({ ...t, [`${s}.${key}`]: v })); setDirty(true);
    const n = parse(v); if (n !== null) setInputs((x) => ({ ...x, [s]: { ...x[s], [key]: n } }));
  };
  const copyBase = () => {
    const next = { pessimista: { ...inputs.base }, base: { ...inputs.base }, otimista: { ...inputs.base } };
    setInputs(next); setDirty(true);
    setText(Object.fromEntries(SCENARIOS.flatMap((s) => sim.fields.map((f) => [`${s}.${f.key}`, toInput(next[s][f.key] ?? 0, f.type)]))));
  };
  const horizon = Math.max(...SCENARIOS.map((s) => res[s].acumulado.length));
  const chart = Array.from({ length: horizon }, (_, m) => ({ m, ...Object.fromEntries(SCENARIOS.map((s) => [s, res[s].acumulado[m] ?? null])) }));
  const fin = kind === "financiamento";
  const rows: [string, (s: Scenario) => React.ReactNode][] = fin ? [
    ["Parcela", (s) => formatBRL(res[s].parcela)], ["Comprometimento da geração de caixa", (s) => fmtPct(res[s].comprometimento_pct)],
    ["Cabe no limite?", (s) => (res[s].cabe ? "Sim" : "Não")], ["Valor máximo financiável no limite", (s) => formatBRL(res[s].valor_maximo_financiavel ?? 0)],
    ["Juros totais", (s) => formatBRL(res[s].juros_totais ?? 0)], ["Saldo acumulado no fim do horizonte", (s) => formatBRL(res[s].acumulado.at(-1) ?? 0)],
  ] : [
    ["Investimento total", (s) => formatBRL(res[s].investimento)], ["Parte financiada / parcela", (s) => (res[s].financiado ? `${formatBRL(res[s].financiado)} / ${formatBRL(res[s].parcela)}` : "—")],
    ["Receita mensal incremental (madura)", (s) => formatBRL(res[s].receita_mensal_madura)], ["Resultado mensal (maduro)", (s) => formatBRL(res[s].resultado_mensal_maduro)],
    ["Ponto de equilíbrio (receita/mês)", (s) => (res[s].ponto_equilibrio === null ? "—" : formatBRL(res[s].ponto_equilibrio))],
    ["Payback", (s) => (res[s].payback === null ? "Não se paga no horizonte" : `${res[s].payback} ${res[s].payback === 1 ? "mês" : "meses"}`)],
    ["Maior necessidade de caixa", (s) => formatBRL(res[s].necessidade_caixa)], ["Retorno no horizonte (ROI)", (s) => fmtPct(res[s].roi)],
    ["Saldo acumulado no fim do horizonte", (s) => formatBRL(res[s].acumulado.at(-1) ?? 0)],
  ];
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Nome da simulação" htmlFor="sim-name" className="min-w-64 flex-1"><Input id="sim-name" value={name} onChange={(e) => { setName(e.target.value); setDirty(true); }} /></Field>
        <Button variant="outline" size="sm" onClick={copyBase}>Copiar base para os três cenários</Button>
        <Button size="sm" loading={busy} disabled={!dirty} onClick={async () => { const r = await run(() => A.saveSimulationInputs(id, kind, inputs, name)); if (r.ok) setDirty(false); }}>Salvar premissas</Button>
      </div>
      <p className="text-[13px] text-muted">{sim.description} Os números abaixo são estimativas a partir das premissas digitadas, não uma previsão.</p>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-[13px]">
          <thead><tr className="border-b border-border bg-surface-2 text-left"><th className="px-3 py-2 font-medium">Premissa</th>
            {SCENARIOS.map((s) => <th key={s} className="px-3 py-2 font-medium"><span className="mr-1.5 inline-block size-2 rounded-full" style={{ background: COLORS[s] }} />{SCENARIO_LABEL[s]}</th>)}</tr></thead>
          <tbody>{sim.fields.map((f) => (
            <tr key={f.key} className="border-b border-border last:border-0">
              <td className="px-3 py-1.5"><span>{f.label}{f.type === "pct" ? " (%)" : f.type === "money" ? " (R$)" : ""}</span>{f.hint && <span className="block text-[11px] text-muted">{f.hint}</span>}</td>
              {SCENARIOS.map((s) => { const v = text[`${s}.${f.key}`] ?? ""; return (
                <td key={s} className="px-3 py-1.5"><Input aria-label={`${f.label} — ${SCENARIO_LABEL[s]}`} inputMode="decimal" value={v} onChange={(e) => set(s, f.key, e.target.value)}
                  className={parse(v) === null ? "border-danger" : undefined} /></td>); })}
            </tr>))}</tbody>
        </table>
      </div>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-[13px]">
          <thead><tr className="border-b border-border bg-surface-2 text-left"><th className="px-3 py-2 font-medium">Resultado</th>{SCENARIOS.map((s) => <th key={s} className="px-3 py-2 font-medium">{SCENARIO_LABEL[s]}</th>)}</tr></thead>
          <tbody>{rows.map(([l, f]) => <tr key={l} className="border-b border-border last:border-0"><td className="px-3 py-1.5">{l}</td>{SCENARIOS.map((s) => <td key={s} className="px-3 py-1.5 tabular">{f(s)}</td>)}</tr>)}
            <tr><td className="px-3 py-1.5 align-top">Alertas</td>{SCENARIOS.map((s) => <td key={s} className="px-3 py-1.5 align-top text-[12px] text-warning">{res[s].alertas.length ? res[s].alertas.join(" ") : <span className="text-muted">—</span>}</td>)}</tr>
          </tbody>
        </table>
      </div>
      <div>
        <p className="mb-1 text-[13px] font-medium">Caixa acumulado por cenário</p>
        <ResponsiveContainer width="100%" height={260}>
          <LineChart data={chart} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
            <XAxis dataKey="m" stroke="var(--subtle)" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(v: number) => `m${v}`} />
            <YAxis stroke="var(--subtle)" fontSize={11} tickLine={false} axisLine={false} width={70} tickFormatter={formatBRLCompact} />
            <ReferenceLine y={0} stroke="var(--border-strong)" />
            <Tooltip content={({ active, payload, label }) => active && payload?.length ? (
              <div className="rounded-md border border-border bg-surface px-3 py-2 text-[12px] shadow-md"><p className="mb-1 font-medium">Mês {label}</p>
                {payload.map((p) => <p key={String(p.dataKey)} className="flex items-center gap-2 text-muted"><span className="size-2 rounded-full" style={{ background: String(p.color) }} />
                  <span>{SCENARIO_LABEL[p.dataKey as Scenario]}</span><span className="ml-auto pl-3 font-medium tabular text-foreground">{formatBRL(Number(p.value))}</span></p>)}</div>) : null} />
            <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} formatter={(v) => SCENARIO_LABEL[v as Scenario]} />
            {SCENARIOS.map((s) => <Line key={s} type="monotone" dataKey={s} stroke={COLORS[s]} strokeWidth={2} dot={false} activeDot={{ r: 4 }} />)}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function NativePeriodSelect({ value, options }: { value: string; options: [string, string][] }) {
  const router = useRouter();
  return <NativeSelect aria-label="Período" value={value} onChange={(e) => router.push(`?p=${e.target.value}`)} className="w-56">{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</NativeSelect>;
}
