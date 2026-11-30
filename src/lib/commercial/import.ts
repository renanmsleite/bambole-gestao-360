/**
 * Importação de vendas do ERP por planilha (BUSINESS_RULES.md §24).
 * Uma linha por item; linhas com o mesmo número de documento formam uma venda.
 * Funções puras: a leitura do arquivo fica em lib/finance/import.ts (readSpreadsheet).
 */
import { parseBRL, parseBRDate } from "../format";
import type { PaymentMethod } from "../schemas";

export type RawRow = Record<string, string>;

/** Sinônimos de cabeçalho aceitos (cabeçalhos já normalizados: minúsculas, sem acento, "_"). */
export const SALE_COLUMNS: Record<string, string[]> = {
  external_id: ["documento", "numero", "num_venda", "numero_venda", "nf", "nota", "nota_fiscal", "cupom", "pedido", "venda", "id_venda", "codigo_venda"],
  date: ["data", "data_venda", "data_da_venda", "emissao", "data_emissao", "dt_venda"],
  time: ["hora", "horario", "hora_venda"],
  customer_name: ["cliente", "nome_cliente", "nome_do_cliente", "comprador"],
  customer_phone: ["telefone", "celular", "whatsapp", "fone", "telefone_cliente"],
  seller_name: ["vendedor", "vendedora", "atendente", "nome_vendedor"],
  channel_name: ["canal", "origem", "canal_venda", "canal_de_venda"],
  campaign_name: ["campanha", "promocao", "acao"],
  payment_method: ["forma_pagamento", "forma_de_pagamento", "pagamento", "meio_pagamento", "forma"],
  installments: ["parcelas", "qtd_parcelas", "parcelamento", "n_parcelas"],
  sale_discount: ["desconto_venda", "desconto_total", "desconto_pedido", "desconto_nota"],
  description: ["produto", "descricao", "item", "descricao_produto", "nome_produto"],
  sku: ["sku", "codigo", "codigo_produto", "referencia", "ref", "cod_produto", "ean", "codigo_barras"],
  brand_name: ["marca", "fabricante", "grife"],
  category: ["categoria", "grupo", "departamento", "subgrupo", "linha"],
  size: ["tamanho", "tam", "grade"],
  color: ["cor"],
  quantity: ["quantidade", "qtd", "qtde", "quant"],
  unit_price: ["preco", "preco_unitario", "valor_unitario", "preco_venda", "vl_unitario", "valor_unit"],
  list_price: ["preco_tabela", "preco_original", "preco_de", "preco_cheio"],
  item_discount: ["desconto_item", "desconto", "desconto_produto"],
  line_total: ["valor_total", "total_item", "total", "valor_item", "vl_total"],
  unit_cost: ["custo", "custo_unitario", "preco_custo", "vl_custo"],
};
export const SALE_TEMPLATE_HEADERS = ["documento", "data", "hora", "cliente", "telefone", "vendedor", "canal", "campanha", "forma_pagamento", "parcelas",
  "desconto_venda", "produto", "sku", "marca", "categoria", "tamanho", "cor", "quantidade", "preco_unitario", "preco_tabela", "custo_unitario"];

const pick = (r: RawRow, key: keyof typeof SALE_COLUMNS) => { for (const k of SALE_COLUMNS[key]!) if (r[k] !== undefined && r[k] !== "") return r[k]!.trim(); return ""; };

export function parsePaymentMethod(v: string): PaymentMethod | null {
  const s = v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  if (!s) return null;
  if (/pix/.test(s)) return "pix";
  if (/dinheiro|especie|cash/.test(s)) return "dinheiro";
  if (/debito/.test(s)) return "cartao_debito";
  if (/credito|cartao|visa|master|elo|amex/.test(s)) return "cartao_credito";
  if (/boleto/.test(s)) return "boleto";
  if (/crediario|carne|fiado|promissoria/.test(s)) return "crediario";
  if (/transfer|ted|doc\b/.test(s)) return "transferencia";
  if (/vale|outro/.test(s)) return "outro";
  return null;
}

export function parseDate(v: string): string | null {
  if (!v) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
  const br = parseBRDate(v.slice(0, 10));
  if (br) return br;
  if (/^\d{5}(\.\d+)?$/.test(v)) return new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(v)) * 86400000).toISOString().slice(0, 10);
  return null;
}
export function parseTime(v: string): string | null {
  const m = v.match(/(\d{1,2}):(\d{2})/);
  if (m) { const h = Number(m[1]), mi = Number(m[2]); return h < 24 && mi < 60 ? `${String(h).padStart(2, "0")}:${m[2]}` : null; }
  if (/^0?\.\d+$/.test(v)) { const t = Math.round(Number(v) * 1440); return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`; }
  return null;
}

export interface ImportItem { description: string; sku: string | null; brand_name: string | null; category: string | null; size: string | null; color: string | null;
  quantity: number; unit_price: number; list_price: number | null; unit_cost: number | null }
export interface ImportSale { external_id: string | null; date: string; time: string | null; customer_name: string | null; customer_phone: string | null;
  seller_name: string | null; channel_name: string | null; campaign_name: string | null; payment_method: PaymentMethod; installments: number; discount: number; items: ImportItem[] }
export interface SalePreview { key: string; lines: number[]; status: "ok" | "erro" | "duplicado"; errors: string[]; warnings: string[]; sale: ImportSale | null; total: number }

/** Agrupa linhas em vendas e valida. `existing` = documentos já importados (duplicados). */
export function buildSalesPreview(rows: RawRow[], existing: Set<string> = new Set()): { sales: SalePreview[]; warnings: string[] } {
  const warnings: string[] = [];
  const hasDoc = rows.some((r) => pick(r, "external_id"));
  if (!hasDoc) warnings.push("A planilha não tem coluna de documento/número da venda: cada linha será tratada como uma venda, e reimportar o arquivo não terá proteção contra duplicidade.");
  const groups = new Map<string, { lines: number[]; rows: RawRow[] }>();
  rows.forEach((r, idx) => {
    const key = hasDoc ? pick(r, "external_id") || `__sem_doc_${idx}` : `__linha_${idx}`;
    const g = groups.get(key) ?? { lines: [], rows: [] };
    g.lines.push(idx + 2); g.rows.push(r); groups.set(key, g);
  });
  const sales: SalePreview[] = [];
  for (const [key, g] of groups) {
    const errors: string[] = [], warns: string[] = [];
    const first = g.rows[0]!;
    const external_id = key.startsWith("__") ? null : key;
    const date = parseDate(pick(first, "date"));
    if (!date) errors.push("Data ausente ou inválida.");
    const time = parseTime(pick(first, "time"));
    const pmRaw = pick(first, "payment_method");
    let payment_method = parsePaymentMethod(pmRaw);
    if (!payment_method) {
      if (pmRaw) errors.push(`Forma de pagamento não reconhecida: "${pmRaw}".`);
      else { payment_method = "outro"; warns.push("Sem forma de pagamento: importada como \"Outro\"."); }
    }
    const items: ImportItem[] = [];
    g.rows.forEach((r, i) => {
      const line = g.lines[i];
      const quantity = Number((pick(r, "quantity") || "1").replace(",", "."));
      let unit = parseBRL(pick(r, "unit_price"));
      const lineTotal = parseBRL(pick(r, "line_total"));
      if (unit === null && lineTotal !== null && quantity > 0) unit = Math.round((lineTotal / quantity) * 100) / 100;
      const disc = parseBRL(pick(r, "item_discount")) ?? 0;
      let list = parseBRL(pick(r, "list_price"));
      if (disc > 0 && unit !== null && quantity > 0) { list = list ?? unit; unit = Math.round((unit - disc / quantity) * 100) / 100; }
      const description = pick(r, "description") || pick(r, "sku");
      if (!description) errors.push(`Linha ${line}: produto sem descrição.`);
      if (!Number.isInteger(quantity) || quantity <= 0) errors.push(`Linha ${line}: quantidade inválida.`);
      if (unit === null || unit < 0) errors.push(`Linha ${line}: preço inválido.`);
      items.push({ description: description.slice(0, 160), sku: pick(r, "sku") || null, brand_name: pick(r, "brand_name") || null, category: pick(r, "category") || null,
        size: pick(r, "size") || null, color: pick(r, "color") || null, quantity, unit_price: unit ?? 0, list_price: list, unit_cost: parseBRL(pick(r, "unit_cost")) });
    });
    const subtotal = items.reduce((a, it) => a + it.quantity * it.unit_price, 0);
    const discount = g.rows.map((r) => parseBRL(pick(r, "sale_discount"))).find((d) => d !== null) ?? 0;
    if (discount < 0 || discount > subtotal + 0.001) errors.push("Desconto da venda maior que o subtotal.");
    const installments = Math.max(1, Math.min(24, Number(pick(first, "installments") || "1") || 1));
    if (!time && date) warns.push("Sem hora: a venda não entra na análise de horários.");
    const sale: ImportSale | null = errors.length ? null : {
      external_id, date: date!, time, customer_name: pick(first, "customer_name") || null, customer_phone: pick(first, "customer_phone") || null,
      seller_name: pick(first, "seller_name") || null, channel_name: pick(first, "channel_name") || null, campaign_name: pick(first, "campaign_name") || null,
      payment_method: payment_method!, installments, discount, items };
    const dup = external_id !== null && existing.has(external_id);
    sales.push({ key, lines: g.lines, status: errors.length ? "erro" : dup ? "duplicado" : "ok", errors, warnings: warns, sale, total: Math.round((subtotal - discount) * 100) / 100 });
  }
  return { sales, warnings };
}
