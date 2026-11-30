"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Send, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/ui/confirm";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { removeMk, setMkStatus, type MkEntity } from "@/modules/marketing/actions";

type StatusEntity = Parameters<typeof setMkStatus>[0];

export function useMkRun() {
  const router = useRouter();
  return async (p: Promise<{ ok: boolean; message?: string; error?: string }>) => { const r = await p; if (r.ok) { toast.success(r.message ?? "Feito."); router.refresh(); } else toast.error(r.error ?? "Erro."); return r; };
}

/** Fluxo de aprovação: enviar para aprovação → aprovar/reprovar → marcar publicado/enviado (manual). */
export function ApprovalButtons({ entity, id, status, canEdit, canApprove, review = "em_aprovacao", draft = "rascunho", finalStatus, finalLabel }: {
  entity: StatusEntity; id: string; status: string; canEdit: boolean; canApprove: boolean; review?: string; draft?: string; finalStatus?: "publicado" | "enviado"; finalLabel?: string;
}) {
  const run = useMkRun();
  const [finalOpen, setFinalOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  return (
    <div className="flex flex-wrap items-center gap-1">
      {canEdit && [draft, "reprovado", "ideia", "producao"].includes(status) && status !== review && (
        <Button size="sm" variant="outline" onClick={() => run(setMkStatus(entity, id, review))}>Enviar para aprovação</Button>)}
      {canApprove && status === review && (<>
        <Button size="sm" onClick={() => run(setMkStatus(entity, id, "aprovado"))}><Check />Aprovar</Button>
        <Button size="sm" variant="outline" onClick={() => run(setMkStatus(entity, id, "reprovado"))}><X />Reprovar</Button>
      </>)}
      {canEdit && finalStatus && status === "aprovado" && (<>
        <Button size="sm" variant="outline" onClick={() => setFinalOpen(true)}><Send />{finalLabel ?? "Marcar como publicado"}</Button>
        <Dialog open={finalOpen} onOpenChange={setFinalOpen}>
          <DialogContent title={finalLabel ?? "Marcar como publicado"}>
            <form className="grid gap-4 p-5" onSubmit={async (e) => {
              e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
              setBusy(true); const r = await run(setMkStatus(entity, id, finalStatus, f)); setBusy(false); if (r.ok) setFinalOpen(false);
            }}>
              <p className="text-sm text-muted">A plataforma não publica nem envia nada sozinha. Registre aqui depois de publicar/enviar pelo aplicativo.</p>
              {finalStatus === "publicado" ? <Field label="Link da publicação (opcional)" htmlFor="pub-url"><Input id="pub-url" name="published_url" placeholder="https://instagram.com/p/…" /></Field> : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Membros no grupo no envio" htmlFor="v-m"><Input id="v-m" name="members_at_send" inputMode="numeric" /></Field>
                  <Field label="Cliques no link" htmlFor="v-c"><Input id="v-c" name="clicks" inputMode="numeric" /></Field>
                  <Field label="Respostas" htmlFor="v-r"><Input id="v-r" name="replies" inputMode="numeric" /></Field>
                  <Field label="Pedidos gerados" htmlFor="v-o"><Input id="v-o" name="orders" inputMode="numeric" /></Field>
                  <Field label="Receita atribuída (R$)" htmlFor="v-rev" className="sm:col-span-2"><Input id="v-rev" name="revenue" inputMode="decimal" /></Field>
                </div>)}
              <div className="flex justify-end"><Button type="submit" loading={busy}>Confirmar</Button></div>
            </form>
          </DialogContent>
        </Dialog>
      </>)}
    </div>
  );
}

export function DeleteButton({ entity, id, label = "registro" }: { entity: MkEntity; id: string; label?: string }) {
  const run = useMkRun();
  return <ConfirmAction danger title={`Excluir ${label}?`} description="Esta ação não pode ser desfeita." confirmLabel="Excluir"
    trigger={<Button variant="ghost" size="icon" className="size-8" aria-label={`Excluir ${label}`}><Trash2 /></Button>} onConfirm={async () => { await run(removeMk(entity, id)); }} />;
}
