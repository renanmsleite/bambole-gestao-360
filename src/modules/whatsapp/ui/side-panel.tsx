"use client";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { LOST_REASONS, STAGES } from "@/lib/whatsapp";
import { linkSale, toggleLabel, updateConversation } from "@/modules/whatsapp/actions";
import { useWaRun } from "@/modules/whatsapp/ui/form";

type Conv = { id: string; stage: string; status: string; assigned_user_id: string | null; interest: string | null; estimated_value: number | null; next_contact_on: string | null; lost_reason: string | null; lost_notes: string | null; sale_id: string | null };

export function StageControl({ conv, canEdit }: { conv: Conv; canEdit: boolean }) {
  const run = useWaRun();
  const [lost, setLost] = React.useState(false);
  const [reason, setReason] = React.useState("preco");
  const [notes, setNotes] = React.useState("");
  return (<>
    <Field label="Etapa do funil" htmlFor="wa-stage"><NativeSelect id="wa-stage" disabled={!canEdit} value={conv.stage} onChange={(e) => { const v = e.target.value; if (v === "venda_perdida") setLost(true); else run(updateConversation(conv.id, { stage: v })); }}>
      {STAGES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect></Field>
    {conv.stage === "venda_perdida" && conv.lost_reason && <p className="text-[12px] text-danger">Motivo: {LOST_REASONS[conv.lost_reason]}{conv.lost_notes ? ` · ${conv.lost_notes}` : ""}</p>}
    <Dialog open={lost} onOpenChange={setLost}>{lost && <DialogContent title="Por que a venda foi perdida?">
      <div className="grid gap-3 p-5">
        <Field label="Motivo" htmlFor="wa-lr"><NativeSelect id="wa-lr" value={reason} onChange={(e) => setReason(e.target.value)}>{Object.entries(LOST_REASONS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect></Field>
        <Field label="Detalhe (opcional)" htmlFor="wa-ln"><Textarea id="wa-ln" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ex.: queria tamanho 10 da Milon" /></Field>
        <p className="text-[12px] text-muted">Os motivos alimentam o painel e mostram onde ajustar estoque, preço ou atendimento.</p>
        <div className="flex justify-end"><Button onClick={async () => { const r = await run(updateConversation(conv.id, { stage: "venda_perdida", lost_reason: reason, lost_notes: notes })); if (r.ok) setLost(false); }}>Registrar perda</Button></div>
      </div></DialogContent>}</Dialog>
  </>);
}

export function AssignControl({ conv, agents, canEdit }: { conv: Conv; agents: { user_id: string; name: string }[]; canEdit: boolean }) {
  const run = useWaRun();
  return <Field label="Responsável" htmlFor="wa-assign"><NativeSelect id="wa-assign" disabled={!canEdit} value={conv.assigned_user_id ?? ""} onChange={(e) => run(updateConversation(conv.id, { assigned_user_id: e.target.value }))}>
    <option value="">Sem responsável</option>{agents.map((a) => <option key={a.user_id} value={a.user_id}>{a.name}</option>)}</NativeSelect></Field>;
}

export function OpportunityForm({ conv, canEdit }: { conv: Conv; canEdit: boolean }) {
  const run = useWaRun();
  const [busy, setBusy] = React.useState(false);
  return (
    <form className="grid gap-2" onSubmit={async (e) => { e.preventDefault(); setBusy(true); await run(updateConversation(conv.id, Object.fromEntries(new FormData(e.currentTarget)))); setBusy(false); }}>
      <fieldset disabled={!canEdit} className="grid gap-2">
        <Field label="Interesse / necessidade" htmlFor="wa-int"><Textarea id="wa-int" name="interest" rows={2} defaultValue={conv.interest ?? ""} placeholder="Ocasião, tamanho, marca, faixa de preço" /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Valor estimado (R$)" htmlFor="wa-val"><Input id="wa-val" name="estimated_value" inputMode="decimal" defaultValue={conv.estimated_value === null ? "" : String(conv.estimated_value).replace(".", ",")} /></Field>
          <Field label="Retomar em" htmlFor="wa-next"><Input id="wa-next" name="next_contact_on" type="date" defaultValue={conv.next_contact_on ?? ""} /></Field>
        </div>
      </fieldset>
      {canEdit && <div className="flex justify-end"><Button size="sm" type="submit" loading={busy}>Salvar oportunidade</Button></div>}
    </form>
  );
}

export function LabelsControl({ convId, all, applied, canEdit }: { convId: string; all: { id: string; name: string }[]; applied: string[]; canEdit: boolean }) {
  const run = useWaRun();
  if (!all.length) return <p className="text-[12px] text-muted">Crie etiquetas em Respostas e etiquetas.</p>;
  return <div className="flex flex-wrap gap-1">{all.map((l) => { const on = applied.includes(l.id); return (
    <button key={l.id} disabled={!canEdit} onClick={() => run(toggleLabel(convId, l.id, !on))} className={`rounded-full border px-2.5 py-0.5 text-[12px] ${on ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{l.name}</button>); })}</div>;
}

export function SaleLink({ convId, sales, current }: { convId: string; sales: { id: string; label: string }[]; current: string | null }) {
  const run = useWaRun();
  const [v, setV] = React.useState("");
  if (current) return <p className="text-[12px] text-success">Venda vinculada a este atendimento.</p>;
  if (!sales.length) return <p className="text-[12px] text-muted">Registre a venda no Comercial com o cliente para vinculá-la aqui.</p>;
  return <div className="flex gap-2"><NativeSelect aria-label="Venda" className="h-8" value={v} onChange={(e) => setV(e.target.value)}><option value="">Vincular venda recente…</option>{sales.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</NativeSelect>
    <Button size="sm" variant="outline" disabled={!v} onClick={() => run(linkSale(convId, v))}>Vincular</Button></div>;
}

export function CloseButton({ conv, canEdit }: { conv: Conv; canEdit: boolean }) {
  const run = useWaRun();
  if (!canEdit) return null;
  return conv.status === "aberto"
    ? <Button size="sm" variant="outline" onClick={() => { if (!["venda_concluida", "venda_perdida", "pos_venda"].includes(conv.stage)) toast.message("Dica: registre o resultado (venda concluída ou perdida) antes de encerrar."); run(updateConversation(conv.id, { status: "encerrado" })); }}>Encerrar atendimento</Button>
    : <Button size="sm" variant="outline" onClick={() => run(updateConversation(conv.id, { status: "aberto" }))}>Reabrir</Button>;
}
