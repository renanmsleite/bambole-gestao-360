import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { publicEnv } from "@/lib/env";
import { toCSV } from "@/lib/csv";
import { todayISO } from "@/lib/format";
import { syncOrders } from "@/lib/ecommerce/server";
import { decryptSecret, encryptSecret, encryptionKey, secretHint } from "./crypto";
import { kommoBase, leadRow, stageRows, taskRow, type KLead, type KPipeline, type KTask } from "./kommo";
import { HttpError, nextRetryAt, parseRetryAfter, withRetry } from "./retry";
import { signPayload } from "./signature";
import { missingEnv, PROVIDER_BY_ID, type ProviderId } from "./catalog";
import { canvaDesignRow, googleEventRow, igInsightsToObject, igMediaMetrics, igMediaRow, metaInsightRow, metaWindow, stableHash, toGoogleEvent,
  type CanvaDesign, type GEvent, type IgMedia, type MetaInsight } from "./normalize";

type Admin = SupabaseClient;
export type Trigger = "manual" | "agendada" | "webhook" | "retentativa";
export type Stats = Record<string, number | string>;
const GRAPH = process.env.META_GRAPH_VERSION || "v25.0";

export function admin(): Admin {
  const a = createAdminClient();
  if (!a) throw new Error("SUPABASE_SERVICE_ROLE_KEY não configurada no servidor.");
  return a;
}

// ---------------------------------------------------------------- HTTP com tempo limite e tentativas controladas
export async function api<T = unknown>(url: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<T> {
  return withRetry(async () => {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(init.timeoutMs ?? 25000), cache: "no-store" });
    const text = await res.text();
    let body: unknown = null;
    try { body = text ? JSON.parse(text) : null; } catch { body = text; }
    if (!res.ok) {
      const msg = (body as { error?: { message?: string; error_user_msg?: string } | string; message?: string } | null);
      const detail = typeof msg?.error === "string" ? msg.error : msg?.error?.error_user_msg ?? msg?.error?.message ?? msg?.message ?? (typeof body === "string" ? body.slice(0, 200) : "");
      throw new HttpError(res.status, `HTTP ${res.status}${detail ? `: ${String(detail).slice(0, 300)}` : ""}`, parseRetryAfter(res.headers.get("retry-after")), body);
    }
    return body as T;
  });
}

// ---------------------------------------------------------------- Conexões, segredos e histórico
export async function getConnection(a: Admin, org: string, provider: ProviderId) {
  const { data } = await a.from("integration_connections").select("*").eq("org_id", org).eq("provider", provider).maybeSingle();
  if (data) return data;
  const { data: created } = await a.from("integration_connections").insert({ org_id: org, provider }).select("*").single();
  return created!;
}
export async function setSecret(a: Admin, org: string, provider: ProviderId, name: string, value: string, userId: string | null, expiresAt?: string | null) {
  const key = encryptionKey();
  if (!key) throw new Error("Configure INTEGRATIONS_ENCRYPTION_KEY (32 bytes em base64) no servidor antes de salvar credenciais.");
  const { error } = await a.from("integration_secrets").upsert({ org_id: org, provider, name, ciphertext: encryptSecret(value, key), hint: secretHint(value),
    expires_at: expiresAt ?? null, updated_by: userId, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}
export async function getSecret(a: Admin, org: string, provider: ProviderId, name: string): Promise<string | null> {
  const { data } = await a.from("integration_secrets").select("ciphertext").eq("org_id", org).eq("provider", provider).eq("name", name).maybeSingle();
  if (!data) return null;
  const key = encryptionKey();
  if (!key) throw new Error("INTEGRATIONS_ENCRYPTION_KEY ausente: não é possível ler as credenciais.");
  return decryptSecret(data.ciphertext, key);
}
export async function secretHints(a: Admin, org: string, provider: ProviderId) {
  const { data } = await a.from("integration_secrets").select("name, hint, updated_at, expires_at").eq("org_id", org).eq("provider", provider);
  return data ?? [];
}
export async function deleteSecrets(a: Admin, org: string, provider: ProviderId) {
  await a.from("integration_secrets").delete().eq("org_id", org).eq("provider", provider);
}

export async function startRun(a: Admin, org: string, provider: ProviderId, kind: string, trigger: Trigger, userId: string | null, extra: Record<string, unknown> = {}) {
  const { data } = await a.from("integration_runs").insert({ org_id: org, provider, kind, trigger_type: trigger, created_by: userId, ...extra }).select("id").single();
  return data!.id as string;
}
export async function finishRun(a: Admin, id: string, status: "sucesso" | "parcial" | "erro" | "ignorado", stats: Stats = {}, message?: string | null, error?: string | null) {
  await a.from("integration_runs").update({ status, stats, message: message?.slice(0, 500) ?? null, error: error?.slice(0, 1000) ?? null, finished_at: new Date().toISOString() }).eq("id", id);
}

/** Atualiza o estado da conexão depois de uma verificação/sincronização real. */
export async function markResult(a: Admin, org: string, provider: ProviderId, r: { ok: true; label?: string | null; cursor?: Record<string, unknown>; connectedBy?: string | null; sync?: boolean }
  | { ok: false; error: string; auth?: boolean }) {
  const now = new Date();
  const c = await getConnection(a, org, provider);
  const fileOnly = provider === "bancos" || provider === "adquirentes"; // por arquivo: registra a importação, mas não finge conexão
  if (r.ok) {
    await a.from("integration_connections").update({
      status: fileOnly || c.status === "desativada" ? c.status : "conectada", last_success_at: now.toISOString(), last_error: null, consecutive_failures: 0, next_retry_at: null,
      ...(r.sync ? { last_sync_at: now.toISOString() } : {}), ...(r.label !== undefined ? { account_label: r.label } : {}),
      ...(r.cursor ? { cursor: { ...(c.cursor ?? {}), ...r.cursor } } : {}),
      ...(!fileOnly && (!c.connected_at || c.status !== "conectada") ? { connected_at: now.toISOString(), ...(r.connectedBy ? { connected_by: r.connectedBy } : {}) } : {}),
    }).eq("org_id", org).eq("provider", provider);
  } else {
    const failures = (c.consecutive_failures ?? 0) + 1;
    await a.from("integration_connections").update({
      status: c.status === "nao_configurada" || c.status === "desativada" ? c.status : "erro", last_error: r.error.slice(0, 500), last_error_at: now.toISOString(),
      consecutive_failures: failures, next_retry_at: r.auth ? null : nextRetryAt(failures, now)?.toISOString() ?? null,
    }).eq("org_id", org).eq("provider", provider);
  }
}

const authError = (e: unknown) => e instanceof HttpError && (e.status === 401 || e.status === 403);
const errMsg = (e: unknown) => {
  if (e instanceof HttpError) return e.status === 401 || e.status === 403 ? `Credencial recusada pela plataforma (${e.message}). Gere uma nova e salve de novo.` : e.message;
  return e instanceof Error ? e.message : "Erro desconhecido.";
};

// ---------------------------------------------------------------- OAuth (Google e Canva)
const REDIRECT = () => `${publicEnv.siteUrl}/api/integracoes/oauth/callback`;
export const GOOGLE_SCOPES: Record<"google_drive" | "google_calendar", string> = {
  google_drive: "https://www.googleapis.com/auth/drive.file",
  google_calendar: "https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.readonly",
};
export function oauthStart(provider: "google_drive" | "google_calendar" | "canva", state: string, verifier: string) {
  if (provider === "canva") {
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    const q = new URLSearchParams({ code_challenge_method: "s256", response_type: "code", client_id: process.env.CANVA_CLIENT_ID!, redirect_uri: REDIRECT(),
      scope: "design:meta:read profile:read", code_challenge: challenge, state });
    return `https://www.canva.com/api/oauth/authorize?${q}`;
  }
  const q = new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, redirect_uri: REDIRECT(), response_type: "code", scope: GOOGLE_SCOPES[provider],
    access_type: "offline", prompt: "consent", include_granted_scopes: "true", state });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}
type TokenResp = { access_token: string; refresh_token?: string; expires_in?: number };
export async function oauthExchange(provider: "google_drive" | "google_calendar" | "canva", code: string, verifier: string): Promise<TokenResp> {
  if (provider === "canva") {
    return api<TokenResp>("https://api.canva.com/rest/v1/oauth/token", { method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", authorization: `Basic ${Buffer.from(`${process.env.CANVA_CLIENT_ID}:${process.env.CANVA_CLIENT_SECRET}`).toString("base64")}` },
      body: new URLSearchParams({ grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: REDIRECT() }) });
  }
  return api<TokenResp>("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, redirect_uri: REDIRECT(), grant_type: "authorization_code" }) });
}
async function accessToken(a: Admin, org: string, provider: "google_drive" | "google_calendar" | "canva"): Promise<string> {
  const refresh = await getSecret(a, org, provider, "refresh_token");
  if (!refresh) throw new HttpError(401, "Conexão sem autorização. Clique em Conectar.");
  if (provider === "canva") {
    // Refresh tokens do Canva são de uso único: guardamos o novo a cada renovação.
    const t = await api<TokenResp>("https://api.canva.com/rest/v1/oauth/token", { method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", authorization: `Basic ${Buffer.from(`${process.env.CANVA_CLIENT_ID}:${process.env.CANVA_CLIENT_SECRET}`).toString("base64")}` },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refresh }) });
    if (t.refresh_token) await setSecret(a, org, "canva", "refresh_token", t.refresh_token, null);
    return t.access_token;
  }
  const t = await api<TokenResp>("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, refresh_token: refresh, grant_type: "refresh_token" }) });
  return t.access_token;
}
export const newVerifier = () => randomBytes(32).toString("base64url");

// ---------------------------------------------------------------- Verificação de cada conexão (o que torna "conectada")
export async function verify(a: Admin, org: string, provider: ProviderId): Promise<{ ok: true; label: string } | { ok: false; error: string; auth?: boolean }> {
  const missing = missingEnv(PROVIDER_BY_ID[provider]);
  if (missing.length) return { ok: false, error: `Faltam variáveis no servidor: ${missing.join(", ")}.` };
  const c = await getConnection(a, org, provider);
  const cfg = (c.config ?? {}) as Record<string, string>;
  try {
    switch (provider) {
      case "instagram": {
        const tok = await getSecret(a, org, provider, "access_token"); if (!tok) return { ok: false, error: "Informe o token de acesso." };
        const me = await api<{ username?: string; user_id?: string }>(`https://graph.instagram.com/${GRAPH}/me?fields=user_id,username,account_type&access_token=${encodeURIComponent(tok)}`);
        return { ok: true, label: me.username ? `@${me.username}` : `Conta ${me.user_id}` };
      }
      case "meta_ads": {
        const tok = await getSecret(a, org, provider, "access_token"); if (!tok) return { ok: false, error: "Informe o token do usuário do sistema." };
        const acc = (cfg.ad_account_id ?? "").trim(); if (!/^act_\d+$/.test(acc)) return { ok: false, error: "Informe o id da conta de anúncios no formato act_123…" };
        const r = await api<{ name?: string; account_status?: number; currency?: string }>(`https://graph.facebook.com/${GRAPH}/${acc}?fields=name,account_status,currency`, { headers: { authorization: `Bearer ${tok}` } });
        if (r.account_status !== undefined && r.account_status !== 1) return { ok: false, error: `A conta de anúncios não está ativa (status ${r.account_status} na Meta).` };
        return { ok: true, label: `${r.name ?? acc} (${r.currency ?? ""})` };
      }
      case "google_drive": {
        const t = await accessToken(a, org, provider);
        const r = await api<{ user?: { emailAddress?: string } }>("https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)", { headers: { authorization: `Bearer ${t}` } });
        return { ok: true, label: r.user?.emailAddress ?? "Google Drive" };
      }
      case "google_calendar": {
        const t = await accessToken(a, org, provider);
        const id = cfg.calendar_id || "primary";
        const r = await api<{ summary?: string }>(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(id)}`, { headers: { authorization: `Bearer ${t}` } });
        return { ok: true, label: r.summary ?? id };
      }
      case "canva": {
        const t = await accessToken(a, org, provider);
        const r = await api<{ team_user?: { user_id?: string; team_id?: string } }>("https://api.canva.com/rest/v1/users/me", { headers: { authorization: `Bearer ${t}` } });
        const p = await api<{ profile?: { display_name?: string } }>("https://api.canva.com/rest/v1/users/me/profile", { headers: { authorization: `Bearer ${t}` } }).catch(() => null);
        return { ok: true, label: p?.profile?.display_name ?? r.team_user?.user_id ?? "Canva" };
      }
      case "claude": {
        await api("https://api.anthropic.com/v1/models?limit=1", { headers: { "x-api-key": process.env.ANTHROPIC_API_KEY!, "anthropic-version": "2023-06-01" } });
        return { ok: true, label: process.env.ANTHROPIC_MODEL || "modelo padrão" };
      }
      case "imagens": {
        const key = await getSecret(a, org, provider, "api_key"); if (!key) return { ok: false, error: "Informe a chave da API." };
        const model = cfg.model || "gpt-image-1";
        await api(`https://api.openai.com/v1/models/${encodeURIComponent(model)}`, { headers: { authorization: `Bearer ${key}` } });
        return { ok: true, label: model };
      }
      case "whatsapp": {
        const id = process.env.WHATSAPP_PHONE_NUMBER_ID!, v = process.env.WHATSAPP_GRAPH_VERSION || "v21.0";
        const r = await api<{ display_phone_number?: string; verified_name?: string }>(`https://graph.facebook.com/${v}/${id}?fields=display_phone_number,verified_name`, { headers: { authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}` } });
        return { ok: true, label: [r.verified_name, r.display_phone_number].filter(Boolean).join(" · ") || id };
      }
      case "ecommerce": {
        const { data } = await a.from("ecommerce_connections").select("status, store_host").eq("org_id", org).maybeSingle();
        return data?.status === "conectado" ? { ok: true, label: data.store_host ?? "Tray" } : { ok: false, error: "A loja Tray não está conectada. Conecte em E-commerce › Integrações." };
      }
      case "kommo": {
        const k = await kommoClient(a, org, cfg);
        const acc = await k.get<{ name?: string; subdomain?: string }>("/api/v4/account");
        return { ok: true, label: acc?.name ? `${acc.name} (${acc.subdomain ?? ""}.kommo.com)` : k.base.replace("https://", "") };
      }
      case "n8n": {
        const key = await getSecret(a, org, provider, "api_key");
        if (key && cfg.base_url) {
          await api(`${cfg.base_url.replace(/\/+$/, "")}/api/v1/workflows?limit=1`, { headers: { "X-N8N-API-KEY": key, accept: "application/json" } });
          return { ok: true, label: new URL(cfg.base_url).host };
        }
        if (cfg.outbound_url) { await emitN8n(a, org, "teste", { mensagem: "Teste de conexão da Bambolê - Gestão 360°" }, true); return { ok: true, label: new URL(cfg.outbound_url).host }; }
        return { ok: false, error: "Informe a URL do Webhook do n8n (saída) ou a chave da API com o endereço da instância." };
      }
      default:
        return { ok: false, error: "Esta integração funciona por importação de arquivo ou por eventos assinados; não há o que testar por API." };
    }
  } catch (e) {
    return { ok: false, error: errMsg(e), auth: authError(e) };
  }
}

// ---------------------------------------------------------------- Sincronizações
export async function sync(a: Admin, org: string, provider: ProviderId, trigger: Trigger, userId: string | null): Promise<{ ok: boolean; stats: Stats; error?: string; runId: string }> {
  const runId = await startRun(a, org, provider, "sincronizacao", trigger, userId);
  try {
    const missing = missingEnv(PROVIDER_BY_ID[provider]);
    if (missing.length) throw new Error(`Faltam variáveis no servidor: ${missing.join(", ")}.`);
    const c = await getConnection(a, org, provider);
    if (c.status === "desativada") throw new Error("A integração está desativada.");
    const cursor = (c.cursor ?? {}) as Record<string, unknown>, cfg = (c.config ?? {}) as Record<string, unknown>;
    let stats: Stats = {}, next: Record<string, unknown> = {};
    switch (provider) {
      case "meta_ads": ({ stats, next } = await syncMetaAds(a, org, cfg, cursor)); break;
      case "instagram": ({ stats, next } = await syncInstagram(a, org, cursor)); break;
      case "google_calendar": ({ stats, next } = await syncCalendar(a, org, cfg, cursor, c.connected_by)); break;
      case "canva": ({ stats } = await syncCanva(a, org)); break;
      case "kommo": ({ stats, next } = await syncKommo(a, org, cfg, cursor)); break;
      case "ecommerce": {
        const r = await syncOrders(org, userId);
        if (!r.ok) throw new Error(r.error);
        stats = (r.stats ?? {}) as Stats; break;
      }
      default: throw new Error("Esta integração não tem sincronização por API.");
    }
    await markResult(a, org, provider, { ok: true, cursor: next, sync: true });
    await finishRun(a, runId, "sucesso", stats);
    await emitN8n(a, org, "sincronizacao.concluida", { integracao: provider, ...stats }).catch(() => undefined);
    return { ok: true, stats, runId };
  } catch (e) {
    const msg = errMsg(e);
    await markResult(a, org, provider, { ok: false, error: msg, auth: authError(e) });
    await finishRun(a, runId, "erro", {}, null, msg);
    await emitN8n(a, org, "sincronizacao.falhou", { integracao: provider, erro: msg }).catch(() => undefined);
    return { ok: false, stats: {}, error: msg, runId };
  }
}

type Page<T> = { data?: T[]; paging?: { next?: string } };
async function syncMetaAds(a: Admin, org: string, cfg: Record<string, unknown>, cursor: Record<string, unknown>) {
  const tok = await getSecret(a, org, "meta_ads", "access_token");
  if (!tok) throw new HttpError(401, "Token ausente.");
  const acc = String(cfg.ad_account_id ?? "");
  const today = todayISO(), w = metaWindow(cursor.last_day as string | undefined, today);
  const fields = "campaign_id,campaign_name,spend,reach,impressions,clicks,actions,action_values";
  let url: string | undefined = `https://graph.facebook.com/${GRAPH}/${acc}/insights?level=campaign&time_increment=1&limit=200&fields=${fields}&time_range=${encodeURIComponent(JSON.stringify(w))}`;
  const rows: NonNullable<ReturnType<typeof metaInsightRow>>[] = [];
  for (let p = 0; url && p < 20; p++) {
    const page: Page<MetaInsight> = await api<Page<MetaInsight>>(url, { headers: { authorization: `Bearer ${tok}` } });
    for (const i of page.data ?? []) { const r = metaInsightRow(i); if (r) rows.push(r); }
    url = page.paging?.next;
  }
  const { data: existing } = await a.from("ad_campaigns").select("id, external_id").eq("org_id", org).eq("platform", "meta").not("external_id", "is", null);
  const byExt = new Map((existing ?? []).map((x) => [x.external_id as string, x.id as string]));
  let created = 0;
  for (const r of rows) if (!byExt.has(r.external_id)) {
    const { data } = await a.from("ad_campaigns").insert({ org_id: org, platform: "meta", external_id: r.external_id, name: r.name.length >= 2 ? r.name : `Campanha ${r.external_id}`, status: "ativa" }).select("id").single();
    if (data) { byExt.set(r.external_id, data.id); created++; }
  }
  const upserts = rows.map((r) => ({ org_id: org, ad_campaign_id: byExt.get(r.external_id)!, period_start: r.day, period_end: r.end, spend: r.spend, reach: r.reach, impressions: r.impressions,
    clicks: r.clicks, leads: r.leads, conversions: r.conversions, revenue: r.revenue, conversations: r.conversations, notes: "Meta Ads (sincronizado)" })).filter((r) => r.ad_campaign_id);
  for (let i = 0; i < upserts.length; i += 500) {
    const { error } = await a.from("ad_results").upsert(upserts.slice(i, i + 500), { onConflict: "ad_campaign_id,period_start,period_end" });
    if (error) throw new Error(error.message);
  }
  const lastDay = rows.reduce((m, r) => (r.day > m ? r.day : m), (cursor.last_day as string) ?? "");
  return { stats: { periodo: `${w.since} a ${w.until}`, linhas: rows.length, campanhas_novas: created }, next: { last_day: lastDay || w.until } };
}

// ---------------------------------------------------------------- Kommo (somente leitura)
async function kommoClient(a: Admin, org: string, cfg: Record<string, unknown>) {
  const base = kommoBase(String(cfg.subdomain ?? ""));
  if (!base) throw new Error("Informe o endereço da conta Kommo (ex.: bambole.kommo.com) e salve as configurações.");
  const tok = await getSecret(a, org, "kommo", "access_token");
  if (!tok) throw new HttpError(401, "Informe o token de longa duração do Kommo.");
  const get = <T>(path: string) => api<T | null>(`${base}${path}`, { headers: { authorization: `Bearer ${tok}`, accept: "application/json" } });
  return { base, get };
}

type KPage<K extends string, T> = { _embedded?: Record<K, T[]>; _links?: { next?: { href?: string } } } | null;
async function kommoAll<K extends string, T>(get: (p: string) => Promise<KPage<K, T>>, path: string, key: K, maxPages = 40): Promise<T[]> {
  const out: T[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const r = await get(`${path}${path.includes("?") ? "&" : "?"}limit=250&page=${page}`);
    const items = r?._embedded?.[key] ?? [];
    out.push(...items);
    if (!r?._links?.next?.href || items.length < 250) break;
  }
  return out;
}

async function syncKommo(a: Admin, org: string, cfg: Record<string, unknown>, cursor: Record<string, unknown>) {
  const { get } = await kommoClient(a, org, cfg);
  const g = <T>(p: string) => get<T>(p) as Promise<T>;
  const users = new Map((await kommoAll<"users", { id: number; name: string }>(g, "/api/v4/users", "users", 4)).map((u) => [u.id, u.name]));
  const pipelines = (await g<KPage<"pipelines", KPipeline>>("/api/v4/leads/pipelines"))?._embedded?.pipelines ?? [];
  const stages = stageRows(org, pipelines);
  if (stages.length) {
    await a.from("kommo_stages").delete().eq("org_id", org).not("status_id", "in", `(${stages.map((s) => s.status_id).join(",")})`);
    const { error } = await a.from("kommo_stages").upsert(stages, { onConflict: "org_id,status_id" });
    if (error) throw new Error(error.message);
  }

  const startedAt = Math.floor(Date.now() / 1000);
  const from = typeof cursor.leads_from === "number" ? cursor.leads_from - 300 : startedAt - 120 * 86400;
  const leads = await kommoAll<"leads", KLead>(g, `/api/v4/leads?filter[updated_at][from]=${from}&order[updated_at]=asc`, "leads");
  const live = leads.filter((l) => !l.is_deleted).map((l) => leadRow(org, l, users));
  for (let i = 0; i < live.length; i += 500) {
    const { error } = await a.from("kommo_leads").upsert(live.slice(i, i + 500), { onConflict: "org_id,lead_id" });
    if (error) throw new Error(error.message);
  }
  const deleted = leads.filter((l) => l.is_deleted).map((l) => l.id);
  if (deleted.length) await a.from("kommo_leads").delete().eq("org_id", org).in("lead_id", deleted);

  const tasks = (await kommoAll<"tasks", KTask>(g, "/api/v4/tasks?filter[is_completed]=0", "tasks", 20)).filter((t) => !t.is_completed).map((t) => taskRow(org, t, users));
  const syncMark = new Date().toISOString();
  for (let i = 0; i < tasks.length; i += 500) {
    const { error } = await a.from("kommo_tasks").upsert(tasks.slice(i, i + 500).map((t) => ({ ...t, synced_at: syncMark })), { onConflict: "org_id,task_id" });
    if (error) throw new Error(error.message);
  }
  await a.from("kommo_tasks").delete().eq("org_id", org).lt("synced_at", syncMark); // concluídas ou apagadas no Kommo

  return { stats: { etapas: stages.length, leads_atualizados: live.length, tarefas_abertas: tasks.length }, next: { leads_from: startedAt } };
}

async function syncInstagram(a: Admin, org: string, cursor: Record<string, unknown>) {
  let tok = await getSecret(a, org, "instagram", "access_token");
  if (!tok) throw new HttpError(401, "Token ausente.");
  const next: Record<string, unknown> = {};
  // Renovação do token de longa duração (60 dias) a cada ~30 dias
  const refreshed = cursor.token_refreshed_at ? Date.parse(String(cursor.token_refreshed_at)) : 0;
  if (Date.now() - refreshed > 30 * 864e5) {
    const r = await api<{ access_token?: string; expires_in?: number }>(`https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(tok)}`).catch(() => null);
    if (r?.access_token) { tok = r.access_token; await setSecret(a, org, "instagram", "access_token", tok, null, r.expires_in ? new Date(Date.now() + r.expires_in * 1000).toISOString() : null); next.token_refreshed_at = new Date().toISOString(); }
  }
  const q = (path: string) => `https://graph.instagram.com/${GRAPH}/${path}${path.includes("?") ? "&" : "?"}access_token=${encodeURIComponent(tok!)}`;
  const cutoff = Date.now() - 30 * 864e5, last = cursor.last_posted_at ? Date.parse(String(cursor.last_posted_at)) : 0;
  let url: string | undefined = q("me/media?fields=id,caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count&limit=50");
  const media: IgMedia[] = [];
  for (let p = 0; url && p < 6; p++) {
    const page: Page<IgMedia> = await api<Page<IgMedia>>(url);
    media.push(...(page.data ?? []));
    const oldest = page.data?.at(-1)?.timestamp;
    if (!oldest || Date.parse(oldest) < Math.min(cutoff, last || cutoff)) break;
    url = page.paging?.next;
  }
  const rows = media.map(igMediaRow);
  let withInsights = 0;
  for (const r of rows.filter((x) => x.posted_at && Date.parse(x.posted_at) >= cutoff).slice(0, 40)) {
    const ins = await api<{ data?: { name: string; values?: { value: number }[]; total_value?: { value: number } }[] }>(q(`${r.media_id}/insights?metric=${igMediaMetrics(r).join(",")}`)).catch(() => null);
    if (ins) { (r as Record<string, unknown>).insights = igInsightsToObject(ins.data); withInsights++; }
  }
  if (rows.length) {
    const { error } = await a.from("instagram_media").upsert(rows.map((r) => ({ org_id: org, ...r, synced_at: new Date().toISOString() })), { onConflict: "org_id,media_id" });
    if (error) throw new Error(error.message);
  }
  const until = Math.floor(Date.now() / 1000), since = until - 7 * 86400;
  const acc = await api<{ data?: { name: string; values?: { value: number; end_time: string }[] }[] }>(q(`me/insights?metric=reach&period=day&since=${since}&until=${until}`)).catch(() => null);
  const days = new Map<string, Record<string, number>>();
  for (const m of acc?.data ?? []) for (const v of m.values ?? []) { const d = v.end_time.slice(0, 10); days.set(d, { ...(days.get(d) ?? {}), [m.name]: v.value }); }
  if (days.size) await a.from("instagram_account_daily").upsert([...days].map(([day, metrics]) => ({ org_id: org, day, metrics })), { onConflict: "org_id,day" });
  const newest = rows.reduce((m, r) => (r.posted_at && r.posted_at > m ? r.posted_at : m), String(cursor.last_posted_at ?? ""));
  return { stats: { publicacoes: rows.length, com_metricas: withInsights, dias_perfil: days.size }, next: { ...next, last_posted_at: newest || null } };
}

async function syncCalendar(a: Admin, org: string, cfg: Record<string, unknown>, cursor: Record<string, unknown>, owner: string | null) {
  const t = await accessToken(a, org, "google_calendar");
  const cal = encodeURIComponent(String(cfg.calendar_id || "primary"));
  const base = `https://www.googleapis.com/calendar/v3/calendars/${cal}/events`;
  const pull = async (syncToken: string | null) => {
    const items: GEvent[] = []; let pageToken: string | undefined; let nextSync: string | undefined;
    for (let p = 0; p < 20; p++) {
      const q = new URLSearchParams({ maxResults: "250", singleEvents: "true", ...(syncToken ? { syncToken } : { timeMin: new Date(Date.now() - 30 * 864e5).toISOString() }), ...(pageToken ? { pageToken } : {}) });
      const r = await api<{ items?: GEvent[]; nextPageToken?: string; nextSyncToken?: string }>(`${base}?${q}`, { headers: { authorization: `Bearer ${t}` } });
      items.push(...(r.items ?? [])); pageToken = r.nextPageToken; nextSync = r.nextSyncToken;
      if (!pageToken) break;
    }
    return { items, nextSync };
  };
  let full = !cursor.sync_token, res;
  try { res = await pull((cursor.sync_token as string) ?? null); }
  catch (e) { if (e instanceof HttpError && e.status === 410) { full = true; res = await pull(null); } else throw e; } // token expirado: sincronização completa (documentação oficial)
  let imported = 0, removed = 0;
  for (const ev of res.items) {
    const row = googleEventRow(ev);
    if (!row) continue;
    if (row.cancelled) {
      const { data: mapped } = await a.from("integration_record_map").select("internal_id").eq("org_id", org).eq("provider", "google_calendar").eq("entity", "evento_importado").eq("external_id", row.google_event_id).maybeSingle();
      if (mapped?.internal_id) { await a.from("calendar_events").delete().eq("id", mapped.internal_id); removed++; }
      continue;
    }
    const { data: ownEvent } = await a.from("integration_record_map").select("internal_id").eq("org_id", org).eq("provider", "google_calendar").eq("entity", "evento_exportado").eq("external_id", row.google_event_id).maybeSingle();
    if (ownEvent) continue; // evento que nós mesmos enviamos: a origem é a plataforma
    const { cancelled: _c, ...fields } = row; void _c;
    const { data: up, error } = await a.from("calendar_events").upsert({ org_id: org, ...fields, kind: "compromisso", visibility: "privado", created_by: owner }, { onConflict: "org_id,google_event_id" }).select("id").single();
    if (error) continue;
    await a.from("integration_record_map").upsert({ org_id: org, provider: "google_calendar", entity: "evento_importado", external_id: row.google_event_id, internal_id: up.id, last_seen_at: new Date().toISOString() });
    imported++;
  }
  let exported = 0;
  if (cfg.export) {
    const { data: evs } = await a.from("calendar_events").select("id, title, starts_at, ends_at, all_day, location, description, google_event_id, visibility").eq("org_id", org)
      .gte("starts_at", new Date(Date.now() - 864e5).toISOString()).lte("starts_at", new Date(Date.now() + 60 * 864e5).toISOString()).eq("visibility", "equipe").limit(200);
    for (const ev of evs ?? []) {
      const body = toGoogleEvent(ev as never), hash = stableHash(body);
      const { data: m } = await a.from("integration_record_map").select("external_id, content_hash").eq("org_id", org).eq("provider", "google_calendar").eq("entity", "evento_exportado").eq("internal_id", ev.id).maybeSingle();
      if (m && m.content_hash === hash) continue;
      if (!m && ev.google_event_id) continue; // veio do Google
      const r = m ? await api<{ id: string }>(`${base}/${encodeURIComponent(m.external_id)}`, { method: "PATCH", headers: { authorization: `Bearer ${t}`, "content-type": "application/json" }, body: JSON.stringify(body) })
                  : await api<{ id: string }>(base, { method: "POST", headers: { authorization: `Bearer ${t}`, "content-type": "application/json" }, body: JSON.stringify(body) });
      await a.from("integration_record_map").upsert({ org_id: org, provider: "google_calendar", entity: "evento_exportado", external_id: r.id, internal_id: ev.id, content_hash: hash, last_seen_at: new Date().toISOString() });
      exported++;
    }
  }
  return { stats: { modo: full ? "completa" : "incremental", importados: imported, removidos: removed, enviados: exported }, next: { sync_token: res.nextSync ?? cursor.sync_token ?? null } };
}

async function syncCanva(a: Admin, org: string) {
  const t = await accessToken(a, org, "canva");
  let cont: string | undefined, total = 0;
  for (let p = 0; p < 10; p++) {
    const r: { items?: CanvaDesign[]; continuation?: string } = await api(`https://api.canva.com/rest/v1/designs?ownership=any&sort_by=modified_descending${cont ? `&continuation=${encodeURIComponent(cont)}` : ""}`, { headers: { authorization: `Bearer ${t}` } });
    const rows = (r.items ?? []).map((d) => ({ org_id: org, ...canvaDesignRow(d), synced_at: new Date().toISOString() }));
    if (rows.length) { const { error } = await a.from("canva_designs").upsert(rows, { onConflict: "org_id,design_id" }); if (error) throw new Error(error.message); }
    total += rows.length; cont = r.continuation;
    if (!cont) break;
  }
  return { stats: { designs: total } };
}

// ---------------------------------------------------------------- Exportação para o Google Drive
export async function exportToDrive(a: Admin, org: string, kind: "vendas" | "produtos" | "lancamentos", userId: string) {
  const runId = await startRun(a, org, "google_drive", "exportacao", "manual", userId);
  try {
    const t = await accessToken(a, org, "google_drive");
    const c = await getConnection(a, org, "google_drive");
    let folder = (c.cursor as Record<string, string>)?.folder_id;
    if (folder) {
      const ok = await api(`https://www.googleapis.com/drive/v3/files/${folder}?fields=id,trashed`, { headers: { authorization: `Bearer ${t}` } }).then((f) => !(f as { trashed?: boolean }).trashed).catch(() => false);
      if (!ok) folder = undefined;
    }
    if (!folder) {
      const f = await api<{ id: string }>("https://www.googleapis.com/drive/v3/files?fields=id", { method: "POST", headers: { authorization: `Bearer ${t}`, "content-type": "application/json" },
        body: JSON.stringify({ name: "Bambolê - Gestão 360°", mimeType: "application/vnd.google-apps.folder" }) });
      folder = f.id;
    }
    const today = todayISO(), month = `${today.slice(0, 7)}-01`;
    let csv = "", rows = 0;
    if (kind === "vendas") {
      const { data } = await a.from("sales").select("sold_at, external_id, total, discount, payment_method, status").eq("org_id", org).gte("sold_at", month).order("sold_at").limit(10000);
      rows = data?.length ?? 0; csv = toCSV(["Data", "Documento", "Total", "Desconto", "Pagamento", "Situação"], (data ?? []).map((s) => [s.sold_at, s.external_id, Number(s.total), Number(s.discount), s.payment_method, s.status]));
    } else if (kind === "produtos") {
      const { data } = await a.from("products").select("sku, name, size, color, cost_price, sale_price, active, brands(name), stock_levels(quantity)").eq("org_id", org).order("name").limit(20000);
      rows = data?.length ?? 0; csv = toCSV(["SKU", "Produto", "Marca", "Tamanho", "Cor", "Custo", "Preço", "Estoque", "Ativo"], (data ?? []).map((p) => [p.sku, p.name, (p.brands as unknown as { name: string } | null)?.name ?? "", p.size, p.color,
        p.cost_price === null ? null : Number(p.cost_price), Number(p.sale_price), ((p.stock_levels ?? []) as { quantity: number }[]).reduce((s, l) => s + l.quantity, 0), p.active ? "sim" : "não"]));
    } else {
      const { data } = await a.from("financial_entries").select("kind, description, counterparty, amount, paid_amount, due_date, competence_date, status").eq("org_id", org).gte("competence_date", month).order("due_date").limit(20000);
      rows = data?.length ?? 0; csv = toCSV(["Tipo", "Descrição", "Contraparte", "Valor", "Pago", "Vencimento", "Competência", "Situação"], (data ?? []).map((e) => [e.kind, e.description, e.counterparty, Number(e.amount), e.paid_amount === null ? null : Number(e.paid_amount), e.due_date, e.competence_date, e.status]));
    }
    const name = `${kind}-${today}-${Date.now().toString(36)}.csv`, boundary = `bb${randomBytes(8).toString("hex")}`;
    const body = `--${boundary}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [folder], mimeType: "text/csv" })}\r\n--${boundary}\r\ncontent-type: text/csv; charset=UTF-8\r\n\r\n${csv}\r\n--${boundary}--`;
    const f = await api<{ id: string; webViewLink?: string }>("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink", { method: "POST",
      headers: { authorization: `Bearer ${t}`, "content-type": `multipart/related; boundary=${boundary}` }, body, timeoutMs: 60000 });
    await markResult(a, org, "google_drive", { ok: true, cursor: { folder_id: folder }, sync: true });
    await finishRun(a, runId, "sucesso", { arquivo: name, linhas: rows }, f.webViewLink ?? null);
    return { ok: true as const, link: f.webViewLink ?? null, name, rows };
  } catch (e) {
    const msg = errMsg(e);
    await markResult(a, org, "google_drive", { ok: false, error: msg, auth: authError(e) });
    await finishRun(a, runId, "erro", {}, null, msg);
    return { ok: false as const, error: msg };
  }
}

// ---------------------------------------------------------------- Geração de imagens (OpenAI Images API)
export async function generateImage(a: Admin, org: string, prompt: string, userId: string) {
  const runId = await startRun(a, org, "imagens", "exportacao", "manual", userId);
  try {
    const key = await getSecret(a, org, "imagens", "api_key");
    if (!key) throw new HttpError(401, "Chave ausente.");
    const c = await getConnection(a, org, "imagens");
    const model = String((c.config as Record<string, string>)?.model || "gpt-image-1");
    const r = await api<{ data?: { b64_json?: string; url?: string }[] }>("https://api.openai.com/v1/images/generations", { method: "POST", timeoutMs: 120000,
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify({ model, prompt, size: "1024x1024", n: 1 }) });
    const img = r.data?.[0];
    if (!img?.b64_json && !img?.url) throw new Error("A API não devolveu imagem.");
    await markResult(a, org, "imagens", { ok: true, sync: true });
    await finishRun(a, runId, "sucesso", { modelo: model, imagens: 1 }, prompt.slice(0, 200));
    return { ok: true as const, b64: img.b64_json ?? null, url: img.url ?? null };
  } catch (e) {
    const msg = errMsg(e);
    await markResult(a, org, "imagens", { ok: false, error: msg, auth: authError(e) });
    await finishRun(a, runId, "erro", {}, prompt.slice(0, 200), msg);
    return { ok: false as const, error: msg };
  }
}

// ---------------------------------------------------------------- n8n: eventos de saída
export async function emitN8n(a: Admin, org: string, event: string, data: Record<string, unknown>, throwOnError = false) {
  const c = await getConnection(a, org, "n8n");
  const url = (c.config as Record<string, string>)?.outbound_url;
  if (!url || c.status === "desativada" || (c.status === "nao_configurada" && event !== "teste")) return;
  const secret = await getSecret(a, org, "n8n", "outbound_secret");
  const body = JSON.stringify({ evento: event, empresa: org, enviado_em: new Date().toISOString(), dados: data });
  const ts = Math.floor(Date.now() / 1000);
  const runId = await startRun(a, org, "n8n", "webhook", "manual", null, { message: `Saída: ${event}` });
  try {
    await api(url, { method: "POST", headers: { "content-type": "application/json", ...(secret ? { "X-Bambole-Token": secret, "x-bambole-signature": signPayload(body, secret, ts), "x-bambole-timestamp": String(ts) } : {}) }, body });
    await finishRun(a, runId, "sucesso", { evento: event }, `Saída: ${event}`);
  } catch (e) {
    await finishRun(a, runId, "erro", { evento: event }, `Saída: ${event}`, errMsg(e));
    if (throwOnError) throw e;
  }
}

/** Sincronizações automáticas devidas (agendador diário ou chamada do n8n), com reagendamento em caso de falha. */
export async function runDueSyncs(a: Admin) {
  const now = new Date().toISOString();
  const { data } = await a.from("integration_connections").select("org_id, provider, status, next_retry_at, auto_sync").eq("auto_sync", true).in("status", ["conectada", "erro"]);
  const out: Record<string, unknown>[] = [];
  for (const c of data ?? []) {
    if (!["meta_ads", "instagram", "google_calendar", "canva", "kommo"].includes(c.provider)) continue; // a Tray tem rotina própria no cron
    if (c.status === "erro" && (!c.next_retry_at || c.next_retry_at > now)) continue; // sem nova tentativa programada: aguarda ação manual
    const r = await sync(a, c.org_id, c.provider as ProviderId, c.status === "erro" ? "retentativa" : "agendada", null);
    out.push({ org: c.org_id, integracao: c.provider, ok: r.ok, ...(r.ok ? r.stats : { erro: r.error }) });
  }
  return out;
}
