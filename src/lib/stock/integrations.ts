/**
 * Integração de catálogo e estoque com ERP e e-commerce (voudebambole.com.br).
 *
 * Hoje: planilha exportada do ERP ou da loja virtual → `buildProductPreview` → RPC `import_products`.
 * Futuro (API): um adaptador por sistema implementa `CatalogAdapter`, roda no servidor (rota protegida ou
 * tarefa agendada) e chama a MESMA RPC com `p_source` = 'erp' | 'ecommerce' | 'tray'. Cada produto guarda o
 * id externo em `product_external_refs` (único por origem), então reprocessar não duplica: a ordem de
 * identificação é id externo → código de barras → SKU. Vendas do site entram por `import_sales`
 * (deduplicadas por documento) e baixam o estoque pelo mesmo núcleo `apply_stock`.
 * Credenciais ficam só em variáveis de ambiente do servidor; nada roda sem a integração configurada.
 */
import type { ProductImportRow } from "./index";

export type CatalogSource = "erp" | "ecommerce" | "tray";
export interface CatalogAdapter {
  readonly source: CatalogSource;
  /** Produtos alterados desde a data (ISO), já normalizados. `quantity` só quando o sistema é dono do saldo. */
  fetchProducts(since: string | null): Promise<ProductImportRow[]>;
  /** Saldo publicado para o site: disponível (saldo − reservas) por SKU. Implementação depende da API do e-commerce. */
  pushAvailability?(items: { sku: string; available: number }[]): Promise<void>;
}

/** Quem é dono do saldo define o modo de importação: o ERP define ('definir'); o site nunca sobrescreve a loja ('ignorar'). */
export function stockModeFor(source: CatalogSource, erpOwnsStock: boolean): "definir" | "ignorar" {
  return source === "erp" && erpOwnsStock ? "definir" : "ignorar";
}
