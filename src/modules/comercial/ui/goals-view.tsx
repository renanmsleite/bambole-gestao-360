"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { ConfirmAction } from "@/components/ui/confirm";
import { EmptyState } from "@/components/ui/empty-state";
import { deleteGoal, saveGoal } from "@/modules/comercial/actions";
import { DIMENSION_LABEL, PERIOD_LABEL, type GoalProgress } from "@/lib/commercial/types";
import { formatBRL, formatDate, todayISO, toNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

type Opt = { id: string; name: string };
export function GoalsView({ goals, sellers, channels, brands, campaigns, units, canEdit, today }: {
  goals: GoalProgress[]; sellers: Opt[]; channels: Opt[]; brands: Opt[]; campaigns: Opt[]; units: Opt[]; canEdit: boolean; today: string;
}) {
  const router = useRouter();
  const [editing, setEditing] = React.useState<GoalProgress | "new" | null>(null);
  const [dim, setDim] = React.useState<GoalProgress["dimension"]>("geral");
  const [ptype, setPtype] = React.useState<GoalProgress["period_type"]>("mes");
  const [busy, setBusy] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const g = editing && editing !== "new" ? editing : null;
  const targets: Record<string, Opt[]> = { vendedor: sellers, canal: channels, marca: brands, campanha: campaigns };
  const open = (x: GoalProgress | "new") => { setDim(x === "new" ? "geral" : x.dimension); setPtype(x === "new" ? "mes" : x.period_type); setErrors({}); setEditing(x); };
  const groups = (["dia", "semana", "mes", "ano"] as const).map((t) => ({ t, rows: goals.filter((x) => x.period_type === t) })).filter((x) => x.rows.length);

  return (
    <>
      <div className="mb-3 flex justify-end">{canEdit && <Button size="sm" onClick={() => open("new")}><Plus />Nova meta</Button>}</div>
      {goals.length === 0 ? <EmptyState title="Nenhuma meta no período" description="Crie metas diárias, semanais, mensais ou anuais para a loja, por vendedor, canal, marca ou campanha." /> : groups.map(({ t, rows }) => (
        <div key={t} className="mb-5">
          <p className="mb-2 text-[13px] font-medium text-muted">Metas {PERIOD_LABEL[t].toLowerCase()}s</p>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {rows.map((x) => {
              const amount = toNumber(x.amount), done = toNumber(x.realizado), prog = amount > 0 ? done / amount : 0;
              const expected = x.dias_abertos > 0 ? x.dias_decorridos / x.dias_abertos : 0;
              const ended = x.period_end < today, future = x.period_start > today;
              const daily = !ended && x.dias_restantes > 0 && done < amount ? (amount - done) / x.dias_restantes : null;
              return (
                <div key={x.id} className="rounded-lg border border-border bg-surface p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div><p className="font-medium">{x.dimension === "geral" ? "Loja toda" : `${DIMENSION_LABEL[x.dimension]}: ${x.alvo ?? "—"}`}</p>
                      <p className="text-[12px] text-muted">{x.period_start === x.period_end ? formatDate(x.period_start) : `${formatDate(x.period_start)} a ${formatDate(x.period_end)}`}{x.unit_id ? ` · ${units.find((u) => u.id === x.unit_id)?.name ?? ""}` : ""}</p></div>
                    <div className="flex items-center">
                      {ended ? <Badge variant={prog >= 1 ? "success" : "danger"}>{prog >= 1 ? "Batida" : "Não batida"}</Badge> : future ? <Badge variant="outline">Futura</Badge>
                        : <Badge variant={prog >= 1 ? "success" : prog >= expected - 0.03 ? "info" : "warning"}>{prog >= 1 ? "Batida" : prog >= expected - 0.03 ? "No ritmo" : "Abaixo do ritmo"}</Badge>}
                      {canEdit && <Button variant="ghost" size="icon" className="size-8" aria-label="Editar meta" onClick={() => open(x)}><Pencil /></Button>}
                      {canEdit && <ConfirmAction danger title="Excluir meta?" description="A meta sai dos acompanhamentos. As vendas não são afetadas." confirmLabel="Excluir"
                        trigger={<Button variant="ghost" size="icon" className="size-8" aria-label="Excluir meta"><Trash2 /></Button>}
                        onConfirm={async () => { const r = await deleteGoal(x.id); if (r.ok) { toast.success(r.message); router.refresh(); } else toast.error(r.error); }} />}
                    </div>
                  </div>
                  <p className="mt-3 text-lg font-semibold tabular">{formatBRL(done)} <span className="text-[13px] font-normal text-muted">de {formatBRL(amount)}</span></p>
                  <div className="mt-1 h-1.5 rounded-full bg-surface-2"><div className={cn("h-full rounded-full", prog >= 1 ? "bg-success" : prog >= expected - 0.03 ? "bg-primary" : "bg-warning")} style={{ width: `${Math.min(prog, 1) * 100}%` }} /></div>
                  <p className="mt-1.5 text-[12px] text-subtle">{(prog * 100).toFixed(1).replace(".", ",")}% · esperado {(expected * 100).toFixed(0)}% · {x.dias_abertos} dia(s) de funcionamento
                    {daily !== null && <> · precisa de <strong className="text-foreground">{formatBRL(daily)}</strong>/dia nos {x.dias_restantes} restantes</>}</p>
                  {x.dimension === "marca" && <p className="mt-1 text-[11px] text-subtle">Marca: valor dos itens com o desconto da venda rateado.</p>}
                </div>
              );
            })}
          </div>
        </div>
      ))}
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        {editing && (
          <DialogContent title={g ? "Editar meta" : "Nova meta"}>
            <form className="grid gap-4 p-5" onSubmit={async (e) => {
              e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
              setBusy(true);
              const r = await saveGoal({ id: g?.id, period_type: ptype, period_start: f.period_start!.length === 7 ? `${f.period_start}-01` : f.period_start!, dimension: dim, target_id: f.target_id, unit_id: f.unit_id ?? "", amount: f.amount!, notes: f.notes });
              setBusy(false);
              if (r.ok) { toast.success(r.message); setEditing(null); router.refresh(); } else { setErrors(r.fieldErrors ?? {}); toast.error(r.error); }
            }}>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Período" htmlFor="g-type"><NativeSelect id="g-type" value={ptype} onChange={(e) => setPtype(e.target.value as never)}>{Object.entries(PERIOD_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect></Field>
                <Field label={ptype === "dia" ? "Dia" : ptype === "semana" ? "Qualquer dia da semana" : ptype === "mes" ? "Mês" : "Ano"} htmlFor="g-start" error={errors.period_start}
                  hint={ptype === "semana" ? "A semana começa na segunda-feira." : undefined}>
                  {ptype === "mes" ? <Input id="g-start" name="period_start" type="month" defaultValue={(g?.period_start ?? today).slice(0, 7)} />
                    : ptype === "ano" ? <NativeSelect id="g-start" name="period_start" defaultValue={`${(g?.period_start ?? today).slice(0, 4)}-01-01`}>
                        {[0, 1, 2].map((k) => { const y = Number(today.slice(0, 4)) - 1 + k; return <option key={y} value={`${y}-01-01`}>{y}</option>; })}</NativeSelect>
                    : <Input id="g-start" name="period_start" type="date" defaultValue={g?.period_start ?? todayISO()} />}
                </Field>
                <Field label="Meta para" htmlFor="g-dim"><NativeSelect id="g-dim" value={dim} onChange={(e) => setDim(e.target.value as never)}>{Object.entries(DIMENSION_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect></Field>
                {dim !== "geral" ? (
                  <Field label={DIMENSION_LABEL[dim]} htmlFor="g-target" error={errors.target_id}
                    hint={targets[dim]!.length === 0 ? (dim === "vendedor" ? "Cadastre vendedores em Cadastros." : dim === "campanha" ? "Nenhuma campanha cadastrada." : "Nada cadastrado.") : undefined}>
                    <NativeSelect id="g-target" name="target_id" defaultValue={g?.seller_id ?? g?.channel_id ?? g?.brand_id ?? g?.campaign_id ?? ""}>
                      <option value="">Selecione…</option>{targets[dim]!.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</NativeSelect>
                  </Field>
                ) : units.length > 1 ? (
                  <Field label="Unidade" htmlFor="g-unit"><NativeSelect id="g-unit" name="unit_id" defaultValue={g?.unit_id ?? ""}><option value="">Empresa toda</option>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</NativeSelect></Field>
                ) : <div />}
                <Field label="Valor da meta (R$)" htmlFor="g-amount" error={errors.amount}><Input id="g-amount" name="amount" inputMode="decimal" defaultValue={g ? String(g.amount).replace(".", ",") : ""} placeholder="100.000,00" /></Field>
              </div>
              <Field label="Observações" htmlFor="g-notes"><Textarea id="g-notes" name="notes" rows={2} defaultValue={g?.notes ?? ""} /></Field>
              <p className="text-[12px] text-muted">A meta mensal da loja toda também alimenta a Central de Comando, o Open to Buy e o Planejamento financeiro.</p>
              <div className="flex justify-end"><Button type="submit" loading={busy}>Salvar</Button></div>
            </form>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
