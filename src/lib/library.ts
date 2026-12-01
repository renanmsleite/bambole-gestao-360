/** Biblioteca Bambolê — categorias, estrutura sugerida e utilitários puros. */
import type { AppRole } from "@/lib/permissions";

export const LIBRARY_CATEGORIES: Record<string, string> = {
  logo: "Logos", identidade_visual: "Identidade visual", foto_loja: "Fotografias da loja", foto_produto: "Fotografias de produtos", arte: "Artes", video: "Vídeos",
  roteiro: "Roteiros", copy: "Copys", catalogo: "Catálogos", contrato: "Contratos", documento: "Documentos", nota_fiscal: "Notas fiscais", embalagem: "Materiais de embalagem",
  etiqueta: "Etiquetas", manual: "Manuais", treinamento: "Treinamentos", outro: "Outros",
};

type F = { name: string; roles?: AppRole[] };
/** Estrutura inicial sugerida (criada só quando alguém pede). Pastas com `roles` nascem restritas a esses perfis. */
export const SUGGESTED_FOLDERS: { name: string; department: string; roles?: AppRole[]; children: F[] }[] = [
  { name: "Marca", department: "marketing", children: [{ name: "Logos" }, { name: "Identidade visual" }] },
  { name: "Fotografias", department: "marketing", children: [{ name: "Loja" }, { name: "Produtos" }] },
  { name: "Marketing", department: "marketing", children: [{ name: "Artes" }, { name: "Vídeos" }, { name: "Roteiros" }, { name: "Copys" }, { name: "Catálogos" }] },
  { name: "Administrativo", department: "administrativo", children: [{ name: "Contratos", roles: ["administrador", "financeiro"] }, { name: "Documentos" }, { name: "Notas fiscais", roles: ["administrador", "financeiro"] }] },
  { name: "Operação", department: "estoque", children: [{ name: "Materiais de embalagem" }, { name: "Etiquetas" }, { name: "Manuais" }] },
  { name: "Treinamentos", department: "equipe", children: [] },
];

/** Categoria sugerida a partir do nome da pasta (para pré-preencher o envio). */
export function categoryForFolder(name: string): string {
  const n = name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const map: [RegExp, string][] = [[/logo/, "logo"], [/identidade/, "identidade_visual"], [/^loja$|foto.*loja/, "foto_loja"], [/produto/, "foto_produto"], [/arte/, "arte"], [/video/, "video"],
    [/roteiro/, "roteiro"], [/copy/, "copy"], [/catalogo/, "catalogo"], [/contrato/, "contrato"], [/nota/, "nota_fiscal"], [/embalage/, "embalagem"], [/etiqueta/, "etiqueta"],
    [/manua/, "manual"], [/treinamento/, "treinamento"], [/documento/, "documento"]];
  return map.find(([r]) => r.test(n))?.[1] ?? "outro";
}

export type PreviewKind = "image" | "pdf" | "video" | "audio" | "text" | "none";
export function previewKind(mime: string | null | undefined, name?: string | null): PreviewKind {
  const m = (mime ?? "").toLowerCase(), ext = (name ?? "").toLowerCase().split(".").pop() ?? "";
  if (m.startsWith("image/") && !m.includes("svg") && !m.includes("tiff")) return "image";
  if (m === "application/pdf" || ext === "pdf") return "pdf";
  if (m.startsWith("video/") && ["video/mp4", "video/webm", "video/quicktime"].includes(m)) return "video";
  if (m.startsWith("audio/")) return "audio";
  if (m.startsWith("text/") || ["txt", "md", "csv"].includes(ext)) return "text";
  return "none";
}
export function sizeLabel(bytes: number | null | undefined): string {
  if (!bytes) return "—";
  const u = ["B", "KB", "MB", "GB"]; let i = 0, v = bytes;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toLocaleString("pt-BR", { maximumFractionDigits: i ? 1 : 0 })} ${u[i]}`;
}
/** Nome seguro para o caminho no armazenamento. */
export function safeName(name: string): string {
  const dot = name.lastIndexOf("."), base = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot + 1) : "";
  const s = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w-]+/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "");
  return `${s(base).slice(0, 80) || "arquivo"}${ext ? `.${s(ext).slice(0, 10).toLowerCase()}` : ""}`;
}
export const MAX_LIBRARY_BYTES = 100 * 1024 * 1024;
/** Tipos bloqueados por segurança (executáveis, scripts e páginas). SVG é aceito, mas só baixado (sem prévia no navegador). */
export function blockedType(name: string): boolean {
  return /\.(exe|bat|cmd|com|msi|sh|ps1|js|mjs|vbs|jar|scr|dll|apk|app|dmg|html?|xhtml|php)$/i.test(name);
}
