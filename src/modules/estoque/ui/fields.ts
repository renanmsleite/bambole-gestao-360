import type { StockField } from "@/modules/estoque/ui/form";
import { SIZES } from "@/lib/stock";

type Opts = { brands: { id: string; name: string }[]; suppliers: { id: string; name: string }[]; collections: { id: string; name: string }[]; categories: string[]; subcategories: string[] };
const o2 = (xs: { id: string; name: string }[]): [string, string][] => xs.map((x) => [x.id, x.name]);

export const productFields = (o: Opts, costs: boolean): StockField[] => [
  { name: "name", label: "Nome", span: 2 }, { name: "sku", label: "SKU" }, { name: "barcode", label: "Código de barras (EAN)" },
  { name: "brand_id", label: "Marca", type: "select", allowEmpty: true, options: o2(o.brands) }, { name: "supplier_id", label: "Fornecedor", type: "select", allowEmpty: true, options: o2(o.suppliers) },
  { name: "collection_id", label: "Coleção", type: "select", allowEmpty: true, options: o2(o.collections) }, { name: "model_code", label: "Código do modelo (grade)", hint: "Mesmo código nas variações de tamanho e cor" },
  { name: "category", label: "Categoria", placeholder: o.categories.slice(0, 3).join(", ") || "Conjuntos" }, { name: "subcategory", label: "Subcategoria", placeholder: o.subcategories.slice(0, 3).join(", ") || "Moletom" },
  { name: "size", label: "Tamanho", type: "select", allowEmpty: true, options: SIZES.map((s) => [s, s]) }, { name: "color", label: "Cor" },
  ...(costs ? [{ name: "cost_price", label: "Custo (R$)", type: "money", hint: "Vira custo médio a cada entrada com custo" } as StockField] : []),
  { name: "sale_price", label: "Preço de venda (R$)", type: "money" }, { name: "promo_price", label: "Preço promocional (R$)", type: "money" },
  { name: "promo_until", label: "Promocional válido até", type: "date", hint: "Vazio = até ser removido" }, { name: "first_entry_on", label: "Data de entrada", type: "date", hint: "Preenchida automaticamente na primeira entrada" },
  { name: "description", label: "Descrição", type: "textarea" },
];
export const gradeFields = (o: Opts, costs: boolean): StockField[] => [
  { name: "name", label: "Nome do modelo", span: 2 }, { name: "base_sku", label: "SKU base / código do modelo", placeholder: "KY-MOL-01" },
  { name: "colors", label: "Cores (separe por vírgula)", placeholder: "Rosa, Azul" },
  { name: "sizes", label: "Tamanhos", type: "multi", options: SIZES.map((s) => [s, s]) },
  { name: "brand_id", label: "Marca", type: "select", allowEmpty: true, options: o2(o.brands) }, { name: "supplier_id", label: "Fornecedor", type: "select", allowEmpty: true, options: o2(o.suppliers) },
  { name: "collection_id", label: "Coleção", type: "select", allowEmpty: true, options: o2(o.collections) }, { name: "category", label: "Categoria" }, { name: "subcategory", label: "Subcategoria" },
  ...(costs ? [{ name: "cost_price", label: "Custo (R$)", type: "money" } as StockField] : []), { name: "sale_price", label: "Preço de venda (R$)", type: "money" },
  { name: "description", label: "Descrição", type: "textarea" },
];
