"use client";
import * as React from "react";
import { toast } from "sonner";
import { MessageCircle, Sparkles, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, NativeSelect, Textarea } from "@/components/ui/input";
import { contactAllowed, defaultMessage, TASK_KINDS, waLink } from "@/lib/crm";
import { finishTask, logInteraction } from "@/modules/crm/actions";
import { useCrmRun } from "@/modules/crm/ui/form";

type Product = { nome: string; tamanho?: string | null; preco?: number | null; sku?: string | null };
export type ContactTarget = { id: string; name: string; phone: string | null; consent: Record<string, { granted: boolean }> | null };

/**
 * Prepara o contato: texto-base ou sugestão da IA, edição livre e abertura do WhatsApp da própria vendedora.
 * Nada é enviado pela plataforma. Depois do envio, a pessoa registra o resultado.
 */
export function ContactButton({ customer, kind, products = [], taskId, store, aiEnabled, size = "sm", label }: {
  customer: ContactTarget; kind: string; products?: Product[]; taskId?: string; store: string; aiEnabled: boolean; size?: "sm" | "default"; label?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const allowed = contactAllowed(kind, customer.consent);
  return (<>
    <Button size={size} variant={allowed.ok ? "outline" : "ghost"} onClick={() => setOpen(true)} title={allowed.ok ? undefined : allowed.reason}>
      <MessageCircle />{label ?? "Preparar contato"}</Button>
    <Dialog open={open} onOpenChange={setOpen}>
      {open && <DialogContent title={`${TASK_KINDS[kind] ?? "Contato"} · ${customer.name}`} className="max-w-xl">
        <ContactBody customer={customer} kind={kind} products={products} taskId={taskId} store={store} aiEnabled={aiEnabled} onDone={() => setOpen(false)} />
      </DialogContent>}
    </Dialog>
  </>);
}

function ContactBody({ customer, kind, products, taskId, store, aiEnabled, onDone }: { customer: ContactTarget; kind: string; products: Product[]; taskId?: string; store: string; aiEnabled: boolean; onDone: () => void }) {
  const run = useCrmRun();
  const [text, setText] = React.useState(() => defaultMessage(kind, customer.name, store, products));
  const [busy, setBusy] = React.useState(false);
  const [opened, setOpened] = React.useState(false);
  const [outcome, setOutcome] = React.useState("respondeu");
  const allowed = contactAllowed(kind, customer.consent);
  const link = allowed.ok ? waLink(customer.phone, text) : null;
  const finish = async (status: "feita" | "sem_resposta") => {
    setBusy(true);
    const r = taskId ? await run(finishTask({ id: taskId, status, result: text.slice(0, 900), outcome: status === "feita" ? outcome : undefined }))
      : await run(logInteraction({ customer_id: customer.id, channel: "whatsapp", kind: ["agradecimento", "satisfacao"].includes(kind) ? "pos_venda" : kind === "relacionamento" ? "relacionamento" : "oferta",
          summary: text.slice(0, 1900), outcome: status === "sem_resposta" ? "sem_resposta" : outcome }));
    setBusy(false);
    if (r.ok) onDone();
  };
  return (
    <div className="grid gap-4 p-5">
      {!allowed.ok && <p className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-[13px]">{allowed.reason} Registre o consentimento na ficha antes de oferecer produtos.</p>}
      {allowed.ok && !customer.phone && <p className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-[13px]">Cliente sem WhatsApp cadastrado.</p>}
      <Field label="Mensagem (edite à vontade antes de enviar)" htmlFor="crm-msg">
        <Textarea id="crm-msg" rows={8} value={text} onChange={(e) => setText(e.target.value)} />
      </Field>
      <div className="flex flex-wrap items-center gap-2">
        {aiEnabled && <Button size="sm" variant="outline" loading={busy && !opened} disabled={!allowed.ok} onClick={async () => {
          setBusy(true);
          const r = await fetch("/api/crm/approach", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ customer_id: customer.id, kind, products }) });
          const j = await r.json().catch(() => ({}));
          setBusy(false);
          if (r.ok && j.message) setText(j.message); else toast.error(j.error ?? "A IA não respondeu.");
        }}><Sparkles />Sugerir com IA</Button>}
        {link ? <a href={link} target="_blank" rel="noopener noreferrer" onClick={() => setOpened(true)}
          className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-[13px] font-medium text-primary-foreground hover:opacity-90"><MessageCircle className="size-4" />Abrir no WhatsApp</a>
          : <Button size="sm" disabled>Abrir no WhatsApp</Button>}
        <span className="text-[11px] text-muted">Abre a conversa no seu WhatsApp com o texto pronto; você confere e envia.</span>
      </div>
      <div className="grid gap-2 border-t border-border pt-4">
        <p className="text-[12px] font-medium text-muted">Depois do contato, registre o resultado</p>
        <div className="flex flex-wrap items-center gap-2">
          <NativeSelect aria-label="Resultado" className="w-48" value={outcome} onChange={(e) => setOutcome(e.target.value)}>
            <option value="respondeu">Respondeu</option><option value="comprou">Comprou</option><option value="agendou">Agendou visita</option><option value="nao_quer_contato">Não quer contato</option>
          </NativeSelect>
          <Button size="sm" loading={busy && opened} onClick={() => finish("feita")}><Check />Contato feito</Button>
          <Button size="sm" variant="outline" onClick={() => finish("sem_resposta")}><X />Sem resposta</Button>
        </div>
        {outcome === "nao_quer_contato" && <p className="text-[12px] text-muted">Será registrada a recusa de ofertas por WhatsApp; ofertas futuras ficam bloqueadas para este cliente.</p>}
      </div>
    </div>
  );
}
