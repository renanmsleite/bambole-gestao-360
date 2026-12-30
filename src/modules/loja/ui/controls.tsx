"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Copy, Paperclip, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { ConfirmAction } from "@/components/ui/confirm";
import { EntryEditor, type EntryDefaults } from "@/modules/financeiro/ui/entry-editor";
import { PaymentDialog } from "@/modules/financeiro/ui/payment-dialog";
import { AttachmentsDialog } from "@/modules/financeiro/ui/attachments-dialog";
import { cancelTitle, saveNamed } from "@/modules/financeiro/actions";
import type { EntryViewRow } from "@/modules/financeiro/queries";
import { formatBRL, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { saveLine } from "../actions";
import type { StoreLine, SupplierTotal } from "../queries";

/** Abre o cadastro de conta/boleto já com fornecedor, linha e vencimento preenchidos. */
export function NewBillButton({ defaults, label, title = "Nova conta a pagar", icon }: { defaults?: EntryDefaults; label: string; title?: string; icon?: boolean }) {
  const [open, setOpen] = React.useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {icon ? <Button size="icon" variant="ghost" className="size-8" onClick={() => setOpen(true)} aria-label={label} title={label}><Plus /></Button>
        : <Button size="sm" onClick={() => setOpen(true)}><Plus />{label}</Button>}
      {open && <DialogContent title={title} className="max-w-2xl"><EntryEditor kind="pagar" defaults={defaults} onDone={() => setOpen(false)} /></DialogContent>}
    </Dialog>
  );
}

/** Criar, renomear ou desativar uma linha das contas. */
export function LineButton({ groupId, groupName, line }: { groupId: string | null; groupName: string; line?: StoreLine }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [name, setName] = React.useState(line?.name ?? "");
  async function save(active: boolean) {
    setBusy(true);
    const r = await saveLine({ id: line?.id, group_id: groupId, name, active });
    setBusy(false);
    if (!r.ok) return void toast.error(r.fieldErrors?.name ?? r.error);
    toast.success(r.message); router.refresh(); setOpen(false); if (!line) setName("");
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {line ? <Button size="icon" variant="ghost" className="size-8 text-subtle" onClick={() => setOpen(true)} aria-label={`Editar ${line.name}`}><Pencil /></Button>
        : <Button size="sm" variant="ghost" onClick={() => setOpen(true)}><Plus />Nova linha</Button>}
      {open && (
        <DialogContent title={line ? "Editar linha" : "Nova linha"} description={groupName}>
          <form className="grid gap-4 p-5" onSubmit={(e) => { e.preventDefault(); void save(line?.active ?? true); }}>
            <Field label="Nome" htmlFor="line-name"><Input id="line-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoFocus /></Field>
            <div className="flex justify-between gap-2">
              {line ? <Button type="button" variant="ghost" disabled={busy} onClick={() => save(!line.active)}>{line.active ? "Desativar" : "Reativar"}</Button> : <span />}
              <Button type="submit" loading={busy}>Salvar</Button>
            </div>
          </form>
        </DialogContent>
      )}
    </Dialog>
  );
}

export function SupplierButton({ supplier }: { supplier?: Pick<SupplierTotal, "id" | "name" | "phone" | "document" | "email" | "menu_order"> }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true);
    const r = await saveNamed("suppliers", { id: supplier?.id, name: f.name ?? "", document: f.document, phone: f.phone, email: f.email, menu_order: f.menu_order });
    setBusy(false);
    if (!r.ok) return void toast.error(r.fieldErrors?.name ?? r.fieldErrors?.menu_order ?? r.error);
    toast.success(supplier ? "Fornecedor atualizado." : "Fornecedor criado."); router.refresh(); setOpen(false);
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>{supplier ? <><Pencil />Editar</> : <><Plus />Novo fornecedor</>}</Button>
      {open && (
        <DialogContent title={supplier ? "Editar fornecedor" : "Novo fornecedor"}>
          <form className="grid gap-4 p-5" onSubmit={submit}>
            <Field label="Nome" htmlFor="sup-name"><Input id="sup-name" name="name" defaultValue={supplier?.name} autoFocus /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="CNPJ" htmlFor="sup-doc"><Input id="sup-doc" name="document" defaultValue={supplier?.document ?? ""} maxLength={20} /></Field>
              <Field label="Telefone" htmlFor="sup-phone"><Input id="sup-phone" name="phone" defaultValue={supplier?.phone ?? ""} maxLength={30} /></Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="E-mail" htmlFor="sup-mail"><Input id="sup-mail" name="email" type="email" defaultValue={supplier?.email ?? ""} /></Field>
              <Field label="Posição no menu" htmlFor="sup-order"><Input id="sup-order" name="menu_order" type="number" min={1} max={999} defaultValue={supplier?.menu_order ?? ""} placeholder="1 é o primeiro" /></Field>
            </div>
            <div className="flex justify-end"><Button type="submit" loading={busy}>Salvar</Button></div>
          </form>
        </DialogContent>
      )}
    </Dialog>
  );
}

/** Próximos pagamentos: pagar, copiar a linha digitável e abrir o boleto. */
export function PayList({ rows, orgId, canPay, canEdit, canReverse }: { rows: EntryViewRow[]; orgId: string; canPay: boolean; canEdit: boolean; canReverse: boolean }) {
  const [dialog, setDialog] = React.useState<{ type: "pay" | "files"; row: EntryViewRow } | null>(null);
  const r = dialog?.row;
  return (
    <>
      <ul className="divide-y divide-border">
        {rows.map((x) => (
          <li key={x.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5">
            <div className="min-w-0 flex-1 basis-40">
              <p className="truncate text-sm font-medium">{x.description}</p>
              <p className="truncate text-[12px] text-muted">
                <span className={cn(x.display_status === "vencida" && "font-medium text-danger", x.display_status === "vence_hoje" && "font-medium text-warning")}>
                  {x.is_overdue ? `Venceu em ${formatDate(x.due_date)}` : x.display_status === "vence_hoje" ? "Vence hoje" : `Vence em ${formatDate(x.due_date)}`}</span>
                {(x.supplier_name ?? x.category_name) && ` · ${x.supplier_name ?? x.category_name}`}
              </p>
            </div>
            <span className="text-sm font-semibold tabular">{formatBRL(x.open_amount)}</span>
            <div className="flex items-center gap-1">
              {x.barcode && <Button size="icon" variant="ghost" className="size-8" aria-label={`Copiar linha digitável de ${x.description}`} title="Copiar linha digitável"
                onClick={() => navigator.clipboard.writeText(x.barcode!).then(() => toast.success("Linha digitável copiada."), () => toast.error("Não foi possível copiar."))}><Copy /></Button>}
              <Button size="icon" variant="ghost" className={cn("size-8", !x.attachments_count && "text-subtle")} onClick={() => setDialog({ type: "files", row: x })}
                aria-label={`Boleto e anexos de ${x.description}`} title={x.attachments_count ? "Abrir boleto" : "Anexar boleto"}><Paperclip /></Button>
              {canPay && <Button size="sm" variant="outline" onClick={() => setDialog({ type: "pay", row: x })}>Pagar</Button>}
            </div>
          </li>
        ))}
      </ul>
      <Dialog open={dialog !== null} onOpenChange={(o) => !o && setDialog(null)}>
        {dialog?.type === "files" && <DialogContent title="Boleto e anexos" description={r!.description}><AttachmentsDialog orgId={orgId} entryId={r!.id} canEdit={canEdit} /></DialogContent>}
        {dialog?.type === "pay" && (
          <DialogContent title={r!.description} description={`Vencimento ${formatDate(r!.due_date)}`} className="max-w-2xl">
            <PaymentDialog canPay={canPay} canReverse={canReverse} onDone={() => setDialog(null)}
              row={{ ...r!, amount: Number(r!.amount), paid_amount: Number(r!.paid_amount), open_amount: Number(r!.open_amount), updated_amount: Number(r!.updated_amount), est_fine: Number(r!.est_fine), est_interest: Number(r!.est_interest) }} />
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}

export function CancelCheckButton({ id, name, amount, reason }: { id: string; name: string; amount: number; reason: string }) {
  const router = useRouter();
  return (
    <ConfirmAction title="Cancelar este lançamento?" description={`${name}, ${formatBRL(amount)}. Ele sai das contas a pagar e continua guardado no histórico como cancelado.`} confirmLabel="Cancelar lançamento"
      onConfirm={async () => { const r = await cancelTitle(id, reason); if (r.ok) { toast.success(r.message); router.refresh(); } else toast.error(r.error); }}
      trigger={<Button size="sm" variant="outline">Cancelar lançamento</Button>} />
  );
}
