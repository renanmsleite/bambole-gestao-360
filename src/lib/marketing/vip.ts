/** Grupo VIP: boas práticas de aquisição (referência, não dado da loja) e sugestões por regra. */
export const VIP_ACQUISITION = [
  { title: "Convite no caixa", detail: "Toda venda presencial termina com o convite e o QR code do grupo; registre quantos entraram por semana." },
  { title: "Benefício claro e real", detail: "Pré-venda de coleção, reserva de peças e condições só para o grupo. Não prometa desconto permanente." },
  { title: "Link na bio e nos stories", detail: "Destaque fixo \"Grupo VIP\" no Instagram e chamada semanal nos stories com o que o grupo ganhou." },
  { title: "Indicação", detail: "Membro que indica uma amiga ganha um mimo na próxima compra (custo definido e com limite)." },
  { title: "Embalagem e sacola", detail: "Cartão com QR code dentro da sacola e nos pedidos do e-commerce." },
  { title: "Influenciadoras locais", detail: "Parceria com chamada para o grupo, medindo entradas no dia da publicação." },
];

export interface VipMsg { kind: string; status: string; planned_at: string; sent_at: string | null; offer_valid_until: string | null; clicks: number | null; orders: number | null; members_at_send: number | null }

export function vipSuggestions(msgs: VipMsg[], todayISO: string, members: number | null, members30: number | null): { title: string; detail: string }[] {
  const out: { title: string; detail: string }[] = [];
  const now = Date.parse(todayISO + "T12:00:00Z");
  const sent = msgs.filter((m) => m.status === "enviado" && m.sent_at);
  const last14 = sent.filter((m) => now - Date.parse(m.sent_at!) <= 14 * 864e5);
  const offers = last14.filter((m) => m.kind === "oferta").length;
  if (last14.length >= 4 && offers / last14.length > 0.6) out.push({ title: "Grupo virando só oferta", detail: `${offers} de ${last14.length} mensagens dos últimos 14 dias foram ofertas. Intercale conteúdo, bastidores e relacionamento para o grupo não ser silenciado.` });
  const planned = msgs.filter((m) => ["rascunho", "em_aprovacao", "aprovado"].includes(m.status) && Date.parse(m.planned_at) >= now && Date.parse(m.planned_at) - now <= 7 * 864e5);
  if (planned.length < 2) out.push({ title: "Menos de 2 mensagens planejadas para a semana", detail: "Cadência sugerida: 2 a 4 mensagens semanais, uma delas sem venda direta." });
  const expired = msgs.filter((m) => ["rascunho", "em_aprovacao", "aprovado"].includes(m.status) && m.offer_valid_until && m.offer_valid_until < todayISO);
  if (expired.length) out.push({ title: `${expired.length} mensagem(ns) com oferta vencida`, detail: "Revise antes de enviar: condição vencida não pode ser comunicada como vigente." });
  const pendingApproval = msgs.filter((m) => m.status === "em_aprovacao").length;
  if (pendingApproval) out.push({ title: `${pendingApproval} mensagem(ns) aguardando aprovação`, detail: "Nada é enviado sem aprovação." });
  const withClicks = sent.filter((m) => m.clicks !== null && m.members_at_send);
  if (withClicks.length >= 3) {
    const rate = withClicks.reduce((a, m) => a + m.clicks! / m.members_at_send!, 0) / withClicks.length;
    out.push({ title: `Taxa média de clique de ${(rate * 100).toFixed(1).replace(".", ",")}%`, detail: "Compare por tipo de mensagem e repita o formato que mais gera clique e pedido." });
  } else out.push({ title: "Registre cliques e pedidos de cada envio", detail: "Sem esses números não dá para saber que tipo de mensagem funciona no grupo." });
  if (members !== null && members30 !== null) {
    const g = members - members30;
    out.push({ title: g >= 0 ? `+${g} membros em 30 dias` : `${g} membros em 30 dias`, detail: g <= 0 ? "Grupo parado ou encolhendo: reforce o convite no caixa e no Instagram." : "Mantenha o convite ativo nos pontos de contato." });
  } else out.push({ title: "Registre o tamanho do grupo semanalmente", detail: "Com dois registros separados por 30 dias o crescimento passa a ser medido." });
  return out;
}
