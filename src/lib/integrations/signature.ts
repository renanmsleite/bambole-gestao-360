// Assinatura dos webhooks de entrada (ERP, n8n): HMAC-SHA256 de "<timestamp>.<corpo>", tolerância contra reenvio.
import { createHmac, timingSafeEqual } from "node:crypto";

export const SIGNATURE_HEADER = "x-bambole-signature";
export const TIMESTAMP_HEADER = "x-bambole-timestamp";
export const ORG_HEADER = "x-bambole-org";
export const IDEMPOTENCY_HEADER = "x-idempotency-key";

export function signPayload(body: string, secret: string, timestamp: number): string {
  return `sha256=${createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex")}`;
}

export function verifySignature(opts: { body: string; secret: string; signature: string | null; timestamp: string | null; now?: number; toleranceSec?: number }):
  { ok: true } | { ok: false; reason: string } {
  const { body, secret, signature, timestamp } = opts;
  if (!signature || !timestamp) return { ok: false, reason: "Assinatura ou carimbo de tempo ausente." };
  const ts = Number(timestamp);
  if (!Number.isInteger(ts)) return { ok: false, reason: "Carimbo de tempo inválido." };
  const now = Math.floor((opts.now ?? Date.now()) / 1000);
  if (Math.abs(now - ts) > (opts.toleranceSec ?? 300)) return { ok: false, reason: "Requisição fora da janela de 5 minutos (possível reenvio)." };
  const expected = Buffer.from(signPayload(body, secret, ts)), got = Buffer.from(signature.trim());
  if (expected.length !== got.length || !timingSafeEqual(expected, got)) return { ok: false, reason: "Assinatura inválida." };
  return { ok: true };
}
