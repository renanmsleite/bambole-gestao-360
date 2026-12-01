import type { EcomField } from "@/modules/ecommerce/ui/form";
import { LISTING_STATUS } from "@/modules/ecommerce/nav";

export function listingFields(cats: [string, string][], others: [string, string][]): EcomField[] {
  return [
    { name: "title", label: "Nome do produto na loja", span: 2 }, { name: "status", label: "Situação", type: "select", options: Object.entries(LISTING_STATUS) },
    { name: "category_id", label: "Categoria", type: "select", allowEmpty: true, options: cats },
    { name: "short_description", label: "Descrição curta", type: "textarea", rows: 2, hint: "Até 300 caracteres." },
    { name: "description", label: "Descrição", type: "textarea", rows: 8, hint: "Escreva só o que está confirmado no cadastro e na etiqueta da peça." },
    { name: "features", label: "Características (uma por linha, “Rótulo: valor”)", type: "textarea", rows: 5 },
    { name: "seo_title", label: "Título SEO (até 60 caracteres)" }, { name: "slug", label: "URL amigável", hint: "Gerada a partir do texto (sem acentos e espaços)." },
    { name: "meta_description", label: "Meta description (até 155 caracteres)", type: "textarea", rows: 2, span: 2 },
    { name: "keywords", label: "Palavras-chave (separadas por vírgula)", span: 2 },
    { name: "related_ids", label: "Produtos relacionados", type: "multi", options: others },
  ];
}
export function categoryFields(parents: [string, string][]): EcomField[] {
  return [
    { name: "name", label: "Nome" }, { name: "parent_id", label: "Categoria-mãe", type: "select", allowEmpty: true, options: parents },
    { name: "slug", label: "URL amigável" }, { name: "position", label: "Ordem", type: "number" },
    { name: "seo_title", label: "Título SEO (até 60)" }, { name: "active", label: "Ativa", type: "checkbox" },
    { name: "meta_description", label: "Meta description (até 155)", type: "textarea", rows: 2, span: 2 }, { name: "description", label: "Descrição", type: "textarea", span: 2 },
  ];
}
