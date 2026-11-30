import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Cliente da WhatsApp Business Platform (Cloud API oficial da Meta).
 * Tudo é configurado por variáveis de ambiente do servidor; nada vai ao navegador.
 * Sem as variáveis, `waConfig().ready` é falso e nenhuma chamada é feita.
 */
export function waConfig() {
  const env = {
    token: process.env.WHATSAPP_ACCESS_TOKEN ?? "", phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID ?? "", wabaId: process.env.WHATSAPP_WABA_ID ?? "",
    appSecret: process.env.WHATSAPP_APP_SECRET ?? "", verifyToken: process.env.WHATSAPP_VERIFY_TOKEN ?? "", orgId: process.env.WHATSAPP_ORG_ID ?? "",
    version: process.env.WHATSAPP_GRAPH_VERSION || "v21.0",
  };
  const required: [string, string][] = [["WHATSAPP_ACCESS_TOKEN", env.token], ["WHATSAPP_PHONE_NUMBER_ID", env.phoneNumberId], ["WHATSAPP_WABA_ID", env.wabaId],
    ["WHATSAPP_APP_SECRET", env.appSecret], ["WHATSAPP_VERIFY_TOKEN", env.verifyToken], ["WHATSAPP_ORG_ID", env.orgId]];
  const missing = required.filter(([, v]) => !v).map(([k]) => k);
  return { ...env, ready: missing.length === 0, missing };
}

/** Valida o cabeçalho X-Hub-Signature-256 (HMAC-SHA256 do corpo bruto com o App Secret). */
export function verifySignature(rawBody: string, header: string | null, appSecret: string): boolean {
  if (!header || !header.startsWith("sha256=") || !appSecret) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex");
  const got = header.slice(7);
  if (got.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(got, "hex"), Buffer.from(expected, "hex"));
}

export function textPayload(to: string, body: string) {
  return { messaging_product: "whatsapp", recipient_type: "individual", to, type: "text", text: { body, preview_url: false } };
}
export function templatePayload(to: string, name: string, language: string, params: string[]) {
  return { messaging_product: "whatsapp", recipient_type: "individual", to, type: "template",
    template: { name, language: { code: language }, ...(params.length ? { components: [{ type: "body", parameters: params.map((text) => ({ type: "text", text })) }] } : {}) } };
}

type SendResult = { ok: true; wamid: string } | { ok: false; error: string; status: number };
export async function sendMessage(payload: object): Promise<SendResult> {
  const c = waConfig();
  if (!c.ready) return { ok: false, status: 503, error: `Integração não configurada (faltam: ${c.missing.join(", ")}).` };
  try {
    const res = await fetch(`https://graph.facebook.com/${c.version}/${c.phoneNumberId}/messages`, {
      method: "POST", headers: { authorization: `Bearer ${c.token}`, "content-type": "application/json" }, body: JSON.stringify(payload), signal: AbortSignal.timeout(20000),
    });
    const j = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string; code?: number } };
    if (!res.ok || !j.messages?.[0]?.id) {
      console.error("[whatsapp] send", res.status, j.error);
      return { ok: false, status: 502, error: j.error?.message ? `Meta recusou o envio: ${j.error.message}` : "A Meta não confirmou o envio." };
    }
    return { ok: true, wamid: j.messages[0].id };
  } catch (e) {
    console.error("[whatsapp] send", e);
    return { ok: false, status: 504, error: "Sem resposta da API do WhatsApp." };
  }
}

export type MetaTemplate = { id: string; name: string; status: string; category: string; language: string; rejected_reason?: string };
export async function listTemplates(): Promise<{ ok: true; data: MetaTemplate[] } | { ok: false; error: string; status: number }> {
  const c = waConfig();
  if (!c.ready) return { ok: false, status: 503, error: `Integração não configurada (faltam: ${c.missing.join(", ")}).` };
  try {
    const res = await fetch(`https://graph.facebook.com/${c.version}/${c.wabaId}/message_templates?fields=id,name,status,category,language,rejected_reason&limit=250`, {
      headers: { authorization: `Bearer ${c.token}` }, signal: AbortSignal.timeout(20000) });
    const j = (await res.json().catch(() => ({}))) as { data?: MetaTemplate[]; error?: { message?: string } };
    if (!res.ok) return { ok: false, status: 502, error: j.error?.message ?? "Falha ao consultar templates na Meta." };
    return { ok: true, data: j.data ?? [] };
  } catch { return { ok: false, status: 504, error: "Sem resposta da API do WhatsApp." }; }
}

/** Status da Meta → status interno. */
export function mapTemplateStatus(s: string): "em_analise" | "aprovado" | "rejeitado" | "pausado" | "desativado" | null {
  return ({ APPROVED: "aprovado", PENDING: "em_analise", IN_APPEAL: "em_analise", REJECTED: "rejeitado", PAUSED: "pausado", DISABLED: "desativado" } as const)[s.toUpperCase() as "APPROVED"] ?? null;
}
