"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCircle2, Send, Trash2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ConfirmAction } from "@/components/ui/confirm";
import { approvePurchaseOrder, cancelPurchaseOrder, deleteDraft, submitPurchaseOrder } from "@/modules/compras/actions";
import { formatBRL } from "@/lib/format";

export function PoActions({ id, code, status, total, parcels, canEdit, canApprove }: { id: string; code: string; status: string; total: number; parcels: number; canEdit: boolean; canApprove: boolean }) {
  const router = useRouter();
  const [cancelOpen, setCancelOpen] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const run = async (p: Promise<{ ok: boolean; message?: string; error?: string }>, after?: () => void) => {
    const r = await p; if (r.ok) { toast.success(r.message); after?.(); router.refresh(); } else toast.error(r.error);
  };
  const editable = ["rascunho", "aguardando_aprovacao"].includes(status);
  return (
    <div className="flex flex-wrap gap-2">
      {status === "rascunho" && canEdit && <Button size="sm" variant="outline" onClick={() => run(submitPurchaseOrder(id))}><Send />Enviar para aprovação</Button>}
      {editable && canApprove && (
        <ConfirmAction title={`Aprovar o pedido ${code}?`} confirmLabel="Aprovar e gerar contas a pagar"
          description={`Isso cria ${parcels} conta(s) a pagar no Financeiro, somando ${formatBRL(total)}, e trava o pedido para edição. A aprovação fica registrada na auditoria com o seu nome.`}
          onConfirm={() => run(approvePurchaseOrder(id))} trigger={<Button size="sm"><CheckCircle2 />Aprovar pedido</Button>} />
      )}
      {editable && !canApprove && <span className="self-center text-[12px] text-muted">Aguardando aprovação de quem tem permissão.</span>}
      {status === "rascunho" && canEdit && (
        <ConfirmAction danger title="Excluir rascunho?" description="O rascunho será removido. Isso fica registrado na auditoria." confirmLabel="Excluir"
          onConfirm={() => run(deleteDraft(id), () => router.push("/compras/pedidos"))} trigger={<Button size="sm" variant="ghost"><Trash2 />Excluir</Button>} />
      )}
      {!["cancelado", "recebido"].includes(status) && (canApprove || (editable && canEdit)) && (
        <Button size="sm" variant="ghost" className="text-danger" onClick={() => setCancelOpen(true)}><XCircle />Cancelar pedido</Button>
      )}
      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent title={`Cancelar pedido ${code}`}>
          <form className="grid gap-3 p-5" onSubmit={async (e) => { e.preventDefault(); setBusy(true); await run(cancelPurchaseOrder(id, reason), () => setCancelOpen(false)); setBusy(false); }}>
            <p className="text-sm text-muted">As contas a pagar ainda sem pagamento serão canceladas. Pedidos com entrega ou pagamento não podem ser cancelados.</p>
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motivo (obrigatório)" autoFocus aria-label="Motivo" />
            <div className="flex justify-end"><Button type="submit" variant="danger" loading={busy} disabled={reason.trim().length < 3}>Cancelar pedido</Button></div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
