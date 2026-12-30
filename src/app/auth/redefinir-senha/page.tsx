"use client";
import { useActionState } from "react";
import { updatePassword } from "@/modules/auth/actions";
import { Field, Input } from "@/components/ui/input";
import { FormMessage, SubmitButton, fieldError } from "@/components/ui/form-bits";
import { BrandLogo } from "@/components/layout/brand";

export default function ResetPasswordPage() {
  const [state, action] = useActionState(updatePassword, null);
  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <BrandLogo className="mb-6" />
        <h1 className="text-[22px] font-bold tracking-tight sm:text-[25px]">Definir nova senha</h1>
        <form action={action} className="mt-8 grid gap-4" noValidate>
          <Field label="Nova senha" htmlFor="password" error={fieldError(state, "password")}>
            <Input id="password" name="password" type="password" autoComplete="new-password" required />
          </Field>
          <Field label="Confirmar senha" htmlFor="confirm" error={fieldError(state, "confirm")}>
            <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
          </Field>
          <FormMessage state={state} />
          <SubmitButton className="w-full">Salvar senha</SubmitButton>
        </form>
      </div>
    </main>
  );
}
