// Cifra de segredos das integrações: AES-256-GCM, chave só no servidor (INTEGRATIONS_ENCRYPTION_KEY, 32 bytes em base64 ou hex).
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export function encryptionKey(raw = process.env.INTEGRATIONS_ENCRYPTION_KEY): Buffer | null {
  if (!raw) return null;
  const t = raw.trim();
  const buf = /^[0-9a-f]{64}$/i.test(t) ? Buffer.from(t, "hex") : Buffer.from(t, "base64");
  return buf.length === 32 ? buf : null;
}

const b64u = (b: Buffer) => b.toString("base64url");

export function encryptSecret(plain: string, key: Buffer): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `enc:v1:${b64u(iv)}.${b64u(c.getAuthTag())}.${b64u(ct)}`;
}

export function decryptSecret(value: string, key: Buffer): string {
  if (!value.startsWith("enc:v1:")) throw new Error("Formato de segredo desconhecido.");
  const [iv, tag, ct] = value.slice(7).split(".");
  if (!iv || !tag || !ct) throw new Error("Segredo corrompido.");
  const d = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(ct, "base64url")), d.final()]).toString("utf8");
}

/** Dica exibível de um segredo: só os 4 últimos caracteres. */
export const secretHint = (v: string) => (v.length >= 8 ? `…${v.slice(-4)}` : "…");

/**
 * Sela um token para guardar no banco: cifra quando INTEGRATIONS_ENCRYPTION_KEY existe;
 * sem chave mantém o texto (compatível com instalações antigas). Nulos passam direto.
 */
export function sealToken(v: string | null | undefined, key = encryptionKey()): string | null {
  if (v == null || v === "") return v ?? null;
  return key ? encryptSecret(v, key) : v;
}

/** Abre um token guardado: decifra o formato enc:v1, aceita texto legado. */
export function openToken(v: string | null | undefined, key = encryptionKey()): string | null {
  if (v == null || v === "") return v ?? null;
  if (!v.startsWith("enc:v1:")) return v;
  if (!key) throw new Error("INTEGRATIONS_ENCRYPTION_KEY ausente: não é possível abrir o token cifrado.");
  return decryptSecret(v, key);
}
