// Liquidações de operadoras de cartão importadas por planilha (CSV/XLSX exportado do portal da operadora).
import { normalizeHeader, type RawRow } from "@/lib/finance/import";

export type SettlementRow = { line: number; acquirer: string; external_key: string; sale_date: string | null; payment_date: string; gross: number | null; fee: number | null; net: number;
  nsu: string | null; authorization_code: string | null; brand: string | null; installment: number | null; installments: number | null; kind: "credito" | "debito" | "pix" | "outro" };
export type SettlementPreview = { line: number; status: "ok" | "erro"; errors: string[]; data: SettlementRow | null };

export const SETTLEMENT_ALIASES: Record<string, string[]> = {
  payment_date: ["data_pagamento", "data_de_pagamento", "data_credito", "data_do_credito", "data_prevista", "data_recebimento", "pagamento", "data_liquidacao"],
  sale_date: ["data_venda", "data_da_venda", "data_transacao", "data_autorizacao", "venda"],
  gross: ["valor_bruto", "bruto", "valor_venda", "valor_da_venda", "valor_original", "valor_parcela_bruto"],
  fee: ["taxa", "valor_taxa", "tarifa", "mdr", "desconto", "valor_desconto", "taxa_adm"],
  net: ["valor_liquido", "liquido", "valor_a_receber", "valor_pago", "valor_credito", "valor_parcela_liquido", "valor"],
  nsu: ["nsu", "nsu_doc", "doc", "numero_documento", "cv", "codigo_venda", "tid", "id_transacao"],
  authorization_code: ["autorizacao", "codigo_autorizacao", "cod_autorizacao", "auth"],
  brand: ["bandeira", "brand"],
  installment: ["parcela", "numero_parcela", "parcela_atual"],
  installments: ["total_parcelas", "qtd_parcelas", "parcelas", "plano"],
  kind: ["produto", "modalidade", "tipo", "forma_pagamento", "forma_de_pagamento"],
};

export function pickField(row: RawRow, field: string, mapping: Record<string, string> = {}): string {
  if (mapping[field]) return (row[normalizeHeader(mapping[field]!)] ?? row[mapping[field]!] ?? "").trim();
  for (const a of SETTLEMENT_ALIASES[field] ?? []) { const v = row[a]; if (v !== undefined && String(v).trim() !== "") return String(v).trim(); }
  return "";
}
export function parseMoney(v: string): number | null {
  if (!v) return null;
  let t = v.replace(/[R$\s]/g, "");
  const neg = /^\(.*\)$/.test(t) || t.startsWith("-"); t = t.replace(/[()-]/g, "");
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  const n = Number(t);
  return Number.isFinite(n) ? Math.round((neg ? -n : n) * 100) / 100 : null;
}
export function parseDateBR(v: string): string | null {
  const t = v.trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/); if (m) { const y = m[3]!.length === 2 ? `20${m[3]}` : m[3]; return `${y}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`; }
  if (/^\d{5}$/.test(t)) { const d = new Date(Date.UTC(1899, 11, 30) + Number(t) * 864e5); return d.toISOString().slice(0, 10); }
  return null;
}
export function parseKind(v: string): SettlementRow["kind"] {
  const t = v.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  if (/pix/.test(t)) return "pix";
  if (/debit|debito|elo debito|maestro|electron/.test(t)) return "debito";
  if (/credit|credito|parcelado|a vista|rotativo/.test(t)) return "credito";
  return "outro";
}

export function buildSettlements(rows: RawRow[], acquirer: string, mapping: Record<string, string> = {}): SettlementPreview[] {
  const seen = new Map<string, number>();
  return rows.map((r, i) => {
    const line = i + 2, errors: string[] = [];
    const payment_date = parseDateBR(pickField(r, "payment_date", mapping));
    const gross = parseMoney(pickField(r, "gross", mapping)), feeRaw = parseMoney(pickField(r, "fee", mapping));
    let net = parseMoney(pickField(r, "net", mapping));
    const fee = feeRaw === null ? null : Math.abs(feeRaw);
    if (net === null && gross !== null && fee !== null) net = Math.round((gross - fee) * 100) / 100;
    if (!payment_date) errors.push("Data de pagamento ausente ou inválida.");
    if (net === null) errors.push("Valor líquido ausente.");
    else if (net <= 0) errors.push("Valor líquido deve ser positivo (estornos e cancelamentos ficam de fora).");
    const nsu = pickField(r, "nsu", mapping) || null, auth = pickField(r, "authorization_code", mapping) || null;
    const installment = Number(pickField(r, "installment", mapping).split("/")[0]) || null;
    const installmentsRaw = pickField(r, "installments", mapping) || pickField(r, "installment", mapping).split("/")[1] || "";
    const installments = Number(String(installmentsRaw).replace(/\D/g, "")) || null;
    const sale_date = parseDateBR(pickField(r, "sale_date", mapping));
    if (errors.length) return { line, status: "erro" as const, errors, data: null };
    const base = nsu || auth ? `${nsu ?? ""}|${auth ?? ""}|${sale_date ?? ""}|${installment ?? 1}` : `${sale_date ?? ""}|${payment_date}|${(gross ?? net)!.toFixed(2)}|${net!.toFixed(2)}`;
    const n = (seen.get(base) ?? 0) + 1; seen.set(base, n);
    return { line, status: "ok" as const, errors, data: {
      line, acquirer, external_key: n > 1 ? `${base}#${n}` : base, sale_date, payment_date: payment_date!, gross, fee, net: net!, nsu, authorization_code: auth,
      brand: pickField(r, "brand", mapping) || null, installment, installments, kind: parseKind(pickField(r, "kind", mapping) || pickField(r, "brand", mapping)) } };
  });
}
