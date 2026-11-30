/**
 * Central de WhatsApp (BUSINESS_RULES.md §45–50): rótulos e regras puras, sem dependências de servidor.
 */
export const STAGES: [string, string][] = [
  ["novo_contato", "Novo contato"], ["em_atendimento", "Em atendimento"], ["identificacao", "Identificação da necessidade"],
  ["produtos_apresentados", "Produtos apresentados"], ["aguardando_resposta", "Aguardando resposta"], ["negociacao", "Negociação"],
  ["venda_concluida", "Venda concluída"], ["venda_perdida", "Venda perdida"], ["pos_venda", "Pós-venda"],
];
export const STAGE_LABEL: Record<string, string> = Object.fromEntries(STAGES);
export const OPEN_FUNNEL = ["identificacao", "produtos_apresentados", "aguardando_resposta", "negociacao"];
export const LOST_REASONS: Record<string, string> = {
  preco: "Preço", sem_tamanho: "Não tinha o tamanho", sem_estoque: "Sem estoque do produto", sem_resposta: "Cliente parou de responder",
  comprou_concorrente: "Comprou em outro lugar", frete_prazo: "Frete ou prazo de entrega", so_pesquisando: "Só estava pesquisando",
  nao_gostou: "Não gostou dos produtos", pagamento: "Forma de pagamento", outro: "Outro",
};
export const TEMPLATE_STATUS: Record<string, { l: string; v: "outline" | "success" | "warning" | "danger" | "info" }> = {
  rascunho: { l: "Rascunho", v: "outline" }, em_analise: { l: "Em análise na Meta", v: "info" }, aprovado: { l: "Aprovado", v: "success" },
  rejeitado: { l: "Rejeitado", v: "danger" }, pausado: { l: "Pausado", v: "warning" }, desativado: { l: "Desativado", v: "outline" },
};
export const TEMPLATE_CATEGORY: Record<string, string> = { marketing: "Marketing (exige consentimento)", utility: "Utilidade (pedido, retirada, pós-venda)", authentication: "Autenticação" };
export const CAMPAIGN_KINDS: Record<string, string> = { reativacao: "Reativação", pos_venda: "Pós-venda", recuperacao: "Recuperação de oportunidades", oferta: "Oferta", relacionamento: "Relacionamento" };
export const CAMPAIGN_STATUS: Record<string, { l: string; v: "outline" | "success" | "warning" | "danger" | "info" }> = {
  rascunho: { l: "Rascunho", v: "outline" }, aguardando_aprovacao: { l: "Aguardando aprovação", v: "warning" }, aprovada: { l: "Aprovada", v: "success" },
  em_execucao: { l: "Em execução", v: "info" }, concluida: { l: "Concluída", v: "outline" }, cancelada: { l: "Cancelada", v: "outline" },
};

/** Janela de atendimento de 24h contada da última mensagem do cliente (regra da WhatsApp Business Platform). */
export function serviceWindow(lastInboundAt: string | null, now = Date.now()): { open: boolean; endsAt: Date | null; minutesLeft: number } {
  if (!lastInboundAt) return { open: false, endsAt: null, minutesLeft: 0 };
  const end = new Date(Date.parse(lastInboundAt) + 24 * 3600 * 1000);
  const left = Math.floor((end.getTime() - now) / 60000);
  return { open: left > 0, endsAt: end, minutesLeft: Math.max(0, left) };
}

/** Variáveis {{1}}, {{2}}… de um template. */
export function templateVars(body: string): number {
  let max = 0;
  for (const m of body.matchAll(/\{\{(\d+)\}\}/g)) max = Math.max(max, Number(m[1]));
  return max;
}
export function renderTemplate(body: string, values: string[]): string {
  return body.replace(/\{\{(\d+)\}\}/g, (_, n) => values[Number(n) - 1] ?? `{{${n}}}`);
}

/** Telefone para o formato internacional usado pela API (só dígitos, com DDI 55 quando faltar). */
export function toWaId(phone: string | null | undefined): string | null {
  const d = (phone ?? "").replace(/\D/g, "");
  if (d.length === 10 || d.length === 11) return "55" + d;
  if (d.length >= 12 && d.length <= 15) return d;
  return null;
}
export function formatPhone(d: string | null | undefined): string {
  const x = (d ?? "").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  if (x.length === 11) return `(${x.slice(0, 2)}) ${x.slice(2, 7)}-${x.slice(7)}`;
  if (x.length === 10) return `(${x.slice(0, 2)}) ${x.slice(2, 6)}-${x.slice(6)}`;
  return d ?? "";
}
