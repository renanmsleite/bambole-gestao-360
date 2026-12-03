"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Pencil, ShieldCheck, Baby, MessageSquarePlus, CalendarPlus, UserX, Trash2, Gift } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/ui/confirm";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { todayISO } from "@/lib/format";
import { anonymizeCustomer, finishTask, redeemLoyalty, removeChild } from "@/modules/crm/actions";
import { CrmFormButton, useCrmRun } from "@/modules/crm/ui/form";
import { childFields, consentFields, customerFields, interactionFields, taskFields } from "@/modules/crm/ui/fields";

type Opts = { brands: { id: string; name: string }[]; channels: { id: string; name: string }[]; sellers: { id: string; name: string }[]; categories: string[] };

export function CustomerActions({ customer, options, perms }: { customer: Record<string, unknown> & { id: string }; options: Opts; perms: { edit: boolean; create: boolean; del: boolean } }) {
  const router = useRouter();
  const run = useCrmRun();
  const d = { customer_id: customer.id };
  return (
    <div className="flex flex-wrap gap-2">
      {perms.edit && <CrmFormButton action="customer" title="Editar cliente" fields={customerFields(options)} row={customer} trigger={<Button size="sm" variant="outline"><Pencil />Editar</Button>} />}
      {perms.create && <>
        <CrmFormButton action="interaction" title="Registrar atendimento" fields={interactionFields(options.sellers)} defaults={{ ...d, channel: "loja" }} trigger={<Button size="sm" variant="outline"><MessageSquarePlus />Atendimento</Button>} />
        <CrmFormButton action="task" title="Agendar contato" fields={taskFields(options.sellers)} defaults={{ ...d, kind: "relacionamento", due_date: todayISO() }} trigger={<Button size="sm" variant="outline"><CalendarPlus />Agendar contato</Button>} />
        <CrmFormButton action="consent" title="Registrar consentimento ou recusa" columns={2} fields={consentFields} defaults={{ ...d, channel: "whatsapp", purpose: "marketing", source: "loja", granted: true }}
          trigger={<Button size="sm" variant="outline"><ShieldCheck />Consentimento</Button>} />
        <CrmFormButton action="child" title="Informação da criança (opcional)" columns={2} fields={childFields} defaults={d} trigger={<Button size="sm" variant="outline"><Baby />Criança</Button>}
          note={<p className="text-[12px] text-muted">Registre só o necessário para sugerir tamanho e lembrar o aniversário. Nunca nome completo, documento, foto, escola ou dia de nascimento.</p>} />
      </>}
      {perms.del && <ConfirmAction danger title="Anonimizar cliente?" confirmLabel="Anonimizar"
        description="Remove nome, contatos, preferências, observações, dados de crianças e resumos de atendimento. As vendas continuam no histórico sem identificação. Não pode ser desfeito."
        onConfirm={async () => { const r = await run(anonymizeCustomer(customer.id)); if (r.ok) router.push("/clientes/lista"); }}
        trigger={<Button size="sm" variant="ghost"><UserX />Anonimizar (LGPD)</Button>} />}
    </div>
  );
}

export function RemoveChildButton({ id }: { id: string }) {
  const run = useCrmRun();
  return <ConfirmAction danger title="Excluir informação da criança?" description="O registro é apagado definitivamente." confirmLabel="Excluir" onConfirm={() => run(removeChild(id)).then(() => undefined)}
    trigger={<Button size="sm" variant="ghost" aria-label="Excluir"><Trash2 /></Button>} />;
}

export function TaskQuickActions({ id }: { id: string }) {
  const run = useCrmRun();
  return <Button size="sm" variant="ghost" onClick={() => run(finishTask({ id, status: "cancelada" }))}>Cancelar</Button>;
}

export function RedeemButton({ customerId, coupons, balance }: { customerId: string; coupons: { id: string; code: string }[]; balance: { pontos: number; cashback: number } }) {
  const run = useCrmRun();
  const [open, setOpen] = React.useState(false);
  const [kind, setKind] = React.useState("pontos_resgate");
  const [busy, setBusy] = React.useState(false);
  return (<>
    <Button size="sm" variant="outline" onClick={() => setOpen(true)}><Gift />Registrar uso</Button>
    <Dialog open={open} onOpenChange={setOpen}>{open && <DialogContent title="Registrar uso de benefício">
      <form className="grid gap-4 p-5" onSubmit={async (e) => {
        e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
        setBusy(true); const r = await run(redeemLoyalty({ ...f, customer_id: customerId, kind })); setBusy(false); if (r.ok) setOpen(false);
      }}>
        <Field label="Benefício" htmlFor="rd-kind"><NativeSelect id="rd-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="pontos_resgate">Pontos (saldo {balance.pontos})</option>
          {coupons.length > 0 && <option value="cupom_uso">Cupom</option>}</NativeSelect></Field>
        {kind === "cupom_uso" ? <Field label="Cupom" htmlFor="rd-c"><NativeSelect id="rd-c" name="coupon_id">{coupons.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</NativeSelect></Field>
          : <Field label={kind === "pontos_resgate" ? "Pontos" : "Valor (R$)"} htmlFor="rd-v"><Input id="rd-v" name="value" inputMode="decimal" /></Field>}
        <Field label="Observação" htmlFor="rd-n"><Input id="rd-n" name="notes" placeholder="Ex.: venda 1234" /></Field>
        <p className="text-[12px] text-muted">Registra o uso e abate o saldo. O desconto em si é dado na venda. Cashback (saldo R$ {String(balance.cashback).replace(".", ",")}) é usado direto no registro da venda, em Comercial.</p>
        <div className="flex justify-end"><Button type="submit" loading={busy}>Registrar</Button></div>
      </form></DialogContent>}</Dialog>
  </>);
}
