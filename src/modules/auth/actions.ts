"use server";
import { z } from "zod";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";
import { fromZod, type ActionResult } from "@/lib/actions";
import { publicSignupEnabled } from "@/modules/auth/signup-policy";

const emailSchema = z.email("Informe um e-mail válido.").trim().toLowerCase();
const passwordSchema = z.string().min(8, "A senha deve ter ao menos 8 caracteres.");

export async function signIn(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = z.object({ email: emailSchema, password: z.string().min(1, "Informe a senha.") })
    .safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return fromZod(parsed.error);
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { ok: false, error: "E-mail ou senha incorretos, ou e-mail ainda não confirmado." };
  const next = String(form.get("next") ?? "/");
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/");
}

export async function signUp(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  if (!publicSignupEnabled()) return { ok: false, error: "O cadastro público está fechado. Peça um convite ao administrador." };
  const parsed = z.object({
    full_name: z.string().trim().min(2, "Informe seu nome."),
    email: emailSchema,
    password: passwordSchema,
    accept: z.literal("on", { error: "É necessário aceitar a política de privacidade." }),
  }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return fromZod(parsed.error);
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: { data: { full_name: parsed.data.full_name }, emailRedirectTo: `${publicEnv.siteUrl}/auth/callback?next=/onboarding` },
  });
  if (error) return { ok: false, error: error.message.includes("registered") ? "Este e-mail já está cadastrado." : "Não foi possível criar a conta." };
  if (data.session) redirect("/onboarding");
  return { ok: true, message: "Enviamos um link de confirmação para o seu e-mail." };
}

export async function requestPasswordReset(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = emailSchema.safeParse(form.get("email"));
  if (!parsed.success) return { ok: false, error: "Informe um e-mail válido.", fieldErrors: { email: "Informe um e-mail válido." } };
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(parsed.data, { redirectTo: `${publicEnv.siteUrl}/auth/callback?next=/auth/redefinir-senha` });
  // Resposta idêntica exista ou não o e-mail (evita enumeração de contas)
  return { ok: true, message: "Se o e-mail estiver cadastrado, você receberá um link para redefinir a senha." };
}

export async function updatePassword(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = z.object({ password: passwordSchema, confirm: z.string() })
    .refine((d) => d.password === d.confirm, { message: "As senhas não conferem.", path: ["confirm"] })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return fromZod(parsed.error);
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password, data: { must_change_password: false } });
  if (error?.code === "same_password") return { ok: false, error: "Escolha uma senha diferente da atual." };
  if (error?.code === "weak_password") return { ok: false, error: "Senha fraca. Misture letras maiúsculas, minúsculas e números." };
  if (error) return { ok: false, error: "O link expirou. Solicite uma nova redefinição." };
  redirect("/");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
