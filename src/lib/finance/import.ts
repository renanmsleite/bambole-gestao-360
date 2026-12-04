/**
 * Importação de planilhas (CSV e XLSX) com validação, prévia e deduplicação.
 * Usado no servidor (server actions). Modelos de colunas documentados em BUSINESS_RULES.md §11.
 */
import { createHash } from "node:crypto";
import Papa from "papaparse";
import ExcelJS from "exceljs";
import { parseBRL, parseBRDate } from "@/lib/format";

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 2000;

export type RawRow = Record<string, string>;

export const normalizeHeader = (h: string) =>
  h.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

function cellToString(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    const o = v as { text?: string; result?: unknown; richText?: { text: string }[] };
    if (o.richText) return o.richText.map((t) => t.text).join("");
    if (o.result !== undefined) return cellToString(o.result);
    if (o.text !== undefined) return String(o.text);
  }
  return String(v).trim();
}

/** Lê o arquivo e devolve linhas com cabeçalhos normalizados. */
export async function readSpreadsheet(fileName: string, buffer: ArrayBuffer, maxRows: number = MAX_IMPORT_ROWS): Promise<RawRow[]> {
  if (buffer.byteLength > MAX_IMPORT_BYTES) throw new Error("Arquivo maior que 5 MB.");
  const lower = fileName.toLowerCase();
  let rows: RawRow[] = [];
  if (lower.endsWith(".csv") || lower.endsWith(".txt")) {
    let text = new TextDecoder("utf-8").decode(buffer);
    if (text.includes("�")) text = new TextDecoder("latin1").decode(buffer); // planilhas antigas do Excel
    const parsed = Papa.parse<Record<string, string>>(text.replace(/^﻿/, ""), {
      header: true, skipEmptyLines: "greedy", transformHeader: normalizeHeader, delimitersToGuess: [";", ",", "\t", "|"],
    });
    rows = parsed.data.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, String(v ?? "").trim()])));
  } else if (lower.endsWith(".xlsx")) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);
    const ws = wb.worksheets[0];
    if (!ws) throw new Error("Planilha vazia.");
    const headers: string[] = [];
    ws.getRow(1).eachCell({ includeEmpty: true }, (c, col) => { headers[col] = normalizeHeader(cellToString(c.value)); });
    ws.eachRow((row, n) => {
      if (n === 1) return;
      const obj: RawRow = {};
      headers.forEach((h, col) => { if (h) obj[h] = cellToString(row.getCell(col).value); });
      if (Object.values(obj).some((v) => v !== "")) rows.push(obj);
    });
  } else {
    throw new Error("Formato não suportado. Use .csv ou .xlsx.");
  }
  if (rows.length > maxRows) throw new Error(`Máximo de ${maxRows.toLocaleString("pt-BR")} linhas por importação.`);
  return rows;
}

const pick = (r: RawRow, ...keys: string[]) => { for (const k of keys) if (r[k] !== undefined && r[k] !== "") return r[k]!; return ""; };

/** Datas: DD/MM/AAAA, AAAA-MM-DD ou número serial do Excel. */
export function parseAnyDate(v: string): string | null {
  if (!v) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
  const br = parseBRDate(v.slice(0, 10));
  if (br) return br;
  if (/^\d{5}$/.test(v)) { // serial Excel (base 1899-12-30)
    const d = new Date(Date.UTC(1899, 11, 30) + Number(v) * 86400000);
    return d.toISOString().slice(0, 10);
  }
  return null;
}

export const sha = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 32);

// ------------------------------------------------------------------ Títulos (pagar/receber)
export interface TitleRow {
  line: number; description: string; amount: number; due_date: string; issue_date: string | null; competence_date: string | null;
  counterparty: string | null; category: string | null; cost_center: string | null; document_number: string | null;
  barcode: string | null; notes: string | null; hash: string;
  /** Histórico: já pago/recebido nesta data (entra como liquidado, sem virar conta em atraso). */
  paid_at: string | null; account: string | null; payment_method: string | null;
}

const METHODS: Record<string, string> = {
  dinheiro: "dinheiro", especie: "dinheiro", pix: "pix", debito: "cartao_debito", cartao_debito: "cartao_debito", cartao_de_debito: "cartao_debito",
  credito: "cartao_credito", cartao_credito: "cartao_credito", cartao_de_credito: "cartao_credito", cartao: "cartao_credito",
  boleto: "boleto", transferencia: "transferencia", ted: "transferencia", doc: "transferencia", deposito: "transferencia",
  crediario: "crediario", outro: "outro", outros: "outro",
};
/** Forma de pagamento escrita na planilha → valor do sistema (null se vazio; "?" se não reconhecida). */
export function parseMethod(v: string): string | null {
  if (!v) return null;
  return METHODS[normalizeHeader(v)] ?? "?";
}
export interface PreviewRow<T> { line: number; status: "ok" | "erro" | "duplicado"; errors: string[]; data: T | null; raw: RawRow }

export function validateTitles(rows: RawRow[], kind: "pagar" | "receber"): PreviewRow<TitleRow>[] {
  const seen = new Set<string>();
  return rows.map((r, i) => {
    const line = i + 2;
    const errors: string[] = [];
    const description = pick(r, "descricao", "historico", "description");
    const amount = parseBRL(pick(r, "valor", "valor_original", "amount"));
    const paidRaw = pick(r, "pago_em", "data_pagamento", "data_de_pagamento", "recebido_em", "data_recebimento", "data_de_recebimento", "pagamento", "recebimento");
    const paid = parseAnyDate(paidRaw);
    // No histórico o vencimento é opcional: sem ele, vale a data do pagamento
    const due = parseAnyDate(pick(r, "vencimento", "data_vencimento", "due_date")) ?? paid;
    const method = parseMethod(pick(r, "forma_pagamento", "forma_de_pagamento", "forma", "meio_de_pagamento"));
    const issue = parseAnyDate(pick(r, "emissao", "data_emissao"));
    const comp = parseAnyDate(pick(r, "competencia", "data_competencia"));
    if (description.length < 2) errors.push("Descrição obrigatória");
    if (amount === null || amount <= 0) errors.push("Valor inválido");
    if (paidRaw && !paid) errors.push("Data de pagamento inválida (use DD/MM/AAAA)");
    if (!due) errors.push("Informe o vencimento ou a data de pagamento (DD/MM/AAAA)");
    if (method === "?") errors.push("Forma de pagamento não reconhecida (use dinheiro, pix, débito, crédito, boleto, transferência)");
    if (pick(r, "emissao", "data_emissao") && !issue) errors.push("Data de emissão inválida");
    if (pick(r, "competencia", "data_competencia") && !comp) errors.push("Competência inválida");
    if (errors.length) return { line, status: "erro", errors, data: null, raw: r };
    const counterparty = pick(r, "fornecedor", "cliente", "favorecido", "pagador") || null;
    const document_number = pick(r, "documento", "nota", "nf", "numero_documento") || null;
    const hash = sha([kind, due, amount!.toFixed(2), description.toLowerCase(), (document_number ?? "").toLowerCase(), (counterparty ?? "").toLowerCase()].join("|") + (paid ? `|pago:${paid}` : ""));
    const data: TitleRow = { line, description, amount: amount!, due_date: due!, issue_date: issue, competence_date: comp, counterparty,
      category: pick(r, "categoria") || null, cost_center: pick(r, "centro_de_custo", "centro_custo") || null, document_number,
      barcode: pick(r, "codigo_de_barras", "codigo_barras", "linha_digitavel") || null, notes: pick(r, "observacoes", "obs") || null, hash,
      paid_at: paid, account: pick(r, "conta", "conta_bancaria", "banco", "caixa") || null, payment_method: method };
    if (seen.has(hash)) return { line, status: "duplicado", errors: ["Repetida no próprio arquivo"], data, raw: r };
    seen.add(hash);
    return { line, status: "ok", errors: [], data, raw: r };
  });
}

// ------------------------------------------------------------------ Extrato bancário
export interface StatementRow { line: number; line_date: string; description: string; amount: number; document: string | null; hash: string }

export function validateStatement(rows: RawRow[], accountId: string): PreviewRow<StatementRow>[] {
  const occurrences = new Map<string, number>();
  return rows.map((r, i) => {
    const line = i + 2;
    const errors: string[] = [];
    const date = parseAnyDate(pick(r, "data", "data_lancamento", "date"));
    const description = pick(r, "descricao", "historico", "lancamento", "description");
    let amount = parseBRL(pick(r, "valor", "amount"));
    if (amount === null) {
      const credit = parseBRL(pick(r, "credito", "entrada")), debit = parseBRL(pick(r, "debito", "saida"));
      if (credit || debit) amount = (credit ?? 0) - Math.abs(debit ?? 0);
    }
    if (!date) errors.push("Data inválida");
    if (!description) errors.push("Descrição obrigatória");
    if (amount === null || amount === 0) errors.push("Valor inválido");
    if (errors.length) return { line, status: "erro", errors, data: null, raw: r };
    const document = pick(r, "documento", "doc", "numero") || null;
    const base = [accountId, date, amount!.toFixed(2), description.toLowerCase(), document ?? ""].join("|");
    // Lançamentos idênticos no mesmo dia (ex.: duas tarifas iguais) recebem índice de ocorrência
    const occ = (occurrences.get(base) ?? 0) + 1;
    occurrences.set(base, occ);
    return { line, status: "ok", errors: [], data: { line, line_date: date!, description, amount: amount!, document, hash: sha(`${base}|${occ}`) }, raw: r };
  });
}

export const TITLE_TEMPLATE_HEADERS = ["descricao", "valor", "vencimento", "fornecedor", "categoria", "emissao", "competencia", "documento", "codigo_de_barras", "centro_de_custo", "observacoes"];
export const STATEMENT_TEMPLATE_HEADERS = ["data", "descricao", "valor", "documento"];
