"use client";
import Link from "next/link";
import { useActionState } from "react";
import { signIn } from "@/modules/auth/actions";
import { Field, Input } from "@/components/ui/input";
import { FormMessage, SubmitButton, fieldError } from "@/components/ui/form-bits";
import { BrandLogo } from "@/components/layout/brand";

export function LoginForm({ next, linkError }: { next: string; linkError: boolean }) {
  const [state, action] = useActionState(signIn, linkError ? { ok: false as const, error: "Link inválido ou expirado." } : null);
  return (
    <div>
      <BrandLogo className="mb-6 w-44 lg:hidden" />
      <h1 className="text-[22px] font-bold tracking-tight sm:text-[25px]">Entrar</h1>
      <p className="mt-1 text-sm text-muted">Acesse a central da Bambolê.</p>
      <form action={action} className="mt-8 grid gap-4" noValidate>
        <input type="hidden" name="next" value={next} />
        <Field label="E-mail" htmlFor="email" error={fieldError(state, "email")}>
          <Input id="email" name="email" type="email" autoComplete="email" required autoFocus />
        </Field>
        <Field label="Senha" htmlFor="password" error={fieldError(state, "password")}>
          <Input id="password" name="password" type="password" autoComplete="current-password" required />
        </Field>
        <FormMessage state={state} />
        <SubmitButton className="w-full">Entrar</SubmitButton>
      </form>
      <div className="mt-6 flex justify-between text-[13px]">
        <Link href="/recuperar-senha" className="text-muted hover:text-foreground">Esqueci minha senha</Link>
        <Link href="/cadastro" className="font-medium hover:underline">Criar conta</Link>
      </div>
    </div>
  );
}
