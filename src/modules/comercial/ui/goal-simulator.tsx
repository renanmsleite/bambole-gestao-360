"use client";
import * as React from "react";
import { Info } from "lucide-react";
import { Field, Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { GOAL_PRESETS, simulateGoal, type GoalSimInput } from "@/lib/commercial/simulator";
import { formatBRL, parseBRL } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface SimDefaults extends Omit<GoalSimInput, "goal"> { goal: number | null; sources: Record<string, string> }
const num = (v: number | null) => (v === null ? "" : String(Math.round(v * 100) / 100).replace(".", ","));

function Out({ label, value, hint, tone, missing }: { label: string; value: string | null; hint?: string; tone?: "danger" | "success"; missing?: string }) {
  return (
    <div className="rounded-lg border border-border bg-surface p-4">
      <p className="text-[12px] font-medium text-muted">{label}</p>
      {value === null ? <p className="mt-1.5 flex gap-1.5 text-[13px] text-subtle"><Info className="mt-0.5 size-3.5 shrink-0" />Indisponível{missing ? `: informe ${missing}` : ""}</p>
        : <p className={cn("mt-1.5 text-xl font-semibold tabular", tone === "danger" && "text-danger", tone === "success" && "text-success")}>{value}</p>}
      {hint && value !== null && <p className="mt-1 text-[12px] text-subtle">{hint}</p>}
    </div>
  );
}

export function GoalSimulator({ d }: { d: SimDefaults }) {
  const [goal, setGoal] = React.useState(d.goal ?? 100000);
  const [custom, setCustom] = React.useState(d.goal && !GOAL_PRESETS.includes(d.goal as never) ? num(d.goal) : "");
  const [ticket, setTicket] = React.useState(num(d.ticket));
  const [perDay, setPerDay] = React.useState(num(d.salesPerDay));
  const [mc, setMc] = React.useState(num(d.mcPct));
  const [otherVar, setOtherVar] = React.useState(num(d.otherVariablePct));
  const [fixed, setFixed] = React.useState(num(d.fixedCosts));
  const r = simulateGoal({ ...d, goal, ticket: parseBRL(ticket), salesPerDay: parseBRL(perDay), mcPct: parseBRL(mc), otherVariablePct: parseBRL(otherVar) ?? 0, fixedCosts: parseBRL(fixed) });
  const pct = (v: number) => `${v > 0 ? "+" : ""}${(v * 100).toFixed(0)}%`;
  return (
    <div className="grid gap-3 lg:grid-cols-[360px_1fr]">
      <Card>
        <CardHeader><div><CardTitle>Meta e premissas</CardTitle><CardDescription>Valores iniciais vêm dos seus dados reais. Ajuste para testar cenários.</CardDescription></div></CardHeader>
        <CardContent className="grid gap-4 pt-2">
          <div>
            <p className="mb-2 text-[13px] font-medium">Meta do mês</p>
            <div className="grid grid-cols-3 gap-2">
              {GOAL_PRESETS.map((v) => (
                <button key={v} type="button" onClick={() => { setGoal(v); setCustom(""); }} aria-pressed={goal === v && !custom}
                  className={cn("rounded-md border px-2 py-2 text-sm tabular", goal === v && !custom ? "border-primary bg-primary/10 font-semibold" : "border-border hover:bg-surface-2")}>
                  {formatBRL(v).replace(",00", "")}</button>
              ))}
            </div>
            <Input className="mt-2" inputMode="decimal" placeholder="Outro valor" value={custom} aria-label="Meta personalizada"
              onChange={(e) => { setCustom(e.target.value); const v = parseBRL(e.target.value); if (v && v > 0) setGoal(v); }} />
          </div>
          <Field label="Ticket médio (R$)" htmlFor="s-ticket" hint={d.sources.ticket}><Input id="s-ticket" inputMode="decimal" value={ticket} onChange={(e) => setTicket(e.target.value)} /></Field>
          <Field label="Vendas por dia de funcionamento" htmlFor="s-perday" hint={d.sources.salesPerDay}><Input id="s-perday" inputMode="decimal" value={perDay} onChange={(e) => setPerDay(e.target.value)} /></Field>
          <Field label="Margem de contribuição (%)" htmlFor="s-mc" hint={d.sources.mcPct}><Input id="s-mc" inputMode="decimal" value={mc} onChange={(e) => setMc(e.target.value)} /></Field>
          <Field label="Outras despesas variáveis (% da receita)" htmlFor="s-var" hint={d.sources.otherVariablePct}><Input id="s-var" inputMode="decimal" value={otherVar} onChange={(e) => setOtherVar(e.target.value)} /></Field>
          <Field label="Despesas fixas do mês (R$)" htmlFor="s-fixed" hint={d.sources.fixedCosts}><Input id="s-fixed" inputMode="decimal" value={fixed} onChange={(e) => setFixed(e.target.value)} /></Field>
        </CardContent>
      </Card>
      <div className="grid content-start gap-3">
        <div className="rounded-lg border border-border bg-surface p-4 text-sm">
          <p><strong>{formatBRL(d.achieved)}</strong> já vendidos no mês ({(r.progress * 100).toFixed(1).replace(".", ",")}% de {formatBRL(goal)}).
            {" "}{d.openDaysLeft} dia(s) de funcionamento restante(s), contando hoje, de {d.openDaysTotal} no mês ({d.sources.calendar}).</p>
        </div>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
          <Out label="Falta vender" value={formatBRL(r.remaining)} tone={r.remaining === 0 ? "success" : undefined} hint={r.remaining === 0 ? "meta batida" : undefined} />
          <Out label="Faturamento diário necessário" value={r.dailyNeeded === null ? null : formatBRL(r.dailyNeeded)} missing="dias restantes"
            hint={r.dailyIncreasePct !== null && r.currentDailyAvg ? `${pct(r.dailyIncreasePct)} sobre a média atual de ${formatBRL(r.currentDailyAvg)}/dia` : undefined}
            tone={r.dailyIncreasePct !== null && r.dailyIncreasePct > 0.5 ? "danger" : undefined} />
          <Out label="Projeção no ritmo atual" value={r.projection === null ? null : formatBRL(r.projection)} missing="dias decorridos"
            hint={r.projection !== null ? (r.projection >= goal ? "bate a meta" : `fica ${formatBRL(goal - r.projection)} abaixo`) : undefined} tone={r.projection !== null ? (r.projection >= goal ? "success" : "danger") : undefined} />
          <Out label="Vendas necessárias no mês" value={r.salesNeededMonth === null ? null : String(r.salesNeededMonth)} missing="o ticket médio"
            hint={r.salesNeededRemaining !== null ? `${r.salesNeededRemaining} a partir de agora · ${r.salesNeededPerDay !== null ? r.salesNeededPerDay.toFixed(1).replace(".", ",") : "—"} por dia` : undefined} />
          <Out label="Ticket médio necessário" value={r.ticketNeeded === null ? null : formatBRL(r.ticketNeeded)} missing="as vendas por dia"
            hint={r.ticketNeeded !== null && parseBRL(ticket) ? `mantendo ${perDay} vendas/dia · hoje ${formatBRL(parseBRL(ticket))}` : undefined} />
          <Out label="Margem de contribuição estimada" value={r.mcEstimated === null ? null : formatBRL(r.mcEstimated)} missing="a margem" />
          <Out label="Resultado operacional projetado" value={r.operatingResult === null ? null : formatBRL(r.operatingResult)} missing={r.mcEstimated === null ? "a margem" : "as despesas fixas"}
            tone={r.operatingResult !== null ? (r.operatingResult >= 0 ? "success" : "danger") : undefined} />
          <Out label="Ponto de equilíbrio" value={r.breakEvenRevenue === null ? null : formatBRL(r.breakEvenRevenue)} missing={r.mcEstimated === null ? "a margem" : "as despesas fixas"}
            hint={r.breakEvenRevenue !== null ? "faturamento que zera o resultado" : undefined} />
        </div>
        <p className="text-[12px] text-subtle">Resultado operacional = meta × (margem de contribuição − outras despesas variáveis) − despesas fixas. Margem de contribuição já desconta custo das peças, taxas de cartão e impostos sobre vendas. Simulação: nada é gravado.</p>
      </div>
    </div>
  );
}
