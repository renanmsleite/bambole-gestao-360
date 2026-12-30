// Chaves de API para IAs e automações: formato, hash e catálogo de clientes. Sem dependência de servidor (testável).
import { createHash, randomBytes } from "node:crypto";

export { API_CLIENTS, API_CLIENT_LABELS, type ApiClient } from "./clients";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
function randomText(n: number): string {
  const bytes = randomBytes(n * 2);
  let out = "";
  for (let i = 0; out.length < n && i < bytes.length; i++) {
    const b = bytes[i]!;
    if (b < 256 - (256 % ALPHABET.length)) out += ALPHABET[b % ALPHABET.length];
  }
  return out.length === n ? out : randomText(n);
}

/** Gera uma chave nova: bmb_XXXXXX_<40 caracteres>. O prefixo (bmb_XXXXXX) é exibível; o resto nunca é guardado. */
export function generateApiKey(): { key: string; prefix: string; hash: string } {
  const prefix = `bmb_${randomText(6)}`;
  const key = `${prefix}_${randomText(40)}`;
  return { key, prefix, hash: hashApiKey(key) };
}

export const API_KEY_PATTERN = /^bmb_[A-Za-z0-9]{6}_[A-Za-z0-9]{40}$/;

export function hashApiKey(key: string): string {
  return createHash("sha256").update(key, "utf8").digest("hex");
}

/** Senha forte do usuário de integração (nunca exibida). */
export const generateBotPassword = () => randomText(48);

/** Lê a chave de Authorization: Bearer, X-API-Key ou do caminho (conectores que só aceitam URL). */
export function extractApiKey(headers: Headers, fromPath?: string | null): string | null {
  const auth = headers.get("authorization");
  const candidates = [auth?.match(/^Bearer\s+(.+)$/i)?.[1], headers.get("x-api-key"), fromPath];
  for (const c of candidates) {
    const v = c?.trim();
    if (v && API_KEY_PATTERN.test(v)) return v;
  }
  return null;
}

// ---------------------------------------------------------------- PostgREST
export const IDENT = /^[a-z_][a-z0-9_]{0,62}$/;

/** Cabeçalhos aceitos do cliente e repassados ao PostgREST. Os de perfil/esquema nunca passam. */
export function forwardableHeaders(h: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  const prefer = h.get("prefer");
  if (prefer) {
    const allowed = prefer.split(",").map((p) => p.trim())
      .filter((p) => /^(return=(representation|minimal|headers-only)|count=(exact|planned|estimated)|resolution=(merge|ignore)-duplicates|missing=default)$/.test(p));
    if (allowed.length) out.prefer = allowed.join(",");
  }
  const range = h.get("range");
  if (range && /^\d+-\d*$/.test(range)) { out.range = range; out["range-unit"] = "items"; }
  const accept = h.get("accept");
  if (accept && /^(application\/json|text\/csv|application\/vnd\.pgrst\.object\+json)$/.test(accept)) out.accept = accept;
  return out;
}

/** True se a query tem pelo menos um filtro (exigido em atualizar e excluir). */
export function hasFilter(search: URLSearchParams): boolean {
  for (const [k] of search) if (!["select", "order", "limit", "offset", "on_conflict", "columns"].includes(k)) return true;
  return false;
}

const OPERATOR = /^(not\.)?(eq|neq|gt|gte|lt|lte|like|ilike|match|imatch|in|is|isdistinct|fts|plfts|phfts|wfts|cs|cd|ov|sl|sr|nxr|nxl|adj)(\([a-z_]+\))?\./;

/** Converte {coluna: "eq.valor"} em query do PostgREST. Aceita "or"/"and" com a sintaxe do PostgREST. */
export function filtersToSearch(filters: Record<string, unknown> | undefined, search = new URLSearchParams()): URLSearchParams {
  for (const [col, v] of Object.entries(filters ?? {})) {
    if (!(IDENT.test(col) || col === "or" || col === "and" || /^[a-z_][a-z0-9_]*(->>?[a-z0-9_']+)+$/.test(col))) {
      throw new Error(`Filtro inválido: ${col}`);
    }
    const values = Array.isArray(v) ? v : [v];
    for (const one of values) {
      if (one === null || one === undefined) search.append(col, "is.null");
      else if (typeof one === "string" && OPERATOR.test(one)) search.append(col, one);
      else if (col === "or" || col === "and") search.append(col, String(one));
      else search.append(col, `eq.${String(one)}`);
    }
  }
  return search;
}

// ---------------------------------------------------------------- Agrupamento de tabelas por módulo
const GROUPS: [RegExp, string][] = [
  [/^(organizations|units|profiles|memberships|permission_catalog|role_permissions|member_permissions|platform_settings|audit_logs)$/, "Empresa, unidades e acessos"],
  [/^(financial_|daily_sales|sales_notebook|account_transfers|debts|renegotiations|card_|bank_statement|cost_centers|import_batches)/, "Financeiro"],
  [/^(sales|sale_|sales_|sellers|seller_|commercial_|commission_|store_traffic|shifts|sales_reps)/, "Comercial e vendas"],
  [/^(customers|customer_|crm_|loyalty_)/, "Clientes, CRM e fidelidade"],
  [/^(products|product_|stock_|deliver)/, "Produtos e estoque"],
  [/^(purchase_|suppliers|supplier_|collections|collection_|negotiations|brands)$|^(purchase_|supplier_|collection_)/, "Compras e fornecedores"],
  [/^(campaign|creative_|editorial_|marketing_|influencer|ad_|instagram_|brand_guidelines|competitor|vip_|canva_)/, "Marketing"],
  [/^(wa_)/, "WhatsApp"],
  [/^(ecommerce_)/, "E-commerce"],
  [/^(tasks|task_|calendar_|reminders|checklist_|projects|notes|inbox_items|announcement|notifications|business_calendar|time_entries)/, "Agenda, tarefas e produtividade"],
  [/^(employee|job_roles|performance_|time_off|training_)/, "Equipe"],
  [/^(library_|attachments|knowledge_)/, "Biblioteca"],
  [/^(partner|growth_|expansion_|strategic_|swot_|decision_log|kpi|action_plans|business_assets)/, "Sócios e estratégia"],
  [/^(ai_)/, "Inteligência Bambolê"],
  [/^(integration_|api_key)/, "Integrações"],
];

export function groupTables(names: string[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const n of [...names].sort()) {
    const g = GROUPS.find(([re]) => re.test(n))?.[1] ?? "Outros";
    (out[g] ??= []).push(n);
  }
  return out;
}
