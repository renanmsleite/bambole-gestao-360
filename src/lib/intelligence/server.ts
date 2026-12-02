import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { callClaude, type ClaudeContent, type ClaudeResult } from "@/lib/ai/claude";
import { formatDate, todayISO } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";
import { compactJson } from "./sanitize";
import { estimateCostUsd, extractTasks, MAX_TOKENS, reportSystem, type SuggestedTask } from "./prompts";
import { KNOWLEDGE_LABEL, SCOPE_LABEL, type KnowledgeCategory, type Scope } from "./specialists";

type Sb = SupabaseClient;
export type PackSource = { scope: Scope; label: string; source: string; asOf: string; ok: boolean; note?: string };
type Pack = PackSource & { json?: string };

const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const monthStart = (iso: string) => `${iso.slice(0, 7)}-01`;

/** Lê um pacote de dados com a sessão de quem pergunta: o banco aplica permissões e RLS. */
async function loadPack(sb: Sb, org: string, scope: Scope, t: string): Promise<Pack> {
  const base = { scope, label: SCOPE_LABEL[scope], asOf: t, ok: true };
  const rpc = async (fn: string, args: Record<string, unknown>) => { const r = await sb.rpc(fn, args); if (r.error) throw new Error(r.error.message); return r.data; };
  try {
    switch (scope) {
      case "central":
        return { ...base, source: "Central de Comando", json: compactJson(await rpc("get_command_center", { p_org: org }), 6000) };
      case "comercial": {
        const [ov, intel] = await Promise.all([rpc("get_commercial_overview", { p_org: org, p_unit: null, p_from: null, p_to: null }),
          rpc("get_commercial_intelligence", { p_org: org, p_unit: null, p_from: addDays(t, -89), p_to: t })]);
        return { ...base, source: "Comercial (mês atual e últimos 90 dias)", json: compactJson({ visao_geral: ov, inteligencia_90d: intel }, 7000, { maskNames: true }) };
      }
      case "metas":
        return { ...base, source: "Metas comerciais do mês", json: compactJson(await rpc("get_goals_progress", { p_org: org, p_from: monthStart(t), p_to: t }), 4000, { maskNames: true }) };
      case "financeiro": {
        const [ov, debt] = await Promise.all([rpc("get_finance_overview", { p_org: org, p_unit: null, p_today: t }), rpc("get_debt_overview", { p_org: org, p_today: t })]);
        return { ...base, source: "Financeiro", json: compactJson({ visao_geral: ov, endividamento: debt }, 6000) };
      }
      case "fluxo_caixa":
        return { ...base, source: "Fluxo de caixa projetado (hoje a +30 dias)", json: compactJson(await rpc("get_cash_flow", { p_org: org, p_unit: null, p_from: t, p_to: addDays(t, 30), p_today: t }), 5000) };
      case "compras": {
        const [met, otb] = await Promise.all([rpc("get_supplier_metrics", { p_org: org, p_from: addDays(t, -365), p_to: t, p_supplier: null }), rpc("get_open_to_buy", { p_org: org, p_month: null, p_months: 3 })]);
        return { ...base, source: "Compras: fornecedores (12 meses) e Open to Buy", json: compactJson({ fornecedores: met, open_to_buy: otb }, 7000) };
      }
      case "estoque": {
        const [ov, intel] = await Promise.all([rpc("get_stock_overview", { p_org: org, p_unit: null }), rpc("get_stock_intelligence", { p_org: org, p_unit: null })]);
        return { ...base, source: "Estoque (visão geral e inteligência)", json: compactJson({ visao_geral: ov, inteligencia: intel }, 7000) };
      }
      case "crm": {
        const [ov, op] = await Promise.all([rpc("get_crm_overview", { p_org: org }), rpc("get_crm_opportunities", { p_org: org, p_limit: 40 })]);
        return { ...base, source: "Clientes e CRM (nomes abreviados; sem contatos)", json: compactJson({ visao_geral: ov, oportunidades: op }, 6000, { maskNames: true }) };
      }
      case "marketing": {
        const [ov, radar, last] = await Promise.all([rpc("get_marketing_overview", { p_org: org }), rpc("get_marketing_radar", { p_org: org }),
          sb.from("campaigns").select("id, name, ends_on").eq("org_id", org).in("stage", ["finalizada", "analisada"]).order("ends_on", { ascending: false, nullsFirst: false }).limit(1).maybeSingle()]);
        const lastRes = last.data ? { campanha: last.data.name, fim: last.data.ends_on, resultados: await rpc("get_campaign_results", { p_campaign: last.data.id }).catch(() => null) } : null;
        return { ...base, source: "Marketing (visão geral, radar e última campanha encerrada)", json: compactJson({ visao_geral: ov, radar, ultima_campanha: lastRes }, 7000) };
      }
      case "agenda":
        return { ...base, source: "Agenda: minhas tarefas (−14 a +14 dias)", json: compactJson(await rpc("get_agenda", { p_org: org, p_from: addDays(t, -14), p_to: addDays(t, 14), p_only_mine: true }), 5000, { maskNames: true }) };
      case "equipe":
        return { ...base, source: "Equipe: desempenho do mês", json: compactJson(await rpc("get_team_performance", { p_org: org, p_from: monthStart(t), p_to: t }), 5000, { maskNames: true }) };
      case "ecommerce":
        return { ...base, source: "E-commerce (últimos 30 dias)", json: compactJson(await rpc("get_ecommerce_dashboard", { p_org: org, p_from: addDays(t, -29), p_to: t }), 5000, { maskNames: true }) };
      case "whatsapp":
        return { ...base, source: "WhatsApp (últimos 30 dias)", json: compactJson(await rpc("get_wa_dashboard", { p_org: org, p_from: addDays(t, -29), p_to: t }), 4000, { maskNames: true }) };
      case "socios": {
        const [panel, growth] = await Promise.all([rpc("get_partner_panel", { p_org: org, p_from: monthStart(t), p_to: t }), rpc("get_growth_status", { p_org: org })]);
        return { ...base, source: "Espaço dos Sócios (mês atual e jornada de crescimento)", json: compactJson({ painel: panel, jornada: growth }, 6000) };
      }
      case "alertas": {
        const { data } = await sb.from("ai_alerts").select("rule, severity, title, detail, last_seen_at").eq("org_id", org).eq("status", "aberto").order("severity");
        return { ...base, source: "Alertas proativos abertos (só dos módulos que você vê)", json: compactJson(data ?? [], 3000) };
      }
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    return { ...base, ok: false, source: SCOPE_LABEL[scope], note: /permiss|42501|sócios autorizados|restrit/i.test(msg) ? "sem acesso para este perfil" : "indisponível no momento" };
  }
}

export async function loadKnowledge(sb: Sb, org: string, cats: KnowledgeCategory[], t: string): Promise<string> {
  if (!cats.length) return "";
  const { data } = await sb.from("knowledge_entries").select("category, title, content, updated_at, valid_until").eq("org_id", org).eq("status", "ativo")
    .in("category", cats).or(`valid_until.is.null,valid_until.gte.${t}`).order("updated_at", { ascending: false }).limit(40);
  let out = "";
  for (const k of data ?? []) {
    const line = `- [${KNOWLEDGE_LABEL[k.category as KnowledgeCategory] ?? k.category}] ${k.title}: ${String(k.content).slice(0, 800)} (atualizado em ${formatDate(String(k.updated_at).slice(0, 10))})\n`;
    if (out.length + line.length > 6000) break;
    out += line;
  }
  return out;
}

export async function buildContext(sb: Sb, org: string, scopes: Scope[], knowledge: KnowledgeCategory[]) {
  const t = todayISO();
  const [packs, mem] = await Promise.all([Promise.all(scopes.map((s) => loadPack(sb, org, s, t))), loadKnowledge(sb, org, knowledge, t)]);
  const blocks = packs.map((p) => p.ok ? `### ${p.label} — fonte: ${p.source}; dados de ${formatDate(p.asOf)}\n${p.json}` : `### ${p.label}: ${p.note}.`);
  const text = `Hoje: ${formatDate(t)}.\n\nDADOS (somente o que esta pessoa pode ver):\n${blocks.join("\n\n")}\n\nMEMÓRIA EMPRESARIAL:\n${mem || "(nenhum registro relevante)"}`;
  const sources: PackSource[] = packs.map(({ json: _j, ...p }) => { void _j; return p; });
  return { text, sources, today: t };
}

export type Budget = { enabled: boolean; allowed: boolean; reason: string | null; model: string | null; budget: number; month_cost: number; user_today: number; user_limit: number; price_in: number; price_out: number };

/**
 * Executa uma chamada à IA com orçamento, limite por pessoa e registro de uso.
 * `sb` é o cliente da pessoa (o registro fica no nome dela) ou o administrativo (rotina automática, userId nulo).
 */
export async function runAi(opts: {
  sb: Sb; org: string; userId: string | null; feature: "assistente" | "especialista" | "conselho" | "relatorio_diario" | "relatorio_semanal";
  specialist?: string | null; system: string; messages: { role: "user" | "assistant"; content: string }[]; maxTokens: number; scopes?: Scope[]; question?: string;
}): Promise<(ClaudeResult & { cost?: number }) | { ok: false; status: number; error: string; blocked: true }> {
  const { sb, org, userId } = opts;
  const { data: b, error } = await sb.rpc("ai_budget", { p_org: org });
  if (error || !b) return { ok: false, status: 500, error: "Não foi possível verificar o orçamento da IA.", blocked: true };
  const budget = b as Budget;
  const log = (row: Record<string, unknown>) => logUsage({ org_id: org, user_id: userId, feature: opts.feature, specialist: opts.specialist ?? null,
    scopes: opts.scopes ?? [], question: opts.question?.slice(0, 300) ?? null, ...row });
  if (!budget.allowed) { await log({ status: "bloqueado", error: budget.reason?.slice(0, 300) }); return { ok: false, status: 429, error: budget.reason ?? "Uso da IA bloqueado.", blocked: true }; }
  if (!process.env.ANTHROPIC_API_KEY) return { ok: false, status: 503, error: "A IA ainda não foi configurada no servidor (ANTHROPIC_API_KEY). Os alertas e os números dos relatórios funcionam sem ela.", blocked: true };
  const started = Date.now();
  const r = await callClaude({ system: opts.system, messages: opts.messages, maxTokens: opts.maxTokens, model: budget.model });
  if (!r.ok) { await log({ status: "erro", error: r.error.slice(0, 300), duration_ms: Date.now() - started }); return r; }
  const cost = estimateCostUsd(r.usage, Number(budget.price_in), Number(budget.price_out));
  await log({ status: "ok", model: r.model, input_tokens: r.usage.input_tokens, output_tokens: r.usage.output_tokens, cost_usd: cost, duration_ms: Date.now() - started });
  return { ...r, cost };
}

/** Gera (ou regera) o relatório do período: fatos por regras + análise opcional da IA. */
export async function generateReport(sb: Sb, org: string, kind: "diario" | "semanal", userId: string | null, ref?: string) {
  const { data: facts, error } = await sb.rpc("ai_report_facts", { p_org: org, p_kind: kind, p_ref: ref ?? null });
  if (error || !facts) return { ok: false as const, error: error?.message ?? "Falha ao calcular o relatório." };
  const f = facts as Record<string, unknown>;
  const start = String(kind === "diario" ? f.data : f.inicio), end = String(kind === "diario" ? f.data : f.fim);
  const { data: st } = await sb.from("ai_settings").select("report_ai_analysis").eq("org_id", org).maybeSingle();
  let analysis: string | null = null, status: "ok" | "sem_ia" | "erro" | "desativada" | "orcamento" = "sem_ia", tasks: SuggestedTask[] = [];
  if (st && !st.report_ai_analysis) status = "desativada";
  else if (process.env.ANTHROPIC_API_KEY) {
    const r = await runAi({ sb, org, userId, feature: kind === "diario" ? "relatorio_diario" : "relatorio_semanal", specialist: "ceo", system: reportSystem(kind),
      messages: [{ role: "user", content: `Fatos do relatório (Bambolê - Gestão 360°, calculados por regras):\n${compactJson(facts, 12000, { maskNames: true })}` }], maxTokens: MAX_TOKENS.relatorio });
    if (r.ok) { const x = extractTasks(r.text); analysis = x.text; tasks = x.tasks; status = "ok"; }
    else status = "blocked" in r && r.status === 429 ? "orcamento" : "erro";
  }
  const row = { org_id: org, kind, period_start: start, period_end: end, facts: { ...f, tarefas_sugeridas: tasks }, analysis, analysis_status: status, generated_by: userId };
  const { data, error: e2 } = await sb.from("ai_reports").upsert(row, { onConflict: "org_id,kind,period_start" }).select("id").single();
  if (e2) return { ok: false as const, error: e2.message };
  return { ok: true as const, id: data.id as string, status };
}

/**
 * Registro de uso/custo da IA. Só o servidor grava (service_role): o usuário não tem
 * política de INSERT em ai_usage, para não poder forjar consumo e esgotar o orçamento.
 */
async function logUsage(row: Record<string, unknown>) {
  const admin = createAdminClient();
  if (!admin) { console.error("[ia] SUPABASE_SERVICE_ROLE_KEY ausente: uso da IA não registrado."); return; }
  const { error } = await admin.from("ai_usage").insert(row);
  if (error) console.error("[ia] falha ao registrar uso:", error.message);
}

/** Chamadas de IA dos módulos (marketing, CRM, WhatsApp, agenda, e-commerce) com o mesmo orçamento, limite e registro. */
export async function trackedClaude(sb: Sb, org: string, userId: string, module: string,
  opts: { system: string; messages: { role: "user" | "assistant"; content: ClaudeContent }[]; maxTokens?: number }): Promise<ClaudeResult> {
  const { data: b } = await sb.rpc("ai_budget", { p_org: org });
  const budget = (b ?? null) as Budget | null;
  const log = (row: Record<string, unknown>) => logUsage({ org_id: org, user_id: userId, feature: "modulo", specialist: module, ...row });
  if (budget && !budget.allowed) { await log({ status: "bloqueado", error: budget.reason?.slice(0, 300) }); return { ok: false, status: 429, error: budget.reason ?? "Uso da IA bloqueado." }; }
  if (!process.env.ANTHROPIC_API_KEY) return callClaude(opts);
  const started = Date.now();
  const r = await callClaude({ ...opts, model: budget?.model ?? null });
  if (!r.ok) { await log({ status: "erro", error: r.error.slice(0, 300), duration_ms: Date.now() - started }); return r; }
  await log({ status: "ok", model: r.model, input_tokens: r.usage.input_tokens, output_tokens: r.usage.output_tokens, duration_ms: Date.now() - started,
    cost_usd: estimateCostUsd(r.usage, Number(budget?.price_in ?? 3), Number(budget?.price_out ?? 15)) });
  return r;
}
