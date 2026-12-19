"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSession } from "@/lib/session";
import { fromDbError, type ActionResult } from "@/lib/actions";
import { publicEnv } from "@/lib/env";
import { encryptionKey, encryptSecret } from "@/lib/integrations/crypto";
import { API_CLIENTS, generateApiKey, generateBotPassword } from "@/lib/api/keys";
import { ACTIONS } from "@/lib/permissions";

const PATH = "/configuracoes/ias";
const permsSchema = z.record(z.string().max(60), z.object(Object.fromEntries(ACTIONS.map((a) => [a, z.boolean().optional()]))));

const createSchema = z.object({
  name: z.string().trim().min(2, "Dê um nome à chave (ex.: Claude do Renan).").max(60),
  client: z.enum(API_CLIENTS),
  expires_days: z.union([z.literal(0), z.literal(30), z.literal(90), z.literal(365)]),
  perms: permsSchema,
});

export type CreatedKey = { id: string; key: string; prefix: string };

/**
 * Cria a chave: (1) confere a permissão de quem pede, (2) cria o usuário de integração no Auth,
 * (3) registra a chave com a sessão de quem pede (o banco limita as permissões às dessa pessoa),
 * (4) guarda a credencial do usuário de integração cifrada. A chave aparece uma única vez.
 */
export async function createApiKey(input: z.input<typeof createSchema>): Promise<ActionResult<CreatedKey>> {
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const s = await getSession();
  const supabase = await createClient();
  const { data: allowed } = await supabase.rpc("has_perm", { p_org: s.org.id, p_key: "integracoes", p_action: "edit" });
  if (!allowed) return { ok: false, error: "Você não tem permissão para criar chaves de API." };

  const admin = createAdminClient();
  const enc = encryptionKey();
  if (!admin) return { ok: false, error: "Configure SUPABASE_SERVICE_ROLE_KEY no servidor para criar chaves." };
  if (!enc) return { ok: false, error: "Configure INTEGRATIONS_ENCRYPTION_KEY no servidor para criar chaves (veja o README)." };

  const { key, prefix, hash } = generateApiKey();
  const password = generateBotPassword();
  const host = (() => { try { const h = new URL(publicEnv.siteUrl).hostname; return h.includes(".") ? h : "bambole.app"; } catch { return "bambole.app"; } })();
  const email = `ia-${prefix.slice(4).toLowerCase()}-${Date.now().toString(36)}@api.${host}`;

  const { data: created, error: authErr } = await admin.auth.admin.createUser({
    email, password, email_confirm: true,
    user_metadata: { api_bot: "true", full_name: `IA · ${parsed.data.name}` },
    app_metadata: { api_bot: true },
  });
  if (authErr || !created.user) {
    console.error("[api-keys] createUser", authErr);
    return { ok: false, error: "Não foi possível criar o usuário de integração no Supabase Auth." };
  }
  const botId = created.user.id;
  const expires = parsed.data.expires_days ? new Date(Date.now() + parsed.data.expires_days * 86_400_000).toISOString() : null;

  const { data: id, error } = await supabase.rpc("api_key_register", {
    p_org: s.org.id, p_bot: botId, p_name: parsed.data.name, p_client: parsed.data.client,
    p_prefix: prefix, p_hash: hash, p_perms: parsed.data.perms, p_expires: expires,
  });
  if (error || !id) {
    await admin.auth.admin.deleteUser(botId);
    return fromDbError(error);
  }
  const { error: secErr } = await admin.from("api_key_secrets").insert({
    key_id: id, password_enc: encryptSecret(JSON.stringify({ email, password }), enc),
  });
  if (secErr) {
    await admin.auth.admin.deleteUser(botId); // apaga a chave em cascata
    return { ok: false, error: "Não foi possível guardar a credencial da chave. Nada foi criado." };
  }
  revalidatePath(PATH);
  return { ok: true, message: "Chave criada. Copie agora: ela não será exibida de novo.", data: { id: id as string, key, prefix } };
}

export async function updateApiKeyPermissions(id: string, perms: z.input<typeof permsSchema>): Promise<ActionResult> {
  const p = permsSchema.safeParse(perms);
  if (!p.success || !z.uuid().safeParse(id).success) return { ok: false, error: "Dados inválidos." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("api_key_set_permissions", { p_key: id, p_perms: p.data });
  if (error) return fromDbError(error);
  revalidatePath(PATH);
  return { ok: true, message: "Permissões atualizadas. Valem a partir da próxima chamada da IA." };
}

export async function revokeApiKey(id: string): Promise<ActionResult> {
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Chave inválida." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("api_key_revoke", { p_key: id });
  if (error) return fromDbError(error);
  // Encerra as sessões do usuário de integração (o vínculo já está desativado no banco).
  const admin = createAdminClient();
  const { data: k } = await supabase.from("api_keys").select("bot_user_id").eq("id", id).maybeSingle();
  if (admin && k?.bot_user_id) await admin.auth.admin.updateUserById(k.bot_user_id, { ban_duration: "876000h" }).catch(() => null);
  revalidatePath(PATH);
  return { ok: true, message: "Chave revogada. A IA perdeu o acesso." };
}
