import Link from "next/link";
import { publicSignupEnabled } from "@/modules/auth/signup-policy";
import { SignUpForm } from "./signup-form";

export default function SignUpPage() {
  if (!publicSignupEnabled()) {
    return (
      <div>
        <h1 className="text-[22px] font-bold tracking-tight sm:text-[25px]">Cadastro fechado</h1>
        <p className="mt-2 text-sm text-muted">
          O acesso a esta plataforma é feito por convite. Peça ao administrador da empresa para enviar o seu convite.
        </p>
        <Link href="/login" className="mt-6 inline-block text-sm font-medium hover:underline">Voltar para o login</Link>
      </div>
    );
  }
  return <SignUpForm />;
}
