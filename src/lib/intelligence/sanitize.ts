// Minimização de dados antes de enviar à IA: remove contatos, documentos e segredos; reduz listas e textos.

const SENSITIVE = /(phone|telefone|celular|whats(app)?_?(number|id)?$|wa_id|e_?mail|cpf|cnpj|document|documento|rg$|address|endereco|cep|instagram|birth|nascimento|token|secret|password|senha|api_?key|pix_?key|chave|bank|agencia|conta_?numero|iban|salary|salario|compensation|remuneracao|ip$|user_agent)/i;
const NAME_KEYS = /^(name|nome|cliente|customer|customer_name|full_name|responsavel)$/i;
const ID_KEYS = /(^id$|_id$|^uuid$)/i;

export type SanitizeOptions = { maxArray?: number; maxString?: number; maxDepth?: number; maskNames?: boolean; keepIds?: boolean };

/** "Mariana Souza Lima" → "Mariana L." (primeiro nome e inicial do último sobrenome). */
export function maskName(v: string): string {
  const parts = v.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return parts[0] ?? "";
  return `${parts[0]} ${parts[parts.length - 1]![0]!.toUpperCase()}.`;
}

export function sanitize(value: unknown, opts: SanitizeOptions = {}, depth = 0, key = ""): unknown {
  const { maxArray = 15, maxString = 300, maxDepth = 6, maskNames = false, keepIds = false } = opts;
  if (value === null || value === undefined) return value;
  if (typeof value === "number") return Number.isFinite(value) ? Math.round(value * 100) / 100 : null;
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const n = Number(value);
    if (value.trim() !== "" && /^-?\d+(\.\d+)?$/.test(value) && Number.isFinite(n)) return Math.round(n * 100) / 100;
    if (maskNames && NAME_KEYS.test(key)) return maskName(value);
    return value.length > maxString ? `${value.slice(0, maxString)}…` : value;
  }
  if (depth >= maxDepth) return "[…]";
  if (Array.isArray(value)) {
    const out = value.slice(0, maxArray).map((v) => sanitize(v, opts, depth + 1, key));
    if (value.length > maxArray) out.push(`(+${value.length - maxArray} itens omitidos)`);
    return out;
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE.test(k)) continue;
      if (!keepIds && ID_KEYS.test(k)) continue;
      out[k] = sanitize(v, opts, depth + 1, k);
    }
    return out;
  }
  return null;
}

/** JSON compacto dentro de um limite de caracteres, reduzindo o tamanho das listas até caber. */
export function compactJson(value: unknown, maxChars = 6000, opts: SanitizeOptions = {}): string {
  for (const maxArray of [opts.maxArray ?? 15, 10, 6, 3, 1]) {
    const s = JSON.stringify(sanitize(value, { ...opts, maxArray }));
    if (s.length <= maxChars) return s;
  }
  const s = JSON.stringify(sanitize(value, { ...opts, maxArray: 1, maxString: 80 }));
  return s.length > maxChars ? `${s.slice(0, maxChars)}…(truncado)` : s;
}
