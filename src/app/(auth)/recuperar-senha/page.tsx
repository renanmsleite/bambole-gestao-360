"use client";
import Link from "next/link";
import { useActionState } from "react";
import { requestPasswordReset } from "@/modules/auth/actions";
import { Field, Input } from "@/components/ui/input";
import { FormMessage, SubmitButton, fieldError } from "@/components/ui/form-bits";

export default function ForgotPasswordPage() {
  const [state, action] = useActionState(requestPasswordReset, null);
  return (
    <div>
      <h1 className="text-[22px] font-bold tracking-tight sm:text-[25px]">Recuperar senha</h1>
      <p className="mt-1 text-sm text-muted">Enviaremos um link de redefinição para o seu e-mail.</p>
      <form action={action} className="mt-8 grid gap-4" noValidate>
        <Field label="E-mail" htmlFor="email" error={fieldError(state, "email")}>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </Field>
        <FormMessage state={state} />
        <SubmitButton className="w-full">Enviar link</SubmitButton>
      </form>
      <Link href="/login" className="mt-6 inline-block text-[13px] text-muted hover:text-foreground">Voltar para o login</Link>
    </div>
  );
}
