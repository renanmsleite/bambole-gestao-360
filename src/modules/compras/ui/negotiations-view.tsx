"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { DataTable } from "@/components/ui/data-table";
import { saveNegotiation } from "@/modules/compras/actions";
import { formatBRL, formatDate, todayISO } from "@/lib/format";

export const NEG_KIND: Record<string, string> = { desconto: "Desconto", prazo: "Prazo de pagamento", troca: "Troca", bonificacao: "Bonificação", devolucao: "Devolução",
  pedido_minimo: "Pedido mínimo", renegociacao_divida: "Renegociação de dívida", exclusividade: "Exclusividade", outro: "Outro" };
export const NEG_STATUS: Record<string, { l: string; v: "warning" | "info" | "success" | "outline" }> = {
  aberta: { l: "Aberta", v: "warning" }, em_andamento: { l: "Em andamento", v: "info" }, fechada_com_acordo: { l: "Acordo fechado", v: "success" }, fechada_sem_acordo: { l: "Sem acordo", v: "outline" } };
export interface NegRow { id: string; supplier_id: string; supplier: string; po_id: string | null; subject: string; kind: string; status: string; savings: number | null; started_on: string; closed_on: string | null; next_step: string | null; next_step_date: string | null; notes: string | null }

export function NegotiationsView({ rows, suppliers, orders, canEdit, presetSupplier }: { rows: NegRow[]; suppliers: { id: string; name: string }[]; orders: { id: string; code: string; supplier_id: string }[]; canEdit: boolean; presetSupplier?: string }) {
  const router = useRouter();
  const [editing, setEditing] = React.useState<NegRow | "new" | null>(presetSupplier && canEdit ? "new" : null);
  const [supplier, setSupplier] = React.useState(presetSupplier ?? "");
  const [busy, setBusy] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const n = editing && editing !== "new" ? editing : null;
  const today = todayISO();
  return (
    <>
      <DataTable rows={rows} rowKey={(x) => x.id} exportName="negociacoes" searchPlaceholder="Fornecedor, assunto…"
        toolbar={canEdit ? <Button size="sm" onClick={() => { setSupplier(presetSupplier ?? ""); setEditing("new"); }}><Plus />Nova negociação</Button> : undefined}
        emptyTitle="Nenhuma negociação registrada" emptyDescription="Registre descontos, prazos, trocas e bonificações para medir a economia obtida."
        columns={[
          { key: "date", header: "Início", sortable: true, value: (x) => x.started_on, cell: (x) => <span className="tabular">{formatDate(x.started_on)}</span> },
          { key: "sup", header: "Fornecedor", sortable: true, value: (x) => x.supplier, cell: (x) => x.supplier },
          { key: "subj", header: "Assunto", value: (x) => `${x.subject} ${NEG_KIND[x.kind]}`, cell: (x) => <div><p className="font-medium">{x.subject}</p><p className="text-[11px] text-subtle">{NEG_KIND[x.kind]}</p></div> },
          { key: "next", header: "Próximo passo", value: (x) => x.next_step, cell: (x) => x.next_step ? <span className={`text-[13px] ${x.next_step_date && x.next_step_date < today && !x.status.startsWith("fechada") ? "text-danger" : ""}`}>{x.next_step}{x.next_step_date ? ` · ${formatDate(x.next_step_date)}` : ""}</span> : "—" },
          { key: "sav", header: "Economia", align: "right", sortable: true, value: (x) => x.savings ?? 0, cell: (x) => x.savings ? <span className="text-success">{formatBRL(x.savings)}</span> : "—" },
          { key: "st", header: "Status", value: (x) => NEG_STATUS[x.status]?.l, cell: (x) => <Badge variant={NEG_STATUS[x.status]?.v}>{NEG_STATUS[x.status]?.l}</Badge> },
          { key: "e", header: "", cell: (x) => canEdit && <Button variant="ghost" size="icon" className="size-8" aria-label="Editar" onClick={() => { setSupplier(x.supplier_id); setEditing(x); }}><Pencil /></Button> },
        ]} />
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        {editing && (
          <DialogContent title={n ? "Editar negociação" : "Nova negociação"} className="max-w-2xl">
            <form className="grid gap-4 p-5" onSubmit={async (e) => {
              e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
              setBusy(true); const r = await saveNegotiation({ ...f, id: n?.id, supplier_id: supplier } as never); setBusy(false);
              if (r.ok) { toast.success(r.message); setEditing(null); router.refresh(); } else { setErrors(r.fieldErrors ?? {}); toast.error(r.error); }
            }}>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Fornecedor" htmlFor="n-sup" error={errors.supplier_id}><NativeSelect id="n-sup" value={supplier} onChange={(e) => setSupplier(e.target.value)}><option value="">Selecione…</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</NativeSelect></Field>
                <Field label="Pedido relacionado" htmlFor="n-po"><NativeSelect id="n-po" name="po_id" defaultValue={n?.po_id ?? ""}><option value="">—</option>{orders.filter((o) => o.supplier_id === supplier).map((o) => <option key={o.id} value={o.id}>{o.code}</option>)}</NativeSelect></Field>
                <Field label="Assunto" htmlFor="n-subj" error={errors.subject} className="sm:col-span-2"><Input id="n-subj" name="subject" defaultValue={n?.subject ?? ""} placeholder="Desconto de 5% na coleção de verão" /></Field>
                <Field label="Tipo" htmlFor="n-kind"><NativeSelect id="n-kind" name="kind" defaultValue={n?.kind ?? "desconto"}>{Object.entries(NEG_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect></Field>
                <Field label="Status" htmlFor="n-st"><NativeSelect id="n-st" name="status" defaultValue={n?.status ?? "aberta"}>{Object.entries(NEG_STATUS).map(([k, v]) => <option key={k} value={k}>{v.l}</option>)}</NativeSelect></Field>
                <Field label="Início" htmlFor="n-start"><Input id="n-start" name="started_on" type="date" defaultValue={n?.started_on ?? today} /></Field>
                <Field label="Encerramento" htmlFor="n-close"><Input id="n-close" name="closed_on" type="date" defaultValue={n?.closed_on ?? ""} /></Field>
                <Field label="Economia obtida (R$)" htmlFor="n-sav" hint="Desconto, bonificação ou custo evitado."><Input id="n-sav" name="savings" inputMode="decimal" defaultValue={n?.savings ? String(n.savings).replace(".", ",") : ""} /></Field>
                <Field label="Data do próximo passo" htmlFor="n-nd"><Input id="n-nd" name="next_step_date" type="date" defaultValue={n?.next_step_date ?? ""} /></Field>
                <Field label="Próximo passo" htmlFor="n-ns" className="sm:col-span-2"><Input id="n-ns" name="next_step" defaultValue={n?.next_step ?? ""} placeholder="Enviar contraproposta ao representante" /></Field>
              </div>
              <Field label="Registro da negociação" htmlFor="n-notes"><Textarea id="n-notes" name="notes" rows={4} defaultValue={n?.notes ?? ""} /></Field>
              <p className="text-[12px] text-muted">Registrar uma negociação não altera pedidos nem contas a pagar. Para mudar valores ou prazos já aprovados, use a renegociação no Financeiro.</p>
              <div className="flex justify-end"><Button type="submit" loading={busy}>Salvar</Button></div>
            </form>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
