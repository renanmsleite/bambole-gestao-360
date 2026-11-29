"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSession } from "@/lib/session";
import { fromDbError, fromZod, type ActionResult } from "@/lib/actions";
import { goalSchema } from "@/lib/schemas";
import { parseBRL } from "@/lib/format";
import { publicEnv } from "@/lib/env";
import { ROLES, ACTIONS } from "@/lib/permissions";

const done = (msg: string, path = "/configuracoes"): ActionResult => { revalidatePath(path, "layout"); return { ok: true, message: msg }; };
const optText = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);

// ------------------------------------------------------------------ Empresa
export async function updateOrganization(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = z.object({
    name: z.string().trim().min(2, "Informe o nome.").max(120),
    legal_name: optText(160),
    cnpj: z.string().optional().transform((v) => (v ? v.replace(/\D/g, "") : null))
      .refine((v) => v === null || v.length === 14, "CNPJ deve ter 14 dígitos."),
    phone: optText(30), email: z.union([z.literal(""), z.email("E-mail inválido.")]).optional().transform((v) => v || null),
    address: optText(240), instagram: optText(60), website: optText(120), slogan: optText(120),
  }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return fromZod(parsed.error);
  const s = await getSession();
  const supabase = await createClient();
  const { error, count } = await supabase.from("organizations").update(parsed.data, { count: "exact" }).eq("id", s.org.id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Você não tem permissão para editar a empresa." };
  return done("Dados da empresa atualizados.");
}

export async function updateOperationalSettings(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const weekdays = form.getAll("working_weekdays").map(Number).filter((n) => n >= 1 && n <= 7);
  const pct = z.string().transform((v, ctx) => { const n = parseBRL(v) ?? 0; if (n < 0 || n > 20) { ctx.addIssue({ code: "custom", message: "Entre 0 e 20%." }); return z.NEVER; } return n; });
  const parsed = z.object({
    active_customer_days: z.coerce.number().int().min(7, "Mínimo 7 dias.").max(730),
    card_fee_debit_pct: pct, card_fee_credit_pct: pct,
    card_debit_days: z.coerce.number().int().min(0).max(60), card_credit_days: z.coerce.number().int().min(0).max(120),
  }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return fromZod(parsed.error);
  if (weekdays.length === 0) return { ok: false, error: "Selecione ao menos um dia de funcionamento.", fieldErrors: { working_weekdays: "Selecione ao menos um dia." } };
  const s = await getSession();
  const supabase = await createClient();
  const { error, count } = await supabase.from("organizations").update({ ...parsed.data, working_weekdays: weekdays }, { count: "exact" }).eq("id", s.org.id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Você não tem permissão para editar as configurações." };
  return done("Parâmetros operacionais atualizados.");
}

// ------------------------------------------------------------------ Unidades
export async function saveUnit(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = z.object({
    id: z.union([z.literal(""), z.uuid()]).optional(),
    name: z.string().trim().min(2, "Informe o nome.").max(120),
    code: optText(20), address: optText(240), phone: optText(30),
  }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return fromZod(parsed.error);
  const s = await getSession();
  const supabase = await createClient();
  const { id, ...rest } = parsed.data;
  const { error } = id
    ? await supabase.from("units").update(rest).eq("id", id)
    : await supabase.from("units").insert({ ...rest, org_id: s.org.id });
  if (error) return fromDbError(error);
  return done(id ? "Unidade atualizada." : "Unidade criada.");
}

export async function toggleUnit(id: string, active: boolean): Promise<ActionResult> {
  const supabase = await createClient();
  const { error, count } = await supabase.from("units").update({ active }, { count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Sem permissão." };
  return done(active ? "Unidade reativada." : "Unidade desativada.");
}

// ------------------------------------------------------------------ Metas
export async function saveGoal(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = goalSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return fromZod(parsed.error);
  const s = await getSession();
  const supabase = await createClient();
  const month = `${parsed.data.month}-01`;
  let q = supabase.from("sales_goals").select("id").eq("org_id", s.org.id).eq("month", month);
  q = parsed.data.unit_id ? q.eq("unit_id", parsed.data.unit_id) : q.is("unit_id", null);
  const { data: existing } = await q.maybeSingle();
  const payload = { org_id: s.org.id, unit_id: parsed.data.unit_id, month, amount: parsed.data.amount, notes: parsed.data.notes || null };
  const { error } = existing
    ? await supabase.from("sales_goals").update(payload).eq("id", existing.id)
    : await supabase.from("sales_goals").insert(payload);
  if (error) return fromDbError(error);
  return done(existing ? "Meta atualizada." : "Meta cadastrada.");
}

export async function deleteGoal(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error, count } = await supabase.from("sales_goals").delete({ count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Sem permissão para excluir metas." };
  return done("Meta excluída.");
}

// ------------------------------------------------------------------ Canais e marcas
const refTable = z.enum(["sales_channels", "brands"]);

export async function saveReference(table: "sales_channels" | "brands", id: string | null, name: string): Promise<ActionResult> {
  const t = refTable.parse(table);
  const n = z.string().trim().min(1, "Informe o nome.").max(80).safeParse(name);
  if (!n.success) return { ok: false, error: n.error.issues[0]!.message };
  const s = await getSession();
  const supabase = await createClient();
  const { error } = id
    ? await supabase.from(t).update({ name: n.data }).eq("id", id)
    : await supabase.from(t).insert({ org_id: s.org.id, name: n.data });
  if (error) return fromDbError(error);
  return done(id ? "Nome atualizado." : "Cadastro criado.");
}

export async function toggleReference(table: "sales_channels" | "brands", id: string, active: boolean): Promise<ActionResult> {
  const supabase = await createClient();
  const { error, count } = await supabase.from(refTable.parse(table)).update({ active }, { count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Sem permissão." };
  return done(active ? "Reativado." : "Desativado (o histórico é preservado).");
}

// ------------------------------------------------------------------ Contas financeiras
export async function saveAccount(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = z.object({
    id: z.union([z.literal(""), z.uuid()]).optional(),
    name: z.string().trim().min(2, "Informe o nome.").max(80),
    type: z.enum(["caixa", "banco", "carteira_digital", "adquirente"]),
    opening_balance: z.string().transform((v, ctx) => { const n = parseBRL(v); if (n === null) { ctx.addIssue({ code: "custom", message: "Valor inválido." }); return z.NEVER; } return n; }),
    unit_id: z.union([z.literal(""), z.uuid()]).optional().transform((v) => v || null),
  }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return fromZod(parsed.error);
  const s = await getSession();
  const supabase = await createClient();
  const { id, ...rest } = parsed.data;
  const { error } = id
    ? await supabase.from("financial_accounts").update(rest).eq("id", id)
    : await supabase.from("financial_accounts").insert({ ...rest, org_id: s.org.id });
  if (error) return fromDbError(error);
  return done(id ? "Conta atualizada." : "Conta criada.");
}

// ------------------------------------------------------------------ Usuários
export async function inviteMember(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = z.object({
    email: z.email("E-mail inválido.").trim().toLowerCase(),
    full_name: z.string().trim().min(2, "Informe o nome.").max(120),
    role: z.enum(ROLES),
    unit_id: z.union([z.literal(""), z.uuid()]).optional().transform((v) => v || null),
    job_title: optText(80),
  }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return fromZod(parsed.error);
  const s = await getSession();
  const supabase = await createClient();

  // 1) Autorização do solicitante (no banco, não na interface)
  const { data: allowed } = await supabase.rpc("has_perm", { p_org: s.org.id, p_key: "configuracoes.usuarios", p_action: "create" });
  if (!allowed) return { ok: false, error: "Você não tem permissão para convidar usuários." };
  if (parsed.data.role === "proprietario" && s.role !== "proprietario") return { ok: false, error: "Apenas proprietários podem convidar proprietários." };

  const admin = createAdminClient();
  if (!admin) return { ok: false, error: "Convites exigem SUPABASE_SERVICE_ROLE_KEY configurada no servidor. Veja o README." };

  // 2) Cria/convida o usuário no Supabase Auth
  let userId: string | null = null;
  const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(parsed.data.email, {
    data: { full_name: parsed.data.full_name },
    redirectTo: `${publicEnv.siteUrl}/auth/callback?next=/auth/redefinir-senha`,
  });
  if (invited?.user) userId = invited.user.id;
  else if (inviteError) {
    // Já cadastrado: localiza pelo perfil
    const { data: existing } = await admin.from("profiles").select("id").eq("email", parsed.data.email).maybeSingle();
    if (!existing) return { ok: false, error: "Não foi possível enviar o convite. Verifique o e-mail e as configurações de SMTP do Supabase." };
    userId = existing.id;
  }

  // 3) Vínculo criado com o cliente do usuário: RLS e regras de proprietário valem
  const { error } = await supabase.rpc("add_member", {
    p_org: s.org.id, p_user: userId, p_role: parsed.data.role, p_unit: parsed.data.unit_id, p_job_title: parsed.data.job_title,
  });
  if (error) return fromDbError(error);
  return done(invited?.user ? "Convite enviado por e-mail." : "Usuário já cadastrado foi vinculado à empresa.");
}

export async function updateMember(id: string, patch: { role?: string; unit_id?: string | null; active?: boolean; job_title?: string | null }): Promise<ActionResult> {
  const parsed = z.object({
    role: z.enum(ROLES).optional(), unit_id: z.uuid().nullable().optional(), active: z.boolean().optional(),
    job_title: z.string().trim().max(80).nullable().optional(),
  }).safeParse(patch);
  if (!parsed.success) return fromZod(parsed.error);
  const supabase = await createClient();
  const { error, count } = await supabase.from("memberships").update(parsed.data, { count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Sem permissão para alterar este usuário." };
  return done("Usuário atualizado.");
}

// ------------------------------------------------------------------ Permissões
const flagsSchema = z.object(Object.fromEntries(ACTIONS.map((a) => [a, z.boolean()])) as Record<(typeof ACTIONS)[number], z.ZodBoolean>);

export async function setRolePermission(role: string, key: string, flags: Record<string, boolean>): Promise<ActionResult> {
  const r = z.enum(ROLES).exclude(["proprietario"]).safeParse(role);
  const f = flagsSchema.safeParse(flags);
  if (!r.success || !f.success) return { ok: false, error: "Dados inválidos." };
  const s = await getSession();
  const supabase = await createClient();
  const { error } = await supabase.from("role_permissions").upsert({
    org_id: s.org.id, role: r.data, permission_key: key,
    can_view: f.data.view, can_create: f.data.create, can_edit: f.data.edit, can_delete: f.data.delete, can_export: f.data.export,
  });
  if (error) return fromDbError(error);
  return done("Permissão atualizada.", "/configuracoes/permissoes");
}

export async function setMemberOverride(membershipId: string, key: string, flags: Record<string, boolean | null>): Promise<ActionResult> {
  const tri = z.boolean().nullable();
  const f = z.object(Object.fromEntries(ACTIONS.map((a) => [a, tri])) as Record<(typeof ACTIONS)[number], typeof tri>).safeParse(flags);
  if (!f.success) return { ok: false, error: "Dados inválidos." };
  const supabase = await createClient();
  const allNull = ACTIONS.every((a) => f.data[a] === null);
  const { error } = allNull
    ? await supabase.from("member_permissions").delete().eq("membership_id", membershipId).eq("permission_key", key)
    : await supabase.from("member_permissions").upsert({
        membership_id: membershipId, permission_key: key,
        can_view: f.data.view, can_create: f.data.create, can_edit: f.data.edit, can_delete: f.data.delete, can_export: f.data.export,
      });
  if (error) return fromDbError(error);
  return done("Exceção salva.", "/configuracoes/usuarios");
}
