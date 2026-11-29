"use client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { SubmitButton, fieldError } from "@/components/ui/form-bits";
import { updateOrganization, updateOperationalSettings } from "@/modules/configuracoes/actions";
import { ActionForm } from "./action-form";

type Org = Record<string, unknown> & { working_weekdays: number[] };
const v = (x: unknown) => (x === null || x === undefined ? "" : String(x));
const WEEKDAYS = [[1, "Seg"], [2, "Ter"], [3, "Qua"], [4, "Qui"], [5, "Sex"], [6, "Sáb"], [7, "Dom"]] as const;

export function OrgForm({ org, editable }: { org: Org; editable: boolean }) {
  return (
    <Card>
      <CardHeader><div><CardTitle>Dados da empresa</CardTitle><CardDescription>Identificação usada em documentos e relatórios.</CardDescription></div></CardHeader>
      <CardContent>
        <ActionForm action={updateOrganization} className="grid gap-4">
          {(st) => (<fieldset disabled={!editable} className="grid gap-4 sm:grid-cols-2">
            <Field label="Nome fantasia" htmlFor="name" error={fieldError(st, "name")}><Input id="name" name="name" defaultValue={v(org.name)} /></Field>
            <Field label="Razão social" htmlFor="legal_name"><Input id="legal_name" name="legal_name" defaultValue={v(org.legal_name)} /></Field>
            <Field label="CNPJ" htmlFor="cnpj" error={fieldError(st, "cnpj")}><Input id="cnpj" name="cnpj" inputMode="numeric" defaultValue={v(org.cnpj)} placeholder="00.000.000/0000-00" /></Field>
            <Field label="Telefone" htmlFor="phone"><Input id="phone" name="phone" defaultValue={v(org.phone)} /></Field>
            <Field label="E-mail" htmlFor="email" error={fieldError(st, "email")}><Input id="email" name="email" type="email" defaultValue={v(org.email)} /></Field>
            <Field label="Instagram" htmlFor="instagram"><Input id="instagram" name="instagram" defaultValue={v(org.instagram)} placeholder="@voudebambole" /></Field>
            <Field label="Site" htmlFor="website"><Input id="website" name="website" defaultValue={v(org.website)} placeholder="voudebambole.com.br" /></Field>
            <Field label="Slogan" htmlFor="slogan"><Input id="slogan" name="slogan" defaultValue={v(org.slogan)} /></Field>
            <Field label="Endereço" htmlFor="address" className="sm:col-span-2"><Input id="address" name="address" defaultValue={v(org.address)} /></Field>
            {editable && <div className="sm:col-span-2"><SubmitButton>Salvar dados</SubmitButton></div>}
          </fieldset>)}
        </ActionForm>
      </CardContent>
    </Card>
  );
}

export function OpsForm({ org, editable }: { org: Org; editable: boolean }) {
  return (
    <Card>
      <CardHeader><div><CardTitle>Parâmetros operacionais</CardTitle><CardDescription>Afetam diretamente os cálculos da Central.</CardDescription></div></CardHeader>
      <CardContent>
        <ActionForm action={updateOperationalSettings} className="grid gap-4">
          {(st) => (<fieldset disabled={!editable} className="grid gap-5">
            <Field label="Dias de funcionamento" error={fieldError(st, "working_weekdays")} hint="Usados para calcular a meta diária necessária e o ritmo da meta.">
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAYS.map(([n, l]) => (
                  <label key={n} className="cursor-pointer">
                    <input type="checkbox" name="working_weekdays" value={n} defaultChecked={org.working_weekdays.includes(n)} className="peer sr-only" />
                    <span className="inline-flex h-8 min-w-11 items-center justify-center rounded-md border border-border-strong px-2 text-[13px] peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-ring">{l}</span>
                  </label>
                ))}
              </div>
            </Field>
            <Field label="Cliente ativo = comprou nos últimos (dias)" htmlFor="active_customer_days" error={fieldError(st, "active_customer_days")}>
              <Input id="active_customer_days" name="active_customer_days" type="number" min={7} max={730} defaultValue={v(org.active_customer_days)} className="max-w-32" />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Taxa do débito (%)" htmlFor="card_fee_debit_pct" error={fieldError(st, "card_fee_debit_pct")}><Input id="card_fee_debit_pct" name="card_fee_debit_pct" inputMode="decimal" defaultValue={v(org.card_fee_debit_pct).replace(".", ",")} /></Field>
              <Field label="Recebimento do débito (dias)" htmlFor="card_debit_days"><Input id="card_debit_days" name="card_debit_days" type="number" min={0} defaultValue={v(org.card_debit_days)} /></Field>
              <Field label="Taxa do crédito (%)" htmlFor="card_fee_credit_pct" error={fieldError(st, "card_fee_credit_pct")}><Input id="card_fee_credit_pct" name="card_fee_credit_pct" inputMode="decimal" defaultValue={v(org.card_fee_credit_pct).replace(".", ",")} /></Field>
              <Field label="Recebimento do crédito (dias por parcela)" htmlFor="card_credit_days"><Input id="card_credit_days" name="card_credit_days" type="number" min={0} defaultValue={v(org.card_credit_days)} /></Field>
            </div>
            <p className="text-[12px] text-muted">As taxas valem para vendas registradas a partir da alteração. Use a taxa média efetiva da sua maquininha.</p>
            {editable && <div><SubmitButton>Salvar parâmetros</SubmitButton></div>}
          </fieldset>)}
        </ActionForm>
      </CardContent>
    </Card>
  );
}
