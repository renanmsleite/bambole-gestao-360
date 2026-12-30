"use client";
import { useActionState } from "react";
import { createOrganization } from "@/modules/auth/onboarding-action";
import { Field, Input } from "@/components/ui/input";
import { FormMessage, SubmitButton, fieldError } from "@/components/ui/form-bits";
import { BrandLogo } from "@/components/layout/brand";

export function OnboardingForm() {
  const [state, action] = useActionState(createOrganization, null);
  return (
    <div className="w-full max-w-md">
      <BrandLogo className="mb-6" />
      <h1 className="text-[22px] font-bold tracking-tight sm:text-[25px]">Configuração inicial</h1>
      <p className="mt-1 text-sm text-muted">Você será o proprietário. Nenhum dado de exemplo será criado: a Central começa vazia e se preenche com os lançamentos reais.</p>
      <form action={action} className="mt-8 grid gap-4" noValidate>
        <Field label="Nome da empresa" htmlFor="name" error={fieldError(state, "name")}>
          <Input id="name" name="name" defaultValue="Bambolê" required />
        </Field>
        <Field label="Primeira unidade" htmlFor="unit_name" error={fieldError(state, "unit_name")}>
          <Input id="unit_name" name="unit_name" defaultValue="Complexo Terraço" required />
        </Field>
        <Field label="Endereço da unidade" htmlFor="unit_address">
          <Input id="unit_address" name="unit_address" defaultValue="Complexo Terraço – Av. Clotilde Verri, 423, Nova Jaboticabal - Piso Térreo" />
        </Field>
        <label className="flex items-start gap-2 text-[13px] text-muted">
          <input type="checkbox" name="seed_brands" defaultChecked className="mt-0.5" />
          <span>Cadastrar as 14 marcas da Bambolê (Mini&amp;Co, Milon, Pulla Bulla, Kyly…)</span>
        </label>
        <FormMessage state={state} />
        <SubmitButton className="w-full">Criar empresa e entrar</SubmitButton>
      </form>
    </div>
  );
}
