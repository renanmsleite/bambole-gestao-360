import { describe, it, expect } from "vitest";
import { encryptSecret, decryptSecret, encryptionKey, secretHint } from "@/lib/integrations/crypto";
import { withRetry, HttpError, isTransient, parseRetryAfter, backoffMs, nextRetryAt } from "@/lib/integrations/retry";
import { signPayload, verifySignature } from "@/lib/integrations/signature";
import { parseOfx, ofxLineHash } from "@/lib/integrations/ofx";
import { buildSettlements, parseMoney, parseDateBR, parseKind } from "@/lib/integrations/settlements";
import { PROVIDERS, missingEnv, PROVIDER_BY_ID } from "@/lib/integrations/catalog";
import { metaInsightRow, metaWindow, igMediaMetrics, igInsightsToObject, googleEventRow, toGoogleEvent, canvaDesignRow } from "@/lib/integrations/normalize";

const KEY = Buffer.alloc(32, 7);

describe("segredos", () => {
  it("cifra e decifra com AES-256-GCM; adulteração é detectada", () => {
    const c = encryptSecret("EAAG-token-123456", KEY);
    expect(c.startsWith("enc:v1:")).toBe(true);
    expect(c).not.toContain("token");
    expect(decryptSecret(c, KEY)).toBe("EAAG-token-123456");
    const tampered = c.slice(0, -2) + (c.endsWith("A") ? "BB" : "AA");
    expect(() => decryptSecret(tampered, KEY)).toThrow();
    expect(() => decryptSecret(c, Buffer.alloc(32, 8))).toThrow();
    expect(encryptSecret("x", KEY)).not.toBe(encryptSecret("x", KEY));
  });
  it("aceita chave de 32 bytes em base64 ou hex; rejeita o resto", () => {
    expect(encryptionKey(Buffer.alloc(32, 1).toString("base64"))?.length).toBe(32);
    expect(encryptionKey("ab".repeat(32))?.length).toBe(32);
    expect(encryptionKey("curta")).toBeNull();
    expect(encryptionKey(undefined)).toBeNull();
    expect(secretHint("abcdefgh1234")).toBe("…1234");
  });
});

describe("tentativas controladas", () => {
  it("repete só falhas transitórias, respeitando Retry-After", async () => {
    const waits: number[] = []; let n = 0;
    const r = await withRetry(async () => { n++; if (n < 3) throw new HttpError(429, "limite", 2000); return "ok"; }, { sleep: async (ms) => { waits.push(ms); } });
    expect(r).toBe("ok"); expect(waits).toEqual([2000, 2000]);
    let m = 0;
    await expect(withRetry(async () => { m++; throw new HttpError(401, "token inválido"); }, { sleep: async () => {} })).rejects.toThrow(/token/);
    expect(m).toBe(1);
    expect(isTransient(503)).toBe(true); expect(isTransient(400)).toBe(false);
    expect(parseRetryAfter("5")).toBe(5000); expect(backoffMs(3)).toBe(4000); expect(backoffMs(10)).toBe(30000);
  });
  it("reagenda a sincronização automática em 15 min, 1 h, 6 h, 24 h e depois para", () => {
    const now = new Date("2026-12-02T10:00:00Z");
    expect(nextRetryAt(1, now)!.toISOString()).toBe("2026-12-02T10:15:00.000Z");
    expect(nextRetryAt(4, now)!.toISOString()).toBe("2026-12-03T10:00:00.000Z");
    expect(nextRetryAt(5, now)).toBeNull();
  });
});

describe("assinatura de webhooks", () => {
  it("valida HMAC e janela de tempo; rejeita adulteração e reenvio antigo", () => {
    const body = '{"evento":"tarefa.criar"}', now = 1_800_000_000_000, ts = Math.floor(now / 1000);
    const sig = signPayload(body, "segredo", ts);
    expect(verifySignature({ body, secret: "segredo", signature: sig, timestamp: String(ts), now })).toEqual({ ok: true });
    expect(verifySignature({ body: body + " ", secret: "segredo", signature: sig, timestamp: String(ts), now }).ok).toBe(false);
    expect(verifySignature({ body, secret: "outro", signature: sig, timestamp: String(ts), now }).ok).toBe(false);
    expect(verifySignature({ body, secret: "segredo", signature: sig, timestamp: String(ts), now: now + 600_000 })).toMatchObject({ ok: false, reason: expect.stringMatching(/janela/) });
    expect(verifySignature({ body, secret: "segredo", signature: null, timestamp: null }).ok).toBe(false);
  });
});

describe("OFX", () => {
  const sgml = `OFXHEADER:100
DATA:OFXSGML

<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>BRL<BANKACCTFROM><BANKID>0341<ACCTID>12345-6</BANKACCTFROM>
<BANKTRANLIST><STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261201100000[-3:BRT]<TRNAMT>1500.00<FITID>A1<MEMO>PIX RECEBIDO MARIA</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261202<TRNAMT>-320,50<FITID>A2<NAME>BOLETO FORNECEDOR &amp; CIA</STMTTRN>
<STMTTRN><TRNTYPE>OTHER<DTPOSTED>20261202<TRNAMT>0<FITID>A3<MEMO>ZERO</STMTTRN></BANKTRANLIST>
<LEDGERBAL><BALAMT>9999.99<DTASOF>20261202</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
  it("lê SGML com vírgula decimal, entidades e ignora valor zero", () => {
    const s = parseOfx(sgml);
    expect(s.bankId).toBe("0341"); expect(s.accountId).toBe("12345-6"); expect(s.balance).toBe(9999.99); expect(s.balanceDate).toBe("2026-12-02");
    expect(s.transactions).toEqual([
      { fitid: "A1", date: "2026-12-01", amount: 1500, type: "CREDIT", memo: "PIX RECEBIDO MARIA", checknum: null },
      { fitid: "A2", date: "2026-12-02", amount: -320.5, type: "DEBIT", memo: "BOLETO FORNECEDOR & CIA", checknum: null },
    ]);
    expect(ofxLineHash("acc", s.transactions[0]!, 1)).toBe("ofx:acc:A1");
  });
  it("lê XML (OFX 2) e recusa arquivo que não é OFX", () => {
    const xml = `<?xml version="1.0"?><OFX><STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20261130</DTPOSTED><TRNAMT>-10.00</TRNAMT><MEMO>TARIFA</MEMO></STMTTRN></OFX>`;
    const s = parseOfx(xml);
    expect(s.transactions[0]).toMatchObject({ fitid: null, date: "2026-11-30", amount: -10, memo: "TARIFA" });
    expect(ofxLineHash("acc", s.transactions[0]!, 1)).toBe("ofx:acc:2026-11-30:-10.00:tarifa:1");
    expect(() => parseOfx("data;valor\n1;2")).toThrow(/OFX/);
  });
});

describe("liquidações de cartão", () => {
  it("reconhece colunas comuns, calcula líquido e gera chave estável sem duplicar", () => {
    const rows: Record<string, string>[] = [
      { data_pagamento: "10/12/2026", data_venda: "10/11/2026", valor_bruto: "R$ 100,00", taxa: "-2,50", nsu: "123", parcela: "1/2", bandeira: "Visa Crédito" },
      { data_pagamento: "10/12/2026", valor_liquido: "50,00", modalidade: "Débito" },
      { data_pagamento: "10/12/2026", valor_liquido: "50,00", modalidade: "Débito" },
      { data_pagamento: "", valor_liquido: "10,00" },
      { data_pagamento: "11/12/2026", valor_liquido: "-5,00" },
    ];
    const r = buildSettlements(rows, "Cielo");
    expect(r[0]!.data).toMatchObject({ net: 97.5, gross: 100, fee: 2.5, nsu: "123", installment: 1, installments: 2, kind: "credito", sale_date: "2026-11-10", payment_date: "2026-12-10" });
    expect(r[1]!.data!.kind).toBe("debito");
    expect(r[1]!.data!.external_key).not.toBe(r[2]!.data!.external_key);
    expect(r[3]!.status).toBe("erro"); expect(r[4]!.errors.join()).toMatch(/positivo/);
    expect(buildSettlements(rows.slice(0, 1), "Cielo")[0]!.data!.external_key).toBe(r[0]!.data!.external_key);
  });
  it("usa o mapeamento de colunas informado e lê datas/valores brasileiros", () => {
    const r = buildSettlements([{ "Dt. Crédito": "05/01/27", "Líquido (R$)": "1.234,56" }], "Stone", { payment_date: "Dt. Crédito", net: "Líquido (R$)" });
    expect(r[0]!.data).toMatchObject({ payment_date: "2027-01-05", net: 1234.56 });
    expect(parseMoney("(10,00)")).toBe(-10); expect(parseDateBR("2026-12-01")).toBe("2026-12-01"); expect(parseDateBR("46000")).toBe("2025-12-09"); expect(parseKind("PIX")).toBe("pix");
  });
});

describe("catálogo", () => {
  it("cobre as 14 integrações pedidas, cada uma com finalidade, limitações e modos", () => {
    expect(PROVIDERS.map((p) => p.id).sort()).toEqual(["adquirentes", "bancos", "canva", "claude", "ecommerce", "erp", "google_calendar", "google_drive", "imagens", "instagram", "kommo", "meta_ads", "n8n", "whatsapp"]);
    for (const p of PROVIDERS) { expect(p.purpose.length).toBeGreaterThan(20); expect(p.limitations.length).toBeGreaterThan(0); expect(p.modes.length).toBeGreaterThan(0); }
    expect(missingEnv(PROVIDER_BY_ID.google_drive, {})).toEqual(["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"]);
    expect(missingEnv(PROVIDER_BY_ID.google_drive, { GOOGLE_CLIENT_ID: "a", GOOGLE_CLIENT_SECRET: "b" })).toEqual([]);
  });
});

describe("normalizadores", () => {
  it("Meta Ads: compras e receita das ações; janela reprocessa 3 dias", () => {
    const r = metaInsightRow({ campaign_id: "9", campaign_name: "Natal", date_start: "2026-12-01", date_stop: "2026-12-01", spend: "52.3", reach: "1000", impressions: "2500", clicks: "40",
      actions: [{ action_type: "link_click", value: "40" }, { action_type: "omni_purchase", value: "3" }], action_values: [{ action_type: "omni_purchase", value: "450.9" }] });
    expect(r).toMatchObject({ external_id: "9", spend: 52.3, reach: 1000, conversions: 3, revenue: 450.9, leads: null });
    expect(metaInsightRow({ date_start: "2026-12-01" })).toBeNull();
    expect(metaWindow("2026-12-01", "2026-12-02")).toEqual({ since: "2026-11-28", until: "2026-12-02" });
    expect(metaWindow(null, "2026-12-02").since).toBe("2026-10-27");
  });
  it("Instagram: métricas por tipo e leitura de insights", () => {
    expect(igMediaMetrics({ media_product: "STORY" })).toContain("replies");
    expect(igMediaMetrics({ media_product: "FEED" })).not.toContain("replies");
    expect(igInsightsToObject([{ name: "reach", values: [{ value: 10 }] }, { name: "views", total_value: { value: 20 } }])).toEqual({ reach: 10, views: 20 });
  });
  it("Google Calendar: evento de dia inteiro, cancelado e envio", () => {
    expect(googleEventRow({ id: "a", status: "cancelled" })).toEqual({ cancelled: true, google_event_id: "a" });
    expect(googleEventRow({ id: "b", summary: "Representante", start: { date: "2026-12-05" }, end: { date: "2026-12-06" } })).toMatchObject({ all_day: true, starts_at: "2026-12-05T00:00:00-03:00", title: "Representante" });
    expect(googleEventRow({ id: "c", summary: "x", start: { dateTime: "2026-12-05T10:00:00-03:00" } })!).toMatchObject({ title: "Compromisso (Google)", ends_at: null });
    expect(toGoogleEvent({ title: "Vitrine", starts_at: "2026-12-05T13:00:00.000Z", ends_at: null, all_day: false, location: null, description: null }).end).toEqual({ dateTime: "2026-12-05T14:00:00.000Z" });
    expect(toGoogleEvent({ title: "Inventário", starts_at: "2026-12-05T03:00:00.000Z", ends_at: null, all_day: true, location: null, description: null })).toMatchObject({ start: { date: "2026-12-05" }, end: { date: "2026-12-06" } });
  });
  it("Canva: design para a tabela", () => {
    expect(canvaDesignRow({ id: "D1", title: "Post Natal", urls: { edit_url: "e" }, updated_at: 1_800_000_000 })).toMatchObject({ design_id: "D1", edit_url: "e", remote_updated_at: "2027-01-15T08:00:00.000Z" });
  });
});

describe("tokens selados (v0.15.0)", () => {
  it("cifra com chave, abre de volta e aceita texto legado", async () => {
    const { sealToken, openToken } = await import("@/lib/integrations/crypto");
    const key = Buffer.alloc(32, 7);
    const sealed = sealToken("tok-123", key)!;
    expect(sealed.startsWith("enc:v1:")).toBe(true);
    expect(openToken(sealed, key)).toBe("tok-123");
    expect(openToken("legado-texto", key)).toBe("legado-texto");
    expect(sealToken("x", null)).toBe("x");
    expect(sealToken(null, key)).toBeNull();
    expect(() => openToken(sealed, null)).toThrow(/INTEGRATIONS_ENCRYPTION_KEY/);
  });
});
