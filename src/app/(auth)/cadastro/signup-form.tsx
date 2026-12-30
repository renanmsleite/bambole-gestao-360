"use client";
import Link from "next/link";
import { useActionState } from "react";
import { signUp } from "@/modules/auth/actions";
import { Field, Input } from "@/components/ui/input";
import { FormMessage, SubmitButton, fieldError } from "@/components/ui/form-bits";

export function SignUpForm() {
  const [state, action] = useActionState(signUp, null);
  return (
    <div>
      <h1 className="text-[22px] font-bold tracking-tight sm:text-[25px]">Criar conta</h1>
      <p className="mt-1 text-sm text-muted">Use para o primeiro acesso do proprietário. Colaboradores entram por convite.</p>
      <form action={action} className="mt-8 grid gap-4" noValidate>
        <Field label="Nome completo" htmlFor="full_name" error={fieldError(state, "full_name")}>
          <Input id="full_name" name="full_name" autoComplete="name" required />
        </Field>
        <Field label="E-mail" htmlFor="email" error={fieldError(state, "email")}>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </Field>
        <Field label="Senha" htmlFor="password" error={fieldError(state, "password")} hint="Mínimo de 8 caracteres.">
          <Input id="password" name="password" type="password" autoComplete="new-password" required />
        </Field>
        <label className="flex items-start gap-2 text-[13px] text-muted">
          <input type="checkbox" name="accept" className="mt-0.5 accent-[var(--primary)]" />
          <span>Li e aceito o tratamento dos meus dados para acesso à plataforma, conforme a LGPD.</span>
        </label>
        {fieldError(state, "accept") && <p className="text-xs text-danger">{fieldError(state, "accept")}</p>}
        <FormMessage state={state} />
        <SubmitButton className="w-full">Criar conta</SubmitButton>
      </form>
      <p className="mt-6 text-[13px] text-muted">Já tem acesso? <Link href="/login" className="font-medium text-foreground hover:underline">Entrar</Link></p>
    </div>
  );
}
