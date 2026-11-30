/**
 * Arquitetura de integração com ERP.
 *
 * Hoje: o usuário exporta uma planilha do ERP → `buildSalesPreview` → RPC `import_sales`.
 * Futuro (API): um adaptador por ERP implementa `ErpAdapter`, roda no servidor (rota protegida
 * ou tarefa agendada), converte os registros para `ImportSale` e chama a MESMA RPC com
 * `source: "api"`. A deduplicação usa (org, origem, documento), então reprocessar um período
 * não duplica vendas. Credenciais do ERP ficam só em variáveis de ambiente do servidor.
 */
import type { ImportSale } from "../import";

export interface ErpSyncWindow { from: string; to: string }
export interface ErpAdapter {
  /** Identificador do ERP, gravado em import_batches.provider. */
  readonly provider: string;
  /** Busca vendas fechadas na janela, já no formato de importação. */
  fetchSales(window: ErpSyncWindow): Promise<ImportSale[]>;
}

/** Converte uma venda normalizada no payload aceito pela RPC import_sales. */
export function toImportPayload(s: ImportSale, toISO: (date: string, time?: string) => string) {
  return {
    external_id: s.external_id, sold_at: toISO(s.date, s.time ?? "12:00"), time_known: Boolean(s.time),
    customer_name: s.customer_name, customer_phone: s.customer_phone, seller_name: s.seller_name, channel_name: s.channel_name,
    campaign_name: s.campaign_name, payment_method: s.payment_method, installments: s.installments, discount: s.discount,
    items: s.items.map((i) => ({ description: i.description, sku: i.sku, brand_name: i.brand_name, category: i.category, size: i.size, color: i.color,
      quantity: i.quantity, unit_price: i.unit_price, list_price: i.list_price, unit_cost: i.unit_cost })),
  };
}
