/**
 * Estoque Inteligente (BUSINESS_RULES.md §38–44): rótulos, regras puras de desconto e
 * leitura de planilha de produtos. Sem dependências de servidor (usado também no navegador).
 */
import { parseBRL, parseBRDate } from "../format";

export const OPERATION_KINDS: Record<string, { l: string; d: string; sign: "+" | "-" | "±" }> = {
  entrada: { l: "Entrada", d: "Compra avulsa, bonificação, consignação", sign: "+" },
  saida: { l: "Saída", d: "Perda, avaria, furto, uso interno, brinde", sign: "-" },
  transferencia: { l: "Transferência", d: "Entre unidades", sign: "±" },
  devolucao_fornecedor: { l: "Devolução ao fornecedor", d: "Peças devolvidas à marca", sign: "-" },
  devolucao_cliente: { l: "Devolução de cliente", d: "Sem venda registrada na plataforma (vendas registradas: use Comercial › Devoluções)", sign: "+" },
  troca: { l: "Troca", d: "Cliente devolve uma peça e leva outra", sign: "±" },
  ajuste: { l: "Ajuste de saldo", d: "Correção com motivo (permissão de ajuste)", sign: "±" },
};
export const ENTRY_REASONS: [string, string][] = [["compra_avulsa", "Compra avulsa"], ["bonificacao", "Bonificação"], ["consignacao", "Consignação"], ["saldo_inicial", "Saldo inicial"], ["outro", "Outro"]];
export const EXIT_REASONS: [string, string][] = [["avaria", "Avaria/defeito"], ["perda", "Perda"], ["furto", "Furto"], ["uso_interno", "Uso interno/vitrine"], ["brinde", "Brinde/doação"], ["amostra", "Amostra/fotos"], ["outro", "Outro"]];
export const MOVEMENT_REASONS: Record<string, string> = {
  venda: "Venda", cancelamento_venda: "Cancelamento de venda", devolucao: "Devolução de cliente", troca: "Troca", recebimento_compra: "Recebimento de compra",
  ajuste: "Ajuste", importacao: "Importação", entrada: "Entrada", saida: "Saída", transferencia: "Transferência", devolucao_fornecedor: "Devolução ao fornecedor", inventario: "Inventário",
};
export const RESERVATION_REASONS: Record<string, string> = { cliente: "Cliente", ecommerce: "Pedido do site", whatsapp: "WhatsApp", condicional: "Condicional", vitrine: "Vitrine/fotos", outro: "Outro" };
export const AGE_BUCKETS = ["Até 30 dias", "31 a 60 dias", "61 a 90 dias", "91 a 180 dias", "Mais de 180 dias"];
export const SIZES = ["PM", "RN", "P", "M", "G", "GG", "1", "2", "3", "4", "6", "8", "10", "12", "14", "16"];

/** Ordem de tamanhos do infantil (bebê → juvenil); desconhecidos vão para o fim. */
export function sizeRank(s: string | null | undefined): number {
  const i = SIZES.indexOf((s ?? "").trim().toUpperCase());
  return i < 0 ? 999 : i;
}

/**
 * Desconto máximo (%) que mantém a margem de contribuição mínima.
 * MC após desconto = preço×(1−d)×(1−v) − custo ≥ m × preço×(1−d)  ⇒  d ≤ 1 − custo ÷ (preço × (1 − v − m))
 */
export function maxDiscountPct(cost: number | null, price: number | null, variablePct: number | null, minMarginPct: number): number | null {
  if (cost === null || price === null || price <= 0 || variablePct === null) return null;
  const base = price * (1 - variablePct / 100 - minMarginPct / 100);
  if (base <= 0) return 0;
  return Math.max(0, Math.round((1 - cost / base) * 1000) / 10);
}
/** Margem de contribuição (%) a um preço, já descontados custos variáveis. */
export function contributionPct(cost: number | null, price: number | null, variablePct: number | null): number | null {
  if (cost === null || price === null || price <= 0 || variablePct === null) return null;
  return Math.round(((price * (1 - variablePct / 100) - cost) / price) * 1000) / 10;
}

/** Gera as variações de uma grade (tamanho × cor) com SKU derivado. */
export function buildGrade(baseSku: string, sizes: string[], colors: string[]): { sku: string; size: string | null; color: string | null }[] {
  const slug = (v: string) => v.normalize("NFD").replace(/[^\w]+/g, "").toUpperCase().slice(0, 8);
  const cs = colors.length ? colors : [null];
  const ss = sizes.length ? [...sizes].sort((a, b) => sizeRank(a) - sizeRank(b)) : [null];
  return ss.flatMap((s) => cs.map((c) => ({ sku: [baseSku.trim().toUpperCase(), s ? slug(s) : null, c ? slug(c) : null].filter(Boolean).join("-"), size: s, color: c })));
}

// ------------------------------------------------------------------ importação
export const PRODUCT_COLUMNS: Record<string, string[]> = {
  external_id: ["id_externo", "id_erp", "codigo_erp", "id_produto", "id"],
  sku: ["sku", "referencia", "ref", "codigo", "cod", "codigo_produto"],
  barcode: ["codigo_de_barras", "codigo_barras", "ean", "gtin", "barras"],
  name: ["nome", "produto", "descricao_produto", "nome_produto", "titulo"],
  brand: ["marca", "fabricante"],
  supplier: ["fornecedor"],
  collection: ["colecao"],
  category: ["categoria", "departamento"],
  subcategory: ["subcategoria", "sub_categoria"],
  model_code: ["modelo", "codigo_modelo", "grade", "produto_pai", "sku_pai"],
  size: ["tamanho", "tam"],
  color: ["cor"],
  cost: ["custo", "preco_custo", "custo_unitario", "valor_custo"],
  price: ["preco", "preco_venda", "valor_venda", "preco_de_venda", "valor"],
  promo_price: ["preco_promocional", "promocional", "preco_promo"],
  quantity: ["quantidade", "qtd", "estoque", "saldo", "qtde"],
  location: ["localizacao", "local", "prateleira", "endereco"],
  min_qty: ["estoque_minimo", "minimo", "qtd_minima"],
  entry_date: ["data_entrada", "entrada", "data_de_entrada"],
  description: ["descricao", "detalhes", "observacoes"],
};
export const PRODUCT_TEMPLATE_HEADERS = ["sku", "codigo_de_barras", "nome", "marca", "fornecedor", "colecao", "categoria", "subcategoria", "modelo", "tamanho", "cor",
  "custo", "preco_venda", "preco_promocional", "quantidade", "localizacao", "estoque_minimo", "data_entrada", "descricao"];

export interface ProductImportRow {
  external_id: string | null; sku: string | null; barcode: string | null; name: string | null; brand: string | null; supplier: string | null; collection: string | null;
  category: string | null; subcategory: string | null; model_code: string | null; size: string | null; color: string | null;
  cost: number | null; price: number | null; promo_price: number | null; quantity: number | null; location: string | null; min_qty: number | null;
  entry_date: string | null; description: string | null;
}
export interface ProductPreview { line: number; status: "ok" | "erro" | "duplicado_arquivo"; errors: string[]; warnings: string[]; data: ProductImportRow | null }

export function buildProductPreview(rows: Record<string, string>[]): { rows: ProductPreview[]; summary: { ok: number; erro: number; duplicado: number; pecas: number } } {
  const pick = (r: Record<string, string>, k: string) => { for (const c of PRODUCT_COLUMNS[k]!) if (r[c] !== undefined && String(r[c]).trim() !== "") return String(r[c]).trim(); return ""; };
  const seen = new Map<string, number>();
  const out = rows.map((r, i): ProductPreview => {
    const line = i + 2, errors: string[] = [], warnings: string[] = [];
    const sku = pick(r, "sku"), barcode = pick(r, "barcode").replace(/\s/g, ""), ext = pick(r, "external_id"), name = pick(r, "name");
    if (!sku && !barcode && !ext) errors.push("Sem SKU, código de barras ou id externo.");
    if (barcode && !/^[0-9A-Za-z-]{4,32}$/.test(barcode)) errors.push(`Código de barras inválido: ${barcode}`);
    const num = (k: string, label: string, int = false) => {
      const raw = pick(r, k); if (!raw) return null;
      const n = parseBRL(raw);
      if (n === null || n < 0 || (int && !Number.isInteger(n))) { errors.push(`${label} inválido: ${raw}`); return null; }
      return n;
    };
    const cost = num("cost", "Custo"), price = num("price", "Preço"), promo = num("promo_price", "Preço promocional"), qty = num("quantity", "Quantidade", true), min = num("min_qty", "Estoque mínimo", true);
    if (cost !== null && price !== null && price > 0 && cost >= price) warnings.push("Custo maior ou igual ao preço.");
    if (promo !== null && price !== null && promo >= price) warnings.push("Preço promocional não é menor que o preço.");
    if (!name) warnings.push("Sem nome: só atualiza produto já existente.");
    const dRaw = pick(r, "entry_date"), d = dRaw ? parseBRDate(dRaw) ?? (/^\d{4}-\d{2}-\d{2}/.test(dRaw) ? dRaw.slice(0, 10) : null) : null;
    if (dRaw && !d) warnings.push(`Data de entrada não reconhecida: ${dRaw}`);
    const key = ext ? `e:${ext}` : barcode ? `b:${barcode}` : `s:${sku.toLowerCase()}`;
    if (seen.has(key)) return { line, status: "duplicado_arquivo", errors: [`Repete a linha ${seen.get(key)}.`], warnings, data: null };
    seen.set(key, line);
    if (errors.length) return { line, status: "erro", errors, warnings, data: null };
    const t = (k: string) => pick(r, k) || null;
    return { line, status: "ok", errors, warnings, data: {
      external_id: ext || null, sku: sku || null, barcode: barcode || null, name: name || null, brand: t("brand"), supplier: t("supplier"), collection: t("collection"),
      category: t("category"), subcategory: t("subcategory"), model_code: t("model_code"), size: pick(r, "size").toUpperCase() || null, color: t("color"),
      cost, price, promo_price: promo, quantity: qty, location: t("location"), min_qty: min, entry_date: d, description: t("description") } };
  });
  return { rows: out, summary: { ok: out.filter((x) => x.status === "ok").length, erro: out.filter((x) => x.status === "erro").length,
    duplicado: out.filter((x) => x.status === "duplicado_arquivo").length, pecas: out.reduce((a, x) => a + (x.data?.quantity ?? 0), 0) } };
}
