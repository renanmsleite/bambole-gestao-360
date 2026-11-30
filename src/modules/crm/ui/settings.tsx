"use client";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { saveCrmSettings } from "@/modules/crm/actions";
import { useCrmRun } from "@/modules/crm/ui/form";

export function CrmSettingsForm({ values, canEdit }: { values: Record<string, unknown>; canEdit: boolean }) {
  const run = useCrmRun();
  const [auto, setAuto] = React.useState(values.crm_auto_post_sale !== false);
  const [busy, setBusy] = React.useState(false);
  const v = (k: string, d: string) => (values[k] === null || values[k] === undefined ? d : String(values[k]).replace(".", ","));
  return (
    <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); const f: Record<string, unknown> = Object.fromEntries(new FormData(e.currentTarget)); f.crm_auto_post_sale = auto; setBusy(true); await run(saveCrmSettings(f)); setBusy(false); }}>
      <fieldset disabled={!canEdit} className="grid gap-4 sm:grid-cols-3">
        <Field label="Cliente novo: primeira compra há até (dias)" htmlFor="cs-new"><Input id="cs-new" name="crm_new_days" defaultValue={v("crm_new_days", "30")} inputMode="numeric" /></Field>
        <Field label="VIP: gasto mínimo em 12 meses (R$)" htmlFor="cs-vip"><Input id="cs-vip" name="crm_vip_min_spent" defaultValue={v("crm_vip_min_spent", "2000")} inputMode="decimal" /></Field>
        <Field label="Recorrente: compras em 12 meses" htmlFor="cs-rec"><Input id="cs-rec" name="crm_recurrent_min_orders" defaultValue={v("crm_recurrent_min_orders", "3")} inputMode="numeric" /></Field>
        <label className="flex items-center gap-2 text-sm sm:col-span-3"><Switch checked={auto} onCheckedChange={setAuto} aria-label="Pós-venda automático" />Criar tarefas de pós-venda automaticamente em cada venda com cliente</label>
        <Field label="Agradecimento: dias após a compra" htmlFor="cs-thx"><Input id="cs-thx" name="crm_thanks_days" defaultValue={v("crm_thanks_days", "0")} inputMode="numeric" /></Field>
        <Field label="Satisfação: dias após a compra" htmlFor="cs-sat"><Input id="cs-sat" name="crm_satisfaction_days" defaultValue={v("crm_satisfaction_days", "7")} inputMode="numeric" /></Field>
      </fieldset>
      {canEdit ? <div className="flex justify-end"><Button type="submit" loading={busy}>Salvar</Button></div> : <p className="text-[12px] text-muted">Somente proprietários e administradores alteram as regras.</p>}
    </form>
  );
}
