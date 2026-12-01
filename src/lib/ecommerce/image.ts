/** Fotos de produto no padrão 1000x1000 — cálculos puros (o desenho é feito no navegador com canvas). */

export const PHOTO_SIZE = 1000;

export type Fit = "contain" | "cover";
/**
 * Retângulo de origem (sx, sy, sw, sh) e de destino (dx, dy, dw, dh) para desenhar a imagem num quadro 1000x1000.
 * contain: imagem inteira com margem (fundo branco); cover: preenche o quadro cortando as sobras, com foco ajustável (0–1).
 * `padding` é a margem interna em pixels no modo contain.
 */
export function fitRect(w: number, h: number, fit: Fit, focusX = 0.5, focusY = 0.5, padding = 40, size = PHOTO_SIZE) {
  if (w <= 0 || h <= 0) throw new Error("Imagem inválida.");
  if (fit === "contain") {
    const box = size - 2 * padding, scale = Math.min(box / w, box / h);
    const dw = Math.round(w * scale), dh = Math.round(h * scale);
    return { sx: 0, sy: 0, sw: w, sh: h, dx: Math.round((size - dw) / 2), dy: Math.round((size - dh) / 2), dw, dh };
  }
  const side = Math.min(w, h);
  const sx = Math.round(Math.min(Math.max(0, w * focusX - side / 2), w - side));
  const sy = Math.round(Math.min(Math.max(0, h * focusY - side / 2), h - side));
  return { sx, sy, sw: side, sh: side, dx: 0, dy: 0, dw: size, dh: size };
}

/** Nome padronizado: modelo-cor-01.jpg (sem acentos e espaços). */
export function photoFileName(base: string, color: string | null, index: number): string {
  const s = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return `${[s(base).slice(0, 50) || "produto", color ? s(color).slice(0, 20) : null].filter(Boolean).join("-")}-${String(index).padStart(2, "0")}.jpg`;
}

/** Avisos de qualidade antes de converter. */
export function qualityWarnings(w: number, h: number, bytes: number): string[] {
  const out: string[] = [];
  if (Math.min(w, h) < 800) out.push(`Resolução baixa (${w}×${h}): a foto vai ficar ampliada e perder nitidez. Ideal: lado menor com 1000 px ou mais.`);
  if (w / h > 1.6 || h / w > 1.6) out.push("Proporção muito alongada: no modo preencher, parte do produto será cortada; prefira ajustar com margem.");
  if (bytes > 15 * 1024 * 1024) out.push("Arquivo acima de 15 MB.");
  return out;
}

/** Lê largura e altura dos cabeçalhos de JPEG, PNG e WebP (sem decodificar a imagem). */
export function imageSize(buf: Uint8Array): { width: number; height: number; type: "jpeg" | "png" | "webp" } | null {
  const u16 = (i: number) => (buf[i]! << 8) | buf[i + 1]!;
  const u32 = (i: number) => ((buf[i]! << 24) | (buf[i + 1]! << 16) | (buf[i + 2]! << 8) | buf[i + 3]!) >>> 0;
  if (buf.length > 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return { width: u32(16), height: u32(20), type: "png" };
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const marker = buf[i + 1]!;
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { height: u16(i + 5), width: u16(i + 7), type: "jpeg" };
      i += 2 + u16(i + 2);
    }
    return null;
  }
  if (buf.length > 30 && String.fromCharCode(...buf.slice(0, 4)) === "RIFF" && String.fromCharCode(...buf.slice(8, 12)) === "WEBP") {
    const chunk = String.fromCharCode(...buf.slice(12, 16));
    if (chunk === "VP8X") return { width: 1 + (buf[24]! | (buf[25]! << 8) | (buf[26]! << 16)), height: 1 + (buf[27]! | (buf[28]! << 8) | (buf[29]! << 16)), type: "webp" };
    if (chunk === "VP8 ") return { width: (buf[26]! | (buf[27]! << 8)) & 0x3fff, height: (buf[28]! | (buf[29]! << 8)) & 0x3fff, type: "webp" };
    if (chunk === "VP8L") { const b = buf.slice(21, 25); return { width: 1 + (((b[1]! & 0x3f) << 8) | b[0]!), height: 1 + (((b[3]! & 0xf) << 10) | (b[2]! << 2) | ((b[1]! & 0xc0) >> 6)), type: "webp" }; }
  }
  return null;
}
