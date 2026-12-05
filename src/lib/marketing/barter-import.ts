/**
 * Planilha do histórico de permutas: uma linha por pacote, divulgação, retirada ou crédito.
 * Colunas: influencer, tipo, data, fim, valor, descricao, formato, link.
 */
import { parseBRL } from "@/lib/format";
import { normalizeHeader, parseAnyDate, sha, type PreviewRow, type RawRow } from "@/lib/finance/import";

export type BarterKind = "pacote" | "divulgacao" | "retirada" | "credito";
export interface BarterImportRow {
  linha: number; influencer: string; tipo: BarterKind; data: string; fim: string | null; valor: number | null;
  descricao: string; formato: string | null; link: string | null; hash: string;
}

const KINDS: Record<string, BarterKind> = {
  pacote: "pacote", pacote_mensal: "pacote", mes: "pacote", permuta: "pacote",
  divulgacao: "divulgacao", divulgou: "divulgacao", post: "divulgacao", publicacao: "divulgacao", stories: "divulgacao",
  retirada: "retirada", retirou: "retirada", produto: "retirada", produtos: "retirada", desconto: "retirada",
  credito: "credito", credito_extra: "credito", bonus: "credito",
};
const pick = (r: RawRow, ...keys: string[]) => { for (const k of keys) if (r[k] !== undefined && r[k] !== "") return r[k]!; return ""; };

export function validateBarterRows(rows: RawRow[]): PreviewRow<BarterImportRow>[] {
  const seen = new Set<string>();
  return rows.map((r, i) => {
    const linha = i + 2;
    const errors: string[] = [];
    const influencer = pick(r, "influencer", "influenciadora", "nome").trim();
    const tipoRaw = pick(r, "tipo", "lancamento", "movimento");
    const tipo = KINDS[normalizeHeader(tipoRaw)];
    const dataRaw = pick(r, "data", "inicio", "data_inicio", "data_divulgacao");
    const data = parseAnyDate(dataRaw);
    const fimRaw = pick(r, "fim", "data_fim", "termino");
    const fim = parseAnyDate(fimRaw);
    const valorRaw = pick(r, "valor", "valor_permuta", "valor_retirado");
    const valor = valorRaw ? parseBRL(valorRaw) : null;
    const descricao = pick(r, "descricao", "o_que_divulgou", "produtos", "combinado", "observacoes").trim();
    if (influencer.length < 2) errors.push("Informe a influencer");
    if (!tipo) errors.push("Tipo deve ser pacote, divulgacao, retirada ou credito");
    if (!data) errors.push(tipo === "pacote" ? "Início do pacote inválido (DD/MM/AAAA)" : "Data inválida (DD/MM/AAAA)");
    if (fimRaw && !fim) errors.push("Fim inválido (DD/MM/AAAA)");
    if (tipo === "pacote" && data && fim && fim < data) errors.push("Fim antes do início");
    if (tipo === "pacote" && (valor === null || valor < 0)) errors.push("Informe o valor da permuta do pacote");
    if ((tipo === "retirada" || tipo === "credito") && (valor === null || valor <= 0)) errors.push("Informe o valor");
    if ((tipo === "divulgacao" || tipo === "retirada" || tipo === "credito") && descricao.length < 2) errors.push(tipo === "divulgacao" ? "Informe o que ela divulgou" : "Informe os produtos ou o motivo");
    if (errors.length) return { line: linha, status: "erro", errors, data: null, raw: r };
    const hash = sha(["barter", influencer.toLowerCase(), tipo, data, fim ?? "", valor === null ? "" : valor.toFixed(2), descricao.toLowerCase()].join("|"));
    const row: BarterImportRow = { linha, influencer, tipo: tipo!, data: data!, fim, valor, descricao, formato: pick(r, "formato") || null, link: pick(r, "link", "url") || null, hash };
    if (seen.has(hash)) return { line: linha, status: "duplicado", errors: ["Repetida no próprio arquivo"], data: row, raw: r };
    seen.add(hash);
    return { line: linha, status: "ok", errors: [], data: row, raw: r };
  });
}
