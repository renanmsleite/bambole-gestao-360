/**
 * Conteúdo de anúncios com IA — regra de ouro: nada além do que está cadastrado.
 * Os fatos saem do cadastro (produto, marca, categoria, cores, tamanhos, descrição registrada).
 * A resposta da IA passa por uma checagem que remove características sem fonte e frases com
 * informação técnica (tecido, composição, medidas, peso, percentuais) ausente dos fatos.
 */

export type Facts = Record<string, string>;
export type Suggestion = {
  nome: string; descricao: string; titulo_seo: string; meta_description: string;
  caracteristicas: { label: string; value: string; fonte: string }[]; relacionados: string[];
};

export const FACT_LABEL: Record<string, string> = {
  nome: "Nome cadastrado", marca: "Marca", categoria: "Categoria", subcategoria: "Subcategoria", cores: "Cores", tamanhos: "Tamanhos",
  colecao: "Coleção", modelo: "Modelo", descricao_cadastrada: "Descrição cadastrada", preco: "Preço", publico: "Público",
};

export function buildFacts(p: { names: string[]; brand?: string | null; category?: string | null; subcategory?: string | null; colors: (string | null)[]; sizes: (string | null)[];
  collection?: string | null; model?: string | null; description?: string | null; price?: number | null; audience?: string | null }): Facts {
  const uniq = (a: (string | null)[]) => [...new Set(a.filter((x): x is string => !!x && !!x.trim()).map((x) => x.trim()))];
  const f: Facts = {};
  const base = commonPrefix(p.names);
  if (base) f.nome = base;
  if (p.brand) f.marca = p.brand.trim();
  if (p.category) f.categoria = p.category.trim();
  if (p.subcategory) f.subcategoria = p.subcategory.trim();
  const cores = uniq(p.colors), tam = sortSizes(uniq(p.sizes));
  if (cores.length) f.cores = cores.join(", ");
  if (tam.length) f.tamanhos = tam.join(", ");
  if (p.collection) f.colecao = p.collection.trim();
  if (p.model) f.modelo = p.model.trim();
  if (p.description?.trim()) f.descricao_cadastrada = p.description.trim().slice(0, 2000);
  if (p.price) f.preco = p.price.toFixed(2).replace(".", ",");
  if (p.audience) f.publico = p.audience.trim();
  return f;
}

/** Prefixo comum dos nomes das variações ("Vestido Floral Azul 4" + "Vestido Floral Rosa 6" → "Vestido Floral"). */
export function commonPrefix(names: string[]): string {
  const clean = names.map((n) => n.trim()).filter(Boolean);
  if (!clean.length) return "";
  if (clean.length === 1) return clean[0]!;
  const words = clean.map((n) => n.split(/\s+/));
  const out: string[] = [];
  for (let i = 0; i < words[0]!.length; i++) { const w = words[0]![i]!; if (words.every((x) => x[i]?.toLowerCase() === w.toLowerCase())) out.push(w); else break; }
  return out.join(" ") || clean[0]!;
}

const SIZE_ORDER = ["RN", "PP", "P", "M", "G", "GG", "XG", "1", "2", "3", "4", "6", "8", "10", "12", "14", "16"];
export function sortSizes(s: string[]): string[] {
  return [...s].sort((a, b) => { const ia = SIZE_ORDER.indexOf(a.toUpperCase()), ib = SIZE_ORDER.indexOf(b.toUpperCase());
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b, "pt-BR", { numeric: true }); });
}

/** Termos técnicos que só podem aparecer se constarem nos fatos. */
export const TECH_TERMS = ["algodão", "algodao", "poliéster", "poliester", "elastano", "viscose", "linho", "modal", "suedine", "moletom", "malha", "tricô", "trico", "jeans", "sarja",
  "cotton", "lycra", "nylon", "náilon", "seda", "lã", "couro", "sintético", "tecido", "composição", "composicao", "forro", "forrado", "hipoalergênico", "hipoalergenico", "antialérgico",
  "antialergico", "proteção uv", "fps", "impermeável", "impermeavel", "térmico", "termico", "orgânico", "organico", "100%", "dry fit", "fio "];
const UNIT_RE = /\b\d+([.,]\d+)?\s?(cm|mm|m|kg|g|gr|ml|l|%)(?![a-zà-ú])/i;

function norm(t: string) { return t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); }

/** Retorna os termos técnicos de `text` que não aparecem em nenhum fato. */
export function unsupportedClaims(text: string, facts: Facts): string[] {
  const hay = norm(Object.values(facts).join(" \n "));
  const t = norm(text);
  const found = new Set<string>();
  for (const term of TECH_TERMS) { const n = norm(term); if (t.includes(n) && !hay.includes(n)) found.add(term.trim()); }
  const m = text.match(new RegExp(UNIT_RE.source, "gi")) ?? [];
  for (const x of m) if (!hay.includes(norm(x).replace(/\s/g, "")) && !hay.includes(norm(x))) found.add(x.trim());
  return [...found];
}

/** Remove frases que contenham afirmações sem fonte. */
export function stripUnsupported(text: string, facts: Facts): { text: string; removed: string[] } {
  const sentences = text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
  const kept: string[] = [], removed: string[] = [];
  for (const s of sentences) (unsupportedClaims(s, facts).length ? removed : kept).push(s);
  return { text: kept.join(" "), removed };
}

export function clamp(t: string, max: number): string {
  const s = t.replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1); const sp = cut.lastIndexOf(" ");
  return `${(sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[,;:\-–]+$/, "")}…`;
}

/** Checagem final da sugestão (IA ou regras). */
export function guardSuggestion(s: Partial<Suggestion>, facts: Facts, candidates: string[]): { content: Suggestion; warnings: string[] } {
  const warnings: string[] = [];
  const fix = (field: string, v: string | undefined, max: number) => {
    let t = (v ?? "").toString();
    const claims = unsupportedClaims(t, facts);
    if (claims.length) { const r = stripUnsupported(t, facts); t = r.text; warnings.push(`${field}: removido trecho com informação não cadastrada (${claims.join(", ")}).`); }
    return clamp(t, max);
  };
  const nome = fix("Nome", s.nome || facts.nome || "", 120);
  const descricao = fix("Descrição", s.descricao, 3000);
  const titulo = fix("Título SEO", s.titulo_seo || nome, 65);
  const meta = fix("Meta description", s.meta_description, 155);
  const caracteristicas = (s.caracteristicas ?? []).filter((c) => {
    const src = facts[c?.fonte ?? ""];
    const ok = !!src && !!c.value && norm(src).includes(norm(String(c.value)).slice(0, 40));
    if (!ok && c?.label) warnings.push(`Característica "${c.label}" descartada: sem correspondência no cadastro.`);
    return ok;
  }).map((c) => ({ label: clamp(c.label, 40), value: clamp(String(c.value), 120), fonte: c.fonte }));
  const relacionados = [...new Set((s.relacionados ?? []).filter((id) => candidates.includes(id)))].slice(0, 8);
  if ((s.relacionados ?? []).some((id) => !candidates.includes(id))) warnings.push("Sugestões de relacionados fora do catálogo foram ignoradas.");
  if (!descricao) warnings.push("Descrição vazia: complete o cadastro do produto (descrição, categoria, marca) para melhorar o texto.");
  return { content: { nome, descricao, titulo_seo: titulo, meta_description: meta, caracteristicas, relacionados }, warnings };
}

/** Sugestão sem IA, montada só com os fatos (usada quando não há chave da Anthropic). */
export function ruleSuggestion(facts: Facts, related: string[]): Suggestion {
  const nome = [facts.nome, facts.marca && !norm(facts.nome ?? "").includes(norm(facts.marca)) ? facts.marca : null].filter(Boolean).join(" ") || "Produto";
  const parts = [
    facts.descricao_cadastrada,
    facts.cores ? `Disponível nas cores: ${facts.cores}.` : null,
    facts.tamanhos ? `Tamanhos: ${facts.tamanhos}.` : null,
    facts.marca ? `Marca ${facts.marca}.` : null,
    facts.colecao ? `Coleção ${facts.colecao}.` : null,
  ].filter(Boolean);
  const cat = facts.subcategoria || facts.categoria;
  const caracteristicas = (["marca", "categoria", "subcategoria", "cores", "tamanhos", "colecao"] as const)
    .filter((k) => facts[k]).map((k) => ({ label: FACT_LABEL[k]!, value: facts[k]!, fonte: k }));
  return {
    nome, descricao: parts.join(" "), titulo_seo: [nome, cat && !norm(nome).includes(norm(cat)) ? cat : null, "Bambolê"].filter(Boolean).join(" | "),
    meta_description: [`${nome}${facts.marca ? ` ${facts.marca}` : ""}`, facts.tamanhos ? `nos tamanhos ${facts.tamanhos}` : null, "na Bambolê Moda Infantil."].filter(Boolean).join(" "),
    caracteristicas, relacionados: related.slice(0, 4),
  };
}

export function slugify(t: string): string {
  return t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
}

export const AI_SYSTEM = `Você escreve anúncios para a loja virtual da Bambolê Moda Infantil (roupas e brinquedos infantis, Jaboticabal/SP).
REGRAS INEGOCIÁVEIS:
1. Use SOMENTE os fatos fornecidos. Não invente composição, tecido, materiais, medidas, peso, idade recomendada, cuidados de lavagem, certificações ou qualquer informação técnica.
2. Se um fato não foi fornecido, não mencione o assunto. Prefira um texto mais curto a um texto inventado.
3. Cada característica deve citar em "fonte" a chave exata do fato de onde saiu, e "value" deve repetir o conteúdo desse fato.
4. Relacionados: escolha apenas IDs da lista de candidatos.
5. Tom acolhedor, claro, em português do Brasil, sem exageros ("o melhor do mundo") e sem emojis.
Responda SOMENTE JSON:
{"nome":"até 120 caracteres","descricao":"2 a 4 parágrafos curtos","titulo_seo":"até 60 caracteres","meta_description":"até 155 caracteres","caracteristicas":[{"label":"...","value":"...","fonte":"chave do fato"}],"relacionados":["id"]}`;
