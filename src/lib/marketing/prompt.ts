/** Montagem do contexto e das instruções do Estúdio criativo (BUSINESS_RULES.md §30). */
import { CREATIVE_FORMATS, PIECE_KINDS, STYLES, type CreativeFormat, type PieceKind, type Style } from "./formats";

export interface GenParams {
  kind: PieceKind; objective?: string; audience?: string; tone?: string; style?: Style; duration?: string; cta?: string; format?: CreativeFormat | "";
  brief?: string; campaign_id?: string; product_id?: string; brand_id?: string;
}
export interface GenContext {
  orgName: string; today: string;
  guidelines: { tagline?: string | null; positioning?: string | null; tone_of_voice?: string | null; audience?: string | null; words_use?: string | null; words_avoid?: string | null;
    colors?: { name: string; hex: string; use?: string }[]; fonts?: { name: string; use?: string }[]; hashtags?: string | null; legal_notes?: string | null } | null;
  assets: { file_name: string; category: string | null }[];
  product: { name: string; sku: string | null; brand: string | null; category: string | null; price: number | null; stock: number | null; margin_pct: number | null; max_discount_pct: number | null } | null;
  brand: string | null;
  campaign: { name: string; objective: string | null; starts_on: string; ends_on: string | null; audience: string | null; conditions: string | null; max_discount_pct: number | null; vigente: boolean } | null;
  activeConditions: { name: string; ends_on: string | null; conditions: string | null }[];
}

export const STRUCTURED_KINDS: PieceKind[] = ["storyboard", "carrossel"];

const OUTPUT: Record<PieceKind, string> = {
  copy_instagram: "Entregue 2 opções de legenda (gancho na primeira linha, corpo curto, CTA, até 5 hashtags) separadas por '---'.",
  copy_trafego: "Entregue 3 variações para anúncio: texto principal (até 125 caracteres no começo), título (até 40) e descrição (até 30), separadas por '---'.",
  whatsapp: "Entregue 2 mensagens curtas para WhatsApp individual, tom de conversa, com emoji moderado e CTA claro, separadas por '---'.",
  grupo_vip: "Entregue 2 mensagens para o Grupo VIP: abertura que gere exclusividade, oferta/lançamento, prazo REAL se informado e CTA, separadas por '---'.",
  descricao_produto: "Entregue descrição para e-commerce: título otimizado, parágrafo de benefícios para os pais, lista de características (só as informadas) e guia de uso/cuidados genérico.",
  carrossel: "Responda SOMENTE com JSON: {\"titulo\":string,\"cartelas\":[{\"numero\":n,\"titulo\":string,\"texto\":string,\"visual\":string}],\"legenda\":string}. Máximo 10 cartelas, 1080x1350.",
  roteiro_reels: "Entregue roteiro com: gancho (0-3s), desenvolvimento por blocos com tempo, texto na tela, fala/locução, sugestão de áudio e CTA final. Respeite a duração.",
  roteiro_influenciadora: "Entregue roteiro para influenciadora: objetivo, pontos obrigatórios, falas sugeridas (naturais, em primeira pessoa), cenas, o que NÃO falar, CTA e menção correta à loja.",
  roteiro_institucional: "Entregue roteiro institucional: conceito, narração completa, cenas com tempo, trilha sugerida e assinatura final.",
  storyboard: "Responda SOMENTE com JSON: {\"titulo\":string,\"duracao_total_s\":n,\"cenas\":[{\"numero\":n,\"duracao_s\":n,\"enquadramento\":string,\"acao\":string,\"texto_tela\":string,\"audio\":string}]}.",
  headline: "Entregue 10 headlines curtas (até 7 palavras cada) para texto sobre vídeo, uma por linha, sem numeração.",
  briefing_arte: "Entregue briefing para designer: objetivo, formato e dimensões exatas, hierarquia de texto (título, apoio, CTA), elementos visuais, uso de cores e fontes da marca, referências da biblioteca a seguir e o que evitar.",
  campanha_completa: "Entregue plano de campanha: conceito e nome, objetivo mensurável, público, mecânica comercial (só condições informadas), cronograma por semana, peças por canal com formato, roteiro do Grupo VIP, pauta para influenciadoras, sugestão de tráfego pago e indicadores de sucesso.",
};

export const GENERATION_RULES = `Você é o time criativo interno da Bambolê, loja de moda infantil (prematuro ao 18/20) no Complexo Terraço, Jaboticabal-SP, com loja física, WhatsApp, Grupo VIP, Instagram @voudebambole e e-commerce voudebambole.com.br.
Regras obrigatórias:
- Português do Brasil. Fale com mães, pais e responsáveis. Nunca dirija apelo de compra diretamente à criança (publicidade infantil abusiva é proibida: Resolução Conanda 163 e CONAR).
- Use SOMENTE preços, descontos, prazos, estoques e condições presentes no contexto. Se algo não foi informado, deixe um marcador como [PREÇO] ou [PRAZO] em vez de inventar.
- "Escassez real": só mencione quantidade limitada com o número de estoque informado. Sem estoque informado, não fale em últimas unidades.
- Condições de campanhas encerradas NÃO estão vigentes e não podem ser usadas.
- Respeite tom de voz, palavras a usar e a evitar, cores e fontes da identidade visual quando informadas.
- Você gera apenas texto. Não diga que criou imagens; para artes, entregue briefing.
- Nada é publicado automaticamente: o texto é um rascunho que passará por aprovação.`;

export function buildUserPrompt(p: GenParams, c: GenContext): string {
  const g = c.guidelines;
  const lines: string[] = [`Tarefa: ${PIECE_KINDS[p.kind].label}.`, OUTPUT[p.kind]];
  if (p.objective) lines.push(`Objetivo: ${p.objective}`);
  if (p.audience) lines.push(`Público: ${p.audience}`);
  if (p.tone) lines.push(`Tom de comunicação: ${p.tone}`);
  if (p.style) lines.push(`Estilo: ${STYLES[p.style]}`);
  if (p.duration) lines.push(`Duração: ${p.duration}`);
  if (p.cta) lines.push(`Chamada para ação: ${p.cta}`);
  if (p.format) lines.push(`Formato: ${CREATIVE_FORMATS[p.format].label} (${CREATIVE_FORMATS[p.format].size}; ${CREATIVE_FORMATS[p.format].note}).`);
  if (p.brief) lines.push(`Observações de quem pediu: ${p.brief}`);
  lines.push("", `CONTEXTO (hoje é ${c.today}):`);
  if (g) {
    lines.push(`Identidade: ${[g.tagline && `assinatura "${g.tagline}"`, g.positioning && `posicionamento: ${g.positioning}`, g.tone_of_voice && `tom de voz: ${g.tone_of_voice}`,
      g.audience && `público: ${g.audience}`, g.words_use && `usar: ${g.words_use}`, g.words_avoid && `evitar: ${g.words_avoid}`, g.hashtags && `hashtags: ${g.hashtags}`].filter(Boolean).join("; ") || "não preenchida"}.`);
    if (g.colors?.length) lines.push(`Cores: ${g.colors.map((x) => `${x.name} ${x.hex}${x.use ? ` (${x.use})` : ""}`).join(", ")}.`);
    if (g.fonts?.length) lines.push(`Fontes: ${g.fonts.map((x) => `${x.name}${x.use ? ` (${x.use})` : ""}`).join(", ")}.`);
    if (g.legal_notes) lines.push(`Regras legais/comerciais da loja: ${g.legal_notes}`);
  } else lines.push("Identidade visual: ainda não cadastrada.");
  if (c.assets.length) lines.push(`Referências na biblioteca: ${c.assets.slice(0, 30).map((a) => `${a.file_name} [${a.category ?? "arquivo"}]`).join("; ")}.`);
  if (c.brand) lines.push(`Marca em foco: ${c.brand}.`);
  if (c.product) {
    const pr = c.product;
    lines.push(`Produto: ${pr.name}${pr.sku ? ` (${pr.sku})` : ""}${pr.brand ? `, marca ${pr.brand}` : ""}${pr.category ? `, ${pr.category}` : ""}; preço ${pr.price !== null ? `R$ ${pr.price.toFixed(2).replace(".", ",")}` : "não informado"}; estoque ${pr.stock !== null ? `${pr.stock} unidade(s)` : "não informado"}; desconto máximo que preserva a margem mínima ${pr.max_discount_pct !== null ? `${pr.max_discount_pct}%` : "não calculável"}.`);
  }
  if (c.campaign) {
    const k = c.campaign;
    lines.push(`Campanha: ${k.name} (${k.starts_on}${k.ends_on ? ` a ${k.ends_on}` : ""})${k.vigente ? "" : " — ENCERRADA: não use as condições dela"}; objetivo: ${k.objective ?? "—"}; público: ${k.audience ?? "—"}; condições comerciais: ${k.vigente ? (k.conditions ?? "não informadas") : "não vigentes"}${k.vigente && k.max_discount_pct !== null ? `; desconto máximo ${k.max_discount_pct}%` : ""}.`);
  }
  lines.push(c.activeConditions.length ? `Condições comerciais vigentes hoje: ${c.activeConditions.map((x) => `${x.name}: ${x.conditions ?? "sem condição definida"}${x.ends_on ? ` (até ${x.ends_on})` : ""}`).join(" | ")}.` : "Nenhuma condição promocional vigente hoje.");
  return lines.join("\n");
}
