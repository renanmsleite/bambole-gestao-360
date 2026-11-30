"use client";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { saveWaSettings, setSellerAvailable } from "@/modules/whatsapp/actions";
import { useWaRun } from "@/modules/whatsapp/ui/form";

export function WaSettingsForm({ values, canEdit }: { values: Record<string, unknown>; canEdit: boolean }) {
  const run = useWaRun();
  const [busy, setBusy] = React.useState(false);
  const v = (k: string, d = "") => (values[k] === null || values[k] === undefined ? d : String(values[k]));
  return (
    <form className="grid gap-3" onSubmit={async (e) => { e.preventDefault(); setBusy(true); await run(saveWaSettings(Object.fromEntries(new FormData(e.currentTarget)))); setBusy(false); }}>
      <fieldset disabled={!canEdit} className="grid gap-3 sm:grid-cols-2">
        <Field label="Distribuição de novos atendimentos" htmlFor="ws-mode" className="sm:col-span-2"><NativeSelect id="ws-mode" name="wa_assignment_mode" defaultValue={v("wa_assignment_mode", "manual")}>
          <option value="manual">Manual (quem atende assume)</option><option value="menor_carga">Automática: vendedor(a) disponível com menos atendimentos abertos</option></NativeSelect></Field>
        <Field label="Meta da 1ª resposta (minutos)" htmlFor="ws-target"><Input id="ws-target" name="wa_response_target_min" inputMode="numeric" defaultValue={v("wa_response_target_min", "15")} /></Field>
        <Field label="Oportunidade parada após (dias)" htmlFor="ws-rec"><Input id="ws-rec" name="wa_recovery_days" inputMode="numeric" defaultValue={v("wa_recovery_days", "2")} /></Field>
        <Field label="Nome da empresa no WhatsApp" htmlFor="ws-bn"><Input id="ws-bn" name="business_name" defaultValue={v("business_name")} /></Field>
        <Field label="Número exibido" htmlFor="ws-ph"><Input id="ws-ph" name="display_phone" defaultValue={v("display_phone")} /></Field>
        <Field label="Phone Number ID (público, sem segredo)" htmlFor="ws-pid"><Input id="ws-pid" name="phone_number_id" defaultValue={v("phone_number_id")} /></Field>
        <Field label="WABA ID (público, sem segredo)" htmlFor="ws-waba"><Input id="ws-waba" name="waba_id" defaultValue={v("waba_id")} /></Field>
      </fieldset>
      <p className="text-[12px] text-muted">Token de acesso, App Secret e token de verificação nunca são digitados aqui: ficam apenas nas variáveis de ambiente do servidor.</p>
      {canEdit && <div className="flex justify-end"><Button type="submit" loading={busy}>Salvar</Button></div>}
    </form>
  );
}
export function AgentToggle({ id, on, disabled }: { id: string; on: boolean; disabled: boolean }) {
  const run = useWaRun();
  return <Switch checked={on} disabled={disabled} onCheckedChange={(v) => run(setSellerAvailable(id, v))} aria-label="Disponível" />;
}
