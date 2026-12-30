import { randomInt } from "node:crypto";

/** Sem letras e números que se confundem (0/O, 1/l/I). */
const ALPHABET = "abcdefghjkmnpqrstuvwxyzACDEFGHJKLMNPQRTUVWXY2346789";

/** Senha provisória fácil de digitar: três blocos de quatro, sempre com maiúscula, minúscula e número. */
export function temporaryPassword(): string {
  for (;;) {
    const p = Array.from({ length: 12 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
    if (/[a-z]/.test(p) && /[A-Z]/.test(p) && /\d/.test(p)) return p.match(/.{4}/g)!.join("-");
  }
}
