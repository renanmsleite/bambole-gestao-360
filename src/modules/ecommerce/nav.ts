export const ECOM_NAV = [
  ["/ecommerce", "Painel"], ["/ecommerce/produtos", "Produtos"], ["/ecommerce/fotografias", "Fotografias"], ["/ecommerce/descricoes", "Descrições"], ["/ecommerce/seo", "SEO"],
  ["/ecommerce/categorias", "Categorias"], ["/ecommerce/pedidos", "Pedidos"], ["/ecommerce/pagamentos", "Pagamentos"], ["/ecommerce/envios", "Envios"], ["/ecommerce/cupons", "Cupons"],
  ["/ecommerce/carrinhos", "Carrinhos abandonados"], ["/ecommerce/relatorios", "Relatórios"], ["/ecommerce/integracoes", "Integrações"],
] as const;
export const STATUS_GROUP_LABEL: Record<string, string> = { aguardando: "Aguardando pagamento", pago: "Pago", enviado: "Enviado", cancelado: "Cancelado", outro: "Outro" };
export const LISTING_STATUS: Record<string, string> = { rascunho: "Rascunho", revisao: "Em revisão", pronto: "Pronto", publicado: "Publicado", pausado: "Pausado" };
