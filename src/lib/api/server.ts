import "server-only";
import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { publicEnv } from "@/lib/env";
import { encryptionKey, encryptSecret, decryptSecret } from "@/lib/integrations/crypto";
import { hashApiKey } from "./keys";

/**
 * Autenticação das chaves de API.
 * A chave identifica um "usuário de integração" (um por chave). O servidor entra no Supabase Auth
 * como esse usuário e repassa o token ao PostgREST: assim o RLS e as funções do banco valem
 * exatamente como para uma pessoa com as mesmas permissões. Nada roda com a chave de serviço.
 */
export interface ApiCaller {
  keyId: string;
  orgId: string;
  name: string;
  client: string;
  token: string; // JWT do usuário de integração
}

export type AuthResult = { ok: true; caller: ApiCaller } | { ok: false; status: number; error: string };

type Session = { access_token: string; refresh_token: string; expires_at: number };
const memo = new Map<string, Session>(); // cache por instância

async function authFetch(grant: "password" | "refresh_token", body: object): Promise<Session | null> {
  const r = await fetch(`${publicEnv.supabaseUrl}/auth/v1/token?grant_type=${grant}`, {
    method: "POST",
    headers: { apikey: publicEnv.supabaseAnonKey, "content-type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  if (!r.ok) return null;
  const j = await r.json() as Partial<Session> & { expires_in?: number };
  if (!j.access_token || !j.refresh_token) return null;
  return { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: j.expires_at ?? Math.floor(Date.now() / 1000) + (j.expires_in ?? 3600) };
}

const fresh = (s: Session) => s.expires_at - 90 > Date.now() / 1000;

export async function authenticateApiKey(rawKey: string | null): Promise<AuthResult> {
  if (!rawKey) return { ok: false, status: 401, error: "Chave de API ausente ou em formato inválido. Envie Authorization: Bearer bmb_…" };
  const admin = createAdminClient();
  const enc = encryptionKey();
  if (!admin || !enc) return { ok: false, status: 503, error: "API não configurada no servidor (SUPABASE_SERVICE_ROLE_KEY e INTEGRATIONS_ENCRYPTION_KEY)." };

  const { data: k } = await admin.from("api_keys")
    .select("id, org_id, name, client, expires_at, revoked_at, membership_id")
    .eq("key_hash", hashApiKey(rawKey)).maybeSingle();
  if (!k) return { ok: false, status: 401, error: "Chave de API inválida." };
  if (k.revoked_at) return { ok: false, status: 401, error: "Esta chave foi revogada." };
  if (k.expires_at && new Date(k.expires_at) <= new Date()) return { ok: false, status: 401, error: "Esta chave expirou." };

  const base = { keyId: k.id as string, orgId: k.org_id as string, name: k.name as string, client: k.client as string };
  const cached = memo.get(k.id);
  if (cached && fresh(cached)) return { ok: true, caller: { ...base, token: cached.access_token } };

  const { data: sec } = await admin.from("api_key_secrets").select("password_enc, session_enc").eq("key_id", k.id).maybeSingle();
  if (!sec) return { ok: false, status: 401, error: "Chave sem credencial de acesso. Gere uma nova chave." };

  let session: Session | null = null;
  try {
    const stored: Session | null = sec.session_enc ? JSON.parse(decryptSecret(sec.session_enc, enc)) as Session : null;
    if (stored && fresh(stored)) session = stored;
    else if (stored) session = await authFetch("refresh_token", { refresh_token: stored.refresh_token });
    if (!session) {
      const cred = JSON.parse(decryptSecret(sec.password_enc, enc)) as { email: string; password: string };
      session = await authFetch("password", cred);
    }
  } catch (e) {
    console.error("[api] sessão da chave", k.id, e);
  }
  if (!session) return { ok: false, status: 503, error: "Não foi possível autenticar a chave no Supabase Auth. Tente novamente em instantes." };

  memo.set(k.id, session);
  await admin.from("api_key_secrets").update({
    session_enc: encryptSecret(JSON.stringify(session), enc),
    session_expires_at: new Date(session.expires_at * 1000).toISOString(),
    updated_at: new Date().toISOString(),
  }).eq("key_id", k.id);
  return { ok: true, caller: { ...base, token: session.access_token } };
}

/** Chamada ao PostgREST do Supabase com o token do usuário de integração. */
export async function rest(caller: ApiCaller, method: string, path: string, opts: {
  search?: URLSearchParams; body?: unknown; headers?: Record<string, string>;
} = {}): Promise<Response> {
  const qs = opts.search?.toString();
  return fetch(`${publicEnv.supabaseUrl}/rest/v1/${path}${qs ? `?${qs}` : ""}`, {
    method,
    headers: {
      apikey: publicEnv.supabaseAnonKey,
      authorization: `Bearer ${caller.token}`,
      "content-type": "application/json",
      ...opts.headers,
    },
    body: opts.body === undefined ? undefined : typeof opts.body === "string" ? opts.body : JSON.stringify(opts.body),
    cache: "no-store",
  });
}

/** Chama uma função do banco (RPC) e devolve o JSON. */
export async function rpc<T = unknown>(caller: ApiCaller, fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const r = await rest(caller, "POST", `rpc/${fn}`, { body: args });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error((j as { message?: string } | null)?.message ?? `Erro ${r.status}`);
  return j as T;
}

/** Registra o uso depois da resposta (não atrasa a IA). */
export function logUse(caller: ApiCaller, channel: "rest" | "mcp", method: string, target: string, status: number, startedAt: number) {
  const ms = Date.now() - startedAt;
  after(async () => {
    const admin = createAdminClient();
    if (!admin) return;
    await admin.rpc("api_key_touch", { p_key: caller.keyId, p_channel: channel, p_method: method, p_target: target, p_status: status, p_ms: ms });
  });
}

/** Contexto da empresa para a IA: nome, unidades e permissões desta chave. */
export async function describeCaller(caller: ApiCaller) {
  const [orgR, unitsR, permsR] = await Promise.all([
    rest(caller, "GET", "organizations", { search: new URLSearchParams({ select: "id,name,timezone", id: `eq.${caller.orgId}` }) }),
    rest(caller, "GET", "units", { search: new URLSearchParams({ select: "id,name,active", org_id: `eq.${caller.orgId}`, order: "name" }) }),
    rest(caller, "POST", "rpc/my_permissions", { body: { p_org: caller.orgId } }),
  ]);
  const org = ((await orgR.json().catch(() => [])) as { id: string; name: string; timezone: string }[])[0] ?? null;
  const units = await unitsR.json().catch(() => []);
  const perms = (await permsR.json().catch(() => [])) as { permission_key: string; can_view: boolean; can_create: boolean; can_edit: boolean; can_delete: boolean; can_export: boolean }[];
  const permissoes: Record<string, string[]> = {};
  for (const p of perms) {
    const acts = [p.can_view && "ver", p.can_create && "criar", p.can_edit && "editar", p.can_delete && "excluir", p.can_export && "exportar"].filter(Boolean) as string[];
    if (acts.length) permissoes[p.permission_key] = acts;
  }
  return {
    empresa: org ? { id: org.id, nome: org.name, fuso_horario: org.timezone } : { id: caller.orgId },
    unidades: units,
    chave: { nome: caller.name, cliente: caller.client },
    permissoes,
    agora: new Date().toISOString(),
  };
}
