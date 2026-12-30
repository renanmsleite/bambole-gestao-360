/** Fornecedor como aparece no menu: nome e a posição da cor do ícone. */
export interface SupplierNavItem { id: string; name: string; tone: number; active: boolean }
export const SUPPLIER_TONES = ["--rose", "--aqua", "--mustard", "--chart-4", "--chart-3", "--success", "--chart-5", "--info"] as const;

/** Duas letras do ícone: iniciais das duas primeiras palavras ou, com uma palavra só, as duas primeiras letras. */
export function supplierInitials(name: string) {
  const w = name.match(/[\p{L}\p{N}]+/gu) ?? [];
  if (!w.length) return "?";
  return w.length > 1 ? (w[0]![0]! + w[1]![0]!).toLocaleUpperCase("pt-BR") : w[0]![0]!.toLocaleUpperCase("pt-BR") + (w[0]![1] ?? "").toLocaleLowerCase("pt-BR");
}

/** A cor segue a ordem de cadastro (não muda quando entra outro fornecedor); "Outros" é neutro (-1).
 * O menu segue a posição escolhida pela loja, depois os sem posição em ordem alfabética, e "Outros" no fim. */
export function supplierNavItems(rows: { id: string; name: string; active: boolean; menu_order?: number | null }[]): SupplierNavItem[] {
  const other = (n: string) => /^outros?$/i.test(n.trim()), pos = (r: { name: string; menu_order?: number | null }) => r.menu_order ?? (other(r.name) ? 1001 : 1000);
  return rows.map((r, i) => ({ id: r.id, name: r.name, active: r.active, tone: other(r.name) ? -1 : i % SUPPLIER_TONES.length, menu_order: r.menu_order }))
    .sort((a, b) => pos(a) - pos(b) || a.name.localeCompare(b.name, "pt-BR"))
    .map(({ id, name, active, tone }) => ({ id, name, active, tone }));
}
