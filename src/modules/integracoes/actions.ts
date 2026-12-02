"use server";
import { revalidatePath } from "next/cache";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { fromDbError, type ActionResult } from "@/lib/actions";
import { MAX_IMPORT_BYTES, readSpreadsheet } from "@/lib/finance/import";
import { isProvider, PROVIDER_BY_ID, type ProviderId } from "@/lib/integrations/catalog";
import { parseOfx, ofxLineHash } from "@/lib/integrations/ofx";
import { buildSettlements, SETTLEMENT_ALIASES, type SettlementPreview, type SettlementRow } from "@/lib/integrations/settlements";
import { admin, deleteSecrets, emitN8n, exportToDrive, finishRun, generateImage, getConnection, getSecret, markResult, setSecret, startRun, sync, verify } from "@/lib/integrations/server";

const DENIED: ActionResult<never> = { ok: false, error: "Você não tem permissão para gerenciar integrações." };
const refresh = (p?: string) => { revalidatePath("/configuracoes/integracoes", "layout"); if (p) revalidatePath(p); };

async function guard(action: "view" | "edit" = "edit") {
  const s = await getSession();
  return can(s.permissions, "integracoes", action) ? s : null;
}
const prov = (p: string): ProviderId | null => (isProvider(p) ? p : null);

/** Configurações não secretas: só os campos declarados no catálogo. */
export async function saveSettings(provider: string, input: Record<string, unknown>): Promise<ActionResult> {
  const p = prov(provider); if (!p) return { ok: false, error: "Integração inválida." };
  const s = await guard(); if (!s) return DENIED;
  const fields = PROVIDER_BY_ID[p].settings;
  const config: Record<string, unknown> = {};
  for (const f of fields) {
    const v = input[f.name];
    if (f.type === "checkbox") config[f.name] = v === true || v === "on" || v === "true";
    else if (typeof v === "string" && v.trim()) config[f.name] = v.trim().slice(0, 300);
    if (f.required && !config[f.name]) return { ok: false, error: `Preencha: ${f.label}.` };
  }
  if (p === "meta_ads" && config.ad_account_id && !/^act_\d+$/.test(String(config.ad_account_id))) return { ok: false, error: "O id da conta de anúncios começa com act_ seguido de números." };
  for (const k of ["outbound_url", "base_url"]) if (config[k] && !/^https:\/\//.test(String(config[k]))) return { ok: false, error: "Use um endereço https://." };
  const supabase = await createClient();
  await getConnection(admin(), s.org.id, p);
  const { error } = await supabase.from("integration_connections").update({ config }).eq("org_id", s.org.id).eq("provider", p);
  if (error) return fromDbError(error);
  refresh(); return { ok: true, message: "Configurações salvas." };
}

/** Credenciais: cifradas no servidor; em seguida a conexão é verificada de verdade na plataforma. */
export async function saveCredentials(provider: string, input: Record<string, unknown>): Promise<ActionResult> {
  const p = prov(provider); if (!p) return { ok: false, error: "Integração inválida." };
  const s = await guard(); if (!s) return DENIED;
  const a = admin();
  try {
    let saved = 0;
    for (const f of PROVIDER_BY_ID[p].credentials) {
      const v = typeof input[f.name] === "string" ? (input[f.name] as string).trim() : "";
      if (!v) continue;
      if (v.length > 4000) return { ok: false, error: `${f.label}: valor longo demais.` };
      await setSecret(a, s.org.id, p, f.name, v, s.user.id); saved++;
    }
    if (!saved) return { ok: false, error: "Preencha ao menos uma credencial (os campos vazios mantêm o valor já salvo)." };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
  return testConnection(p);
}

export async function testConnection(provider: string): Promise<ActionResult> {
  const p = prov(provider); if (!p) return { ok: false, error: "Integração inválida." };
  const s = await guard(); if (!s) return DENIED;
  const a = admin();
  const runId = await startRun(a, s.org.id, p, "teste", "manual", s.user.id);
  const v = await verify(a, s.org.id, p);
  await markResult(a, s.org.id, p, v.ok ? { ok: true, label: v.label, connectedBy: s.user.id } : { ok: false, error: v.error, auth: v.auth });
  await finishRun(a, runId, v.ok ? "sucesso" : "erro", {}, v.ok ? `Conexão verificada: ${v.label}` : null, v.ok ? null : v.error);
  refresh();
  return v.ok ? { ok: true, message: `Conexão verificada: ${v.label}.` } : { ok: false, error: v.error };
}

export async function syncNow(provider: string): Promise<ActionResult> {
  const p = prov(provider); if (!p) return { ok: false, error: "Integração inválida." };
  const s = await guard(); if (!s) return DENIED;
  const r = await sync(admin(), s.org.id, p, "manual", s.user.id);
  refresh();
  return r.ok ? { ok: true, message: `Sincronizado: ${Object.entries(r.stats).map(([k, v]) => `${k.replace(/_/g, " ")} ${v}`).join(", ")}.` } : { ok: false, error: r.error ?? "Falha na sincronização." };
}

export async function setAutoSync(provider: string, on: boolean): Promise<ActionResult> {
  const p = prov(provider); if (!p) return { ok: false, error: "Integração inválida." };
  const s = await guard(); if (!s) return DENIED;
  const supabase = await createClient();
  const { error } = await supabase.from("integration_connections").update({ auto_sync: on }).eq("org_id", s.org.id).eq("provider", p);
  if (error) return fromDbError(error);
  refresh(); return { ok: true, message: on ? "Sincronização automática ativada (diária às 07h, ou pelo n8n)." : "Sincronização automática desativada." };
}

export async function setActive(provider: string, active: boolean): Promise<ActionResult> {
  const p = prov(provider); if (!p) return { ok: false, error: "Integração inválida." };
  const s = await guard(); if (!s) return DENIED;
  if (active) return testConnection(p);
  const supabase = await createClient();
  const { error } = await supabase.from("integration_connections").update({ status: "desativada", auto_sync: false }).eq("org_id", s.org.id).eq("provider", p);
  if (error) return fromDbError(error);
  refresh(); return { ok: true, message: "Integração desativada. Nada será sincronizado até reativar." };
}

/** Desconectar: apaga as credenciais e limpa o estado; tenta revogar o acesso no Google. */
export async function disconnect(provider: string): Promise<ActionResult> {
  const p = prov(provider); if (!p) return { ok: false, error: "Integração inválida." };
  const s = await guard(); if (!s) return DENIED;
  const a = admin();
  if (p === "google_drive" || p === "google_calendar") {
    const t = await getSecret(a, s.org.id, p, "refresh_token").catch(() => null);
    if (t) await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(t)}`, { method: "POST", signal: AbortSignal.timeout(10000) }).catch(() => undefined);
  }
  await deleteSecrets(a, s.org.id, p);
  const supabase = await createClient();
  await getConnection(a, s.org.id, p);
  const { error } = await supabase.from("integration_connections").update({ status: "nao_configurada", auto_sync: false }).eq("org_id", s.org.id).eq("provider", p);
  if (error) return fromDbError(error);
  const runId = await startRun(a, s.org.id, p, "autorizacao", "manual", s.user.id);
  await finishRun(a, runId, "sucesso", {}, "Desconectada: credenciais apagadas.");
  refresh(); return { ok: true, message: "Desconectada e credenciais apagadas." };
}

/** Chave de assinatura dos eventos de entrada (ERP e n8n). Exibida uma única vez. */
export async function generateSigningSecret(provider: string): Promise<ActionResult<{ secret: string }>> {
  if (provider !== "erp" && provider !== "n8n") return { ok: false, error: "Integração inválida." };
  const s = await guard(); if (!s) return DENIED;
  const a = admin();
  const secret = randomBytes(32).toString("hex");
  try { await setSecret(a, s.org.id, provider, "signing_secret", secret, s.user.id); } catch (e) { return { ok: false, error: (e as Error).message }; }
  const c = await getConnection(a, s.org.id, provider);
  await a.from("integration_connections").update({ status: c.status === "conectada" ? "conectada" : "aguardando_autorizacao", connected_by: s.user.id }).eq("org_id", s.org.id).eq("provider", provider);
  const runId = await startRun(a, s.org.id, provider, "autorizacao", "manual", s.user.id);
  await finishRun(a, runId, "sucesso", {}, "Nova chave de assinatura gerada (a anterior deixou de valer).");
  refresh(); return { ok: true, message: "Chave gerada. Copie agora: ela não será exibida de novo.", data: { secret } };
}

export async function sendN8nTest(): Promise<ActionResult> {
  const s = await guard(); if (!s) return DENIED;
  try { await emitN8n(admin(), s.org.id, "teste", { mensagem: "Evento de teste da Bambolê - Gestão 360°", por: s.user.id }, true); }
  catch (e) { refresh(); return { ok: false, error: `O n8n não aceitou o evento: ${(e as Error).message}` }; }
  refresh(); return { ok: true, message: "Evento de teste entregue ao n8n." };
}

export async function exportDrive(kind: "vendas" | "produtos" | "lancamentos"): Promise<ActionResult<{ link: string | null }>> {
  const s = await guard(); if (!s) return DENIED;
  const need = { vendas: "comercial", produtos: "estoque", lancamentos: "financeiro" }[kind];
  if (!need || !can(s.permissions, need, "export")) return { ok: false, error: "Você não tem permissão para exportar esses dados." };
  const r = await exportToDrive(admin(), s.org.id, kind, s.user.id);
  refresh();
  return r.ok ? { ok: true, message: `Arquivo ${r.name} enviado ao Drive (${r.rows} linhas).`, data: { link: r.link } } : { ok: false, error: r.error };
}

export async function genImage(prompt: string): Promise<ActionResult<{ b64: string | null; url: string | null }>> {
  const s = await getSession();
  if (!can(s.permissions, "marketing", "create") && !can(s.permissions, "integracoes", "edit")) return { ok: false, error: "Você não tem permissão para gerar imagens." };
  const p = prompt.trim();
  if (p.length < 10 || p.length > 2000) return { ok: false, error: "Descreva a imagem com 10 a 2.000 caracteres." };
  const r = await generateImage(admin(), s.org.id, p, s.user.id);
  refresh();
  return r.ok ? { ok: true, message: "Imagem gerada.", data: { b64: r.b64, url: r.url } } : { ok: false, error: r.error };
}

// ------------------------------------------------------------------ Bancos: OFX
export type OfxPreview = { account: string | null; bank: string | null; balance: number | null; rows: { line_date: string; description: string; amount: number; document: string | null; hash: string; duplicate: boolean }[] };
export async function previewOfx(form: FormData): Promise<ActionResult<OfxPreview>> {
  const s = await getSession();
  if (!can(s.permissions, "financeiro.conciliacao", "create")) return { ok: false, error: "Sem permissão para importar extratos." };
  const accountId = String(form.get("account_id") ?? ""), file = form.get("file");
  if (!z.uuid().safeParse(accountId).success) return { ok: false, error: "Selecione a conta do extrato." };
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Selecione o arquivo OFX." };
  if (file.size > MAX_IMPORT_BYTES) return { ok: false, error: "Arquivo maior que 5 MB." };
  try {
    const buf = Buffer.from(await file.arrayBuffer());
    const text = /ENCODING:\s*UTF-?8|encoding="utf-8"/i.test(buf.subarray(0, 400).toString("latin1")) ? buf.toString("utf8") : buf.toString("latin1");
    const st = parseOfx(text);
    if (!st.transactions.length) return { ok: false, error: "Nenhum lançamento encontrado no OFX." };
    const occ = new Map<string, number>();
    const rows = st.transactions.map((t) => { const base = `${t.date}|${t.amount}|${t.memo}`; const n = (occ.get(base) ?? 0) + 1; occ.set(base, n);
      return { line_date: t.date, description: t.memo, amount: t.amount, document: t.fitid ?? t.checknum, hash: ofxLineHash(accountId, t, n), duplicate: false }; });
    const supabase = await createClient();
    const { data } = await supabase.from("bank_statement_lines").select("import_hash").eq("org_id", s.org.id).in("import_hash", rows.map((r) => r.hash));
    const existing = new Set((data ?? []).map((d) => d.import_hash));
    for (const r of rows) r.duplicate = existing.has(r.hash);
    return { ok: true, data: { account: st.accountId, bank: st.bankId, balance: st.balance, rows } };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
export async function confirmOfx(accountId: string, rows: OfxPreview["rows"], fileName: string): Promise<ActionResult> {
  const s = await getSession();
  if (!can(s.permissions, "financeiro.conciliacao", "create")) return { ok: false, error: "Sem permissão para importar extratos." };
  if (!z.uuid().safeParse(accountId).success) return { ok: false, error: "Conta inválida." };
  const valid = rows.filter((r) => !r.duplicate && /^\d{4}-\d{2}-\d{2}$/.test(r.line_date) && Number.isFinite(r.amount) && r.amount !== 0 && r.hash.startsWith("ofx:"));
  const a = admin();
  const runId = await startRun(a, s.org.id, "bancos", "importacao", "manual", s.user.id, { file_name: fileName.slice(0, 200) });
  const supabase = await createClient();
  const { error, count } = await supabase.from("bank_statement_lines").upsert(valid.map((r) => ({ org_id: s.org.id, account_id: accountId, line_date: r.line_date,
    description: r.description.slice(0, 300), amount: r.amount, document: r.document, import_hash: r.hash })), { onConflict: "org_id,import_hash", ignoreDuplicates: true, count: "exact" });
  if (error) { await finishRun(a, runId, "erro", {}, null, error.message); return fromDbError(error); }
  const stats = { lidas: rows.length, importadas: count ?? valid.length, duplicadas: rows.length - valid.length };
  await finishRun(a, runId, "sucesso", stats, `OFX ${fileName}`);
  await markResult(a, s.org.id, "bancos", { ok: true, sync: true, connectedBy: s.user.id });
  refresh(); revalidatePath("/financeiro/conciliacao");
  return { ok: true, message: `${stats.importadas} lançamento(s) importado(s); ${stats.duplicadas} já existia(m). Concilie em Financeiro › Conciliação.` };
}

// ------------------------------------------------------------------ Operadoras de cartão
export async function previewSettlements(form: FormData): Promise<ActionResult<{ rows: (SettlementPreview & { duplicate?: boolean })[]; headers: string[] }>> {
  const s = await getSession();
  if (!can(s.permissions, "financeiro", "create")) return { ok: false, error: "Sem permissão no Financeiro." };
  const file = form.get("file"), acquirer = String(form.get("acquirer") ?? "").trim();
  if (acquirer.length < 2 || acquirer.length > 60) return { ok: false, error: "Informe a operadora (ex.: Cielo)." };
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Selecione o arquivo." };
  if (file.size > MAX_IMPORT_BYTES) return { ok: false, error: "Arquivo maior que 5 MB." };
  let mapping: Record<string, string> = {};
  try { mapping = JSON.parse(String(form.get("mapping") || "{}")); } catch { mapping = {}; }
  mapping = Object.fromEntries(Object.entries(mapping).filter(([k, v]) => k in SETTLEMENT_ALIASES && typeof v === "string" && v.trim()));
  try {
    const raw = await readSpreadsheet(file.name, await file.arrayBuffer(), 5000);
    const rows: (SettlementPreview & { duplicate?: boolean })[] = buildSettlements(raw, acquirer, mapping);
    const keys = rows.filter((r) => r.data).map((r) => r.data!.external_key);
    if (keys.length) {
      const supabase = await createClient();
      const { data } = await supabase.from("card_settlements").select("external_key").eq("org_id", s.org.id).eq("acquirer", acquirer).in("external_key", keys.slice(0, 1000));
      const ex = new Set((data ?? []).map((d) => d.external_key));
      for (const r of rows) if (r.data && ex.has(r.data.external_key)) r.duplicate = true;
    }
    return { ok: true, data: { rows, headers: Object.keys(raw[0] ?? {}) } };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
export async function confirmSettlements(rows: SettlementRow[], fileName: string): Promise<ActionResult<{ conciliados: number; divergentes: number; sem_correspondencia: number }>> {
  const s = await getSession();
  if (!can(s.permissions, "financeiro", "create")) return { ok: false, error: "Sem permissão no Financeiro." };
  const valid = rows.filter((r) => r && /^\d{4}-\d{2}-\d{2}$/.test(r.payment_date) && Number.isFinite(r.net) && r.net > 0 && r.external_key && r.acquirer).slice(0, 5000);
  const a = admin();
  const runId = await startRun(a, s.org.id, "adquirentes", "importacao", "manual", s.user.id, { file_name: fileName.slice(0, 200) });
  const supabase = await createClient();
  const { error, count } = await supabase.from("card_settlements").upsert(valid.map(({ line: _l, ...r }) => { void _l; return { ...r, org_id: s.org.id, run_id: runId }; }),
    { onConflict: "org_id,acquirer,external_key", ignoreDuplicates: true, count: "exact" });
  if (error) { await finishRun(a, runId, "erro", {}, null, error.message); return fromDbError(error); }
  const m = await supabase.rpc("card_settlements_match", { p_org: s.org.id });
  const res = (m.data ?? { conciliados: 0, divergentes: 0, sem_correspondencia: 0 }) as { conciliados: number; divergentes: number; sem_correspondencia: number };
  await finishRun(a, runId, "sucesso", { importadas: count ?? valid.length, ...res }, `Liquidações ${fileName}`);
  await markResult(a, s.org.id, "adquirentes", { ok: true, sync: true, connectedBy: s.user.id });
  refresh();
  return { ok: true, message: `${count ?? valid.length} liquidação(ões) importada(s). Conciliadas ${res.conciliados}, divergentes ${res.divergentes}, sem correspondência ${res.sem_correspondencia}.`, data: res };
}
export async function rematchSettlements(): Promise<ActionResult> {
  const s = await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("card_settlements_match", { p_org: s.org.id });
  if (error) return fromDbError(error);
  const r = data as Record<string, number>;
  refresh(); return { ok: true, message: `Conciliadas ${r.conciliados}, divergentes ${r.divergentes}, sem correspondência ${r.sem_correspondencia}.` };
}
/** Baixa dos recebíveis conciliados: só com confirmação explícita; diferença a menor vira divergência registrada. */
export async function settleMatched(ids: string[], confirmed: boolean): Promise<ActionResult> {
  if (!confirmed) return { ok: false, error: "Confirme a baixa." };
  const s = await getSession();
  if (!can(s.permissions, "financeiro", "edit")) return { ok: false, error: "Sem permissão para registrar recebimentos." };
  const supabase = await createClient();
  const { data: list } = await supabase.from("card_settlements").select("id, matched_entry_id, payment_date, net, difference, match_status").eq("org_id", s.org.id).in("id", ids.slice(0, 500)).in("match_status", ["conciliado", "divergente"]);
  let ok = 0; const errors: string[] = [];
  for (const it of list ?? []) {
    if (!it.matched_entry_id) continue;
    const less = it.match_status === "divergente" && Number(it.difference) < 0;
    if (it.match_status === "divergente" && Number(it.difference) > 0) { errors.push("Recebido a maior: revise manualmente."); continue; }
    const { error } = await supabase.rpc("register_payment", { p_entry: it.matched_entry_id, p_paid_at: it.payment_date, p_amount: Number(it.net), p_interest: 0, p_fine: 0, p_discount: 0,
      p_account: null, p_method: null, p_notes: "Baixa pela conciliação de cartões (Central de integrações)", p_close_divergence: less });
    if (error) { errors.push(error.message); continue; }
    await supabase.from("card_settlements").update({ match_status: "baixado" }).eq("id", it.id);
    ok++;
  }
  refresh(); revalidatePath("/financeiro", "layout");
  return errors.length && !ok ? { ok: false, error: errors[0]! } : { ok: true, message: `${ok} recebimento(s) baixado(s).${errors.length ? ` ${errors.length} ficaram para revisão.` : ""}` };
}
