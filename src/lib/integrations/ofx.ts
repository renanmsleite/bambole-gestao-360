// Leitor de extrato OFX (SGML 1.x e XML 2.x), o formato exportado pelos bancos brasileiros.
export type OfxTransaction = { fitid: string | null; date: string; amount: number; type: string | null; memo: string; checknum: string | null };
export type OfxStatement = { bankId: string | null; accountId: string | null; currency: string | null; balance: number | null; balanceDate: string | null; transactions: OfxTransaction[] };

const tag = (block: string, name: string) => {
  const m = block.match(new RegExp(`<${name}>([^<\\r\\n]*)`, "i"));
  return m ? m[1]!.trim() : null;
};
/** "20261202120000[-3:BRT]" → "2026-12-02" */
export const ofxDate = (v: string | null) => (v && /^\d{8}/.test(v) ? `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}` : null);
const num = (v: string | null) => { if (!v) return null; const n = Number(v.replace(/\s/g, "").replace(",", ".")); return Number.isFinite(n) ? n : null; };
const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&apos;|&#39;/g, "'").replace(/&quot;/g, '"');

export function parseOfx(text: string): OfxStatement {
  const body = text.slice(Math.max(0, text.search(/<OFX>/i)));
  if (!/<OFX>/i.test(body)) throw new Error("Arquivo não parece ser um OFX.");
  const transactions: OfxTransaction[] = [];
  const re = /<STMTTRN>([\s\S]*?)(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body))) {
    const b = m[1]!;
    const date = ofxDate(tag(b, "DTPOSTED")), amount = num(tag(b, "TRNAMT"));
    if (!date || amount === null || amount === 0) continue;
    const memo = decode([tag(b, "NAME"), tag(b, "MEMO")].filter(Boolean).join(" — ") || "Sem descrição");
    transactions.push({ fitid: tag(b, "FITID"), date, amount: Math.round(amount * 100) / 100, type: tag(b, "TRNTYPE"), memo: memo.slice(0, 300), checknum: tag(b, "CHECKNUM") });
  }
  const ledger = body.match(/<LEDGERBAL>([\s\S]*?)(?:<\/LEDGERBAL>|<AVAILBAL>|$)/i)?.[1] ?? "";
  return { bankId: tag(body, "BANKID"), accountId: tag(body, "ACCTID"), currency: tag(body, "CURDEF"), balance: num(tag(ledger, "BALAMT")), balanceDate: ofxDate(tag(ledger, "DTASOF")), transactions };
}

/** Chave anti-duplicidade da linha: FITID do banco (estável) ou, sem ele, data+valor+descrição+ocorrência. */
export function ofxLineHash(accountId: string, t: OfxTransaction, occurrence: number): string {
  return t.fitid ? `ofx:${accountId}:${t.fitid}` : `ofx:${accountId}:${t.date}:${t.amount.toFixed(2)}:${t.memo.toLowerCase().replace(/\s+/g, " ").slice(0, 80)}:${occurrence}`;
}
