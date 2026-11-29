"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { ConfirmAction } from "@/components/ui/confirm";
import { EmptyState } from "@/components/ui/empty-state";
import { deleteFeeRule, saveAcquirer, saveFeeRule } from "@/modules/financeiro/actions";

export interface Acquirer { id: string; name: string; account_id: string | null; debit_days: number; credit_days: number; anticipation_month_pct: number;
  rules: { id: string; card_brand: string; payment_type: string; installments_from: number; installments_to: number; fee_pct: number }[] }
const BRANDS = ["todas", "visa", "mastercard", "elo", "amex", "hipercard"];

export function AcquirersManager({ acquirers, accounts, canEdit }: { acquirers: Acquirer[]; accounts: { id: string; name: string }[]; canEdit: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = React.useState<Acquirer | "new" | null>(null);
  const [ruleFor, setRuleFor] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const a = editing && editing !== "new" ? editing : null;
  const done = (r: { ok: boolean; message?: string; error?: string }, close: () => void) => {
    if (r.ok) { toast.success(r.message); close(); router.refresh(); } else toast.error(r.error);
  };

  return (
    <Card>
      <CardHeader>
        <div><CardTitle>Operadoras e taxas</CardTitle><CardDescription>Na venda, a taxa é escolhida pela bandeira e quantidade de parcelas. Sem operadora, valem as taxas padrão de Configurações.</CardDescription></div>
        {canEdit && <Button size="sm" onClick={() => setEditing("new")}><Plus />Operadora</Button>}
      </CardHeader>
      <CardContent className="space-y-4">
        {acquirers.length === 0 && <EmptyState compact title="Nenhuma operadora cadastrada" description="Cadastre Stone, Cielo, PagSeguro, Mercado Pago… com prazos e taxas por bandeira." />}
        {acquirers.map((q) => (
          <div key={q.id} className="rounded-lg border border-border">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
              <div>
                <p className="font-medium">{q.name}</p>
                <p className="text-[12px] text-muted">Débito D+{q.debit_days} · Crédito D+{q.credit_days} por parcela · Antecipação {String(q.anticipation_month_pct).replace(".", ",")}% a.m.{q.account_id ? ` · deposita em ${accounts.find((x) => x.id === q.account_id)?.name ?? "—"}` : ""}</p>
              </div>
              {canEdit && <div className="flex gap-1"><Button variant="ghost" size="sm" onClick={() => setEditing(q)}>Editar</Button><Button variant="outline" size="sm" onClick={() => setRuleFor(q.id)}><Plus />Taxa</Button></div>}
            </div>
            {q.rules.length === 0 ? <p className="px-4 py-3 text-[13px] text-muted">Sem taxas: as vendas usarão as taxas padrão.</p> : (
              <table className="w-full text-[13px]">
                <thead className="text-left text-[11px] text-muted"><tr><th className="px-4 py-1.5 font-medium">Bandeira</th><th className="px-4 py-1.5 font-medium">Tipo</th><th className="px-4 py-1.5 font-medium">Parcelas</th><th className="px-4 py-1.5 text-right font-medium">Taxa</th><th /></tr></thead>
                <tbody className="divide-y divide-border">
                  {q.rules.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-1.5 capitalize">{r.card_brand}</td><td className="px-4 py-1.5">{r.payment_type === "debito" ? "Débito" : "Crédito"}</td>
                      <td className="px-4 py-1.5">{r.installments_from === r.installments_to ? `${r.installments_from}x` : `${r.installments_from}x a ${r.installments_to}x`}</td>
                      <td className="px-4 py-1.5 text-right tabular">{String(r.fee_pct).replace(".", ",")}%</td>
                      <td className="px-2 py-1 text-right">{canEdit && (
                        <ConfirmAction danger title="Remover taxa?" description="Vendas futuras deixam de usar esta regra." confirmLabel="Remover"
                          onConfirm={async () => done(await deleteFeeRule(r.id), () => null)} trigger={<Button variant="ghost" size="icon" className="size-7" aria-label="Remover"><Trash2 /></Button>} />)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        ))}
      </CardContent>

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        {editing && (
          <DialogContent title={a ? "Editar operadora" : "Nova operadora"}>
            <form className="grid gap-4 p-5" onSubmit={async (e) => {
              e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
              setBusy(true); const r = await saveAcquirer({ id: a?.id, name: f.name!, account_id: f.account_id, debit_days: Number(f.debit_days), credit_days: Number(f.credit_days), anticipation_month_pct: f.anticipation_month_pct! });
              setBusy(false); done(r, () => setEditing(null));
            }}>
              <Field label="Nome" htmlFor="q-name"><Input id="q-name" name="name" defaultValue={a?.name ?? ""} autoFocus /></Field>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Prazo débito (dias)" htmlFor="q-dd"><Input id="q-dd" name="debit_days" type="number" min={0} defaultValue={a?.debit_days ?? 1} /></Field>
                <Field label="Prazo crédito (dias por parcela)" htmlFor="q-cd"><Input id="q-cd" name="credit_days" type="number" min={0} defaultValue={a?.credit_days ?? 30} /></Field>
                <Field label="Antecipação (% a.m.)" htmlFor="q-ant"><Input id="q-ant" name="anticipation_month_pct" inputMode="decimal" defaultValue={a ? String(a.anticipation_month_pct).replace(".", ",") : "0"} /></Field>
              </div>
              <Field label="Conta onde a operadora deposita" htmlFor="q-acc">
                <NativeSelect id="q-acc" name="account_id" defaultValue={a?.account_id ?? ""}><option value="">—</option>{accounts.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</NativeSelect>
              </Field>
              <div className="flex justify-end"><Button type="submit" loading={busy}>Salvar</Button></div>
            </form>
          </DialogContent>
        )}
      </Dialog>
      <Dialog open={ruleFor !== null} onOpenChange={(o) => !o && setRuleFor(null)}>
        {ruleFor && (
          <DialogContent title="Nova taxa">
            <form className="grid gap-4 p-5" onSubmit={async (e) => {
              e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
              setBusy(true); const r = await saveFeeRule({ acquirer_id: ruleFor, card_brand: f.card_brand!, payment_type: f.payment_type as never, installments_from: Number(f.from), installments_to: Number(f.to), fee_pct: f.fee_pct! });
              setBusy(false); done(r, () => setRuleFor(null));
            }}>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Bandeira" htmlFor="r-b"><NativeSelect id="r-b" name="card_brand" defaultValue="todas">{BRANDS.map((b) => <option key={b} value={b}>{b === "todas" ? "Todas" : b.charAt(0).toUpperCase() + b.slice(1)}</option>)}</NativeSelect></Field>
                <Field label="Tipo" htmlFor="r-t"><NativeSelect id="r-t" name="payment_type" defaultValue="credito"><option value="credito">Crédito</option><option value="debito">Débito</option></NativeSelect></Field>
                <Field label="Parcelas de" htmlFor="r-f"><Input id="r-f" name="from" type="number" min={1} max={24} defaultValue={1} /></Field>
                <Field label="Parcelas até" htmlFor="r-to"><Input id="r-to" name="to" type="number" min={1} max={24} defaultValue={1} /></Field>
                <Field label="Taxa (%)" htmlFor="r-fee"><Input id="r-fee" name="fee_pct" inputMode="decimal" placeholder="3,49" /></Field>
              </div>
              <p className="text-[12px] text-muted">Regra específica de bandeira tem prioridade sobre “Todas”; entre regras iguais, vale a faixa de parcelas mais estreita.</p>
              <div className="flex justify-end"><Button type="submit" loading={busy}>Adicionar taxa</Button></div>
            </form>
          </DialogContent>
        )}
      </Dialog>
    </Card>
  );
}
