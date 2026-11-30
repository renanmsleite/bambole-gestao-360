/** Padrões criativos da Bambolê (dimensões em pixels; A4 em mm). */
export const CREATIVE_FORMATS = {
  feed: { label: "Feed", size: "1080×1350", w: 1080, h: 1350, note: "Proporção 4:5" },
  stories: { label: "Stories", size: "1080×1920", w: 1080, h: 1920, note: "9:16; deixe 250 px livres no topo e na base" },
  reels: { label: "Reels", size: "1080×1920", w: 1080, h: 1920, note: "9:16; capa legível no recorte 1080×1350" },
  carrossel: { label: "Carrossel", size: "1080×1350 por cartela", w: 1080, h: 1350, note: "Até 10 cartelas" },
  ecommerce: { label: "Foto de e-commerce", size: "1000×1000", w: 1000, h: 1000, note: "Fundo neutro, produto centralizado" },
  headline_png: { label: "Headline para vídeo", size: "PNG com fundo transparente", w: 1080, h: 1920, note: "Exportável no Banco de headlines" },
  a4: { label: "Material administrativo", size: "A4 (210×297 mm)", w: 2480, h: 3508, note: "300 dpi" },
} as const;
export type CreativeFormat = keyof typeof CREATIVE_FORMATS;

export const PIECE_KINDS = {
  copy_instagram: { label: "Copy para Instagram", group: "copy" },
  copy_trafego: { label: "Copy para tráfego pago", group: "copy" },
  whatsapp: { label: "Mensagem para WhatsApp", group: "copy" },
  grupo_vip: { label: "Mensagem para o Grupo VIP", group: "copy" },
  descricao_produto: { label: "Descrição de produto", group: "copy" },
  carrossel: { label: "Carrossel", group: "copy" },
  roteiro_reels: { label: "Roteiro de Reels", group: "roteiro" },
  roteiro_influenciadora: { label: "Roteiro para influenciadora", group: "roteiro" },
  roteiro_institucional: { label: "Roteiro de vídeo institucional", group: "roteiro" },
  storyboard: { label: "Storyboard", group: "storyboard" },
  headline: { label: "Headlines", group: "headline" },
  briefing_arte: { label: "Briefing para arte", group: "copy" },
  campanha_completa: { label: "Campanha completa", group: "campanha" },
} as const;
export type PieceKind = keyof typeof PIECE_KINDS;

export const STYLES = { conversao: "Conversão", urgencia: "Urgência", escassez_real: "Escassez real", institucional: "Institucional", emocional: "Emocional",
  informativo: "Informativo", premium: "Premium", natural: "Natural", viral: "Viral" } as const;
export type Style = keyof typeof STYLES;

export const PIECE_STATUS: Record<string, { l: string; v: "outline" | "warning" | "success" | "danger" | "default" }> = {
  rascunho: { l: "Rascunho", v: "outline" }, em_aprovacao: { l: "Em aprovação", v: "warning" }, aprovado: { l: "Aprovado", v: "success" },
  reprovado: { l: "Reprovado", v: "danger" }, arquivado: { l: "Arquivado", v: "default" },
};
export const CAMPAIGN_STAGES = [
  ["ideia", "Ideia"], ["planejamento", "Planejamento"], ["producao", "Produção"], ["aprovacao", "Aprovação"], ["agendada", "Agendada"],
  ["em_andamento", "Em andamento"], ["finalizada", "Finalizada"], ["analisada", "Analisada"],
] as const;
export const STAGE_LABEL: Record<string, string> = { ...Object.fromEntries(CAMPAIGN_STAGES), cancelada: "Cancelada" };
export const POST_STATUS: Record<string, { l: string; v: "outline" | "warning" | "success" | "danger" | "default" | "info" }> = {
  ideia: { l: "Ideia", v: "outline" }, producao: { l: "Produção", v: "info" }, aprovacao: { l: "Em aprovação", v: "warning" }, aprovado: { l: "Aprovado", v: "success" },
  reprovado: { l: "Reprovado", v: "danger" }, publicado: { l: "Publicado", v: "default" }, cancelado: { l: "Cancelado", v: "default" },
};
export const CHANNELS = { instagram: "Instagram", tiktok: "TikTok", facebook: "Facebook", youtube: "YouTube", whatsapp: "WhatsApp", grupo_vip: "Grupo VIP", email: "E-mail", site: "Site", outro: "Outro" } as const;
export const POST_FORMATS = { feed: "Feed", stories: "Stories", reels: "Reels", carrossel: "Carrossel", video: "Vídeo", texto: "Texto", live: "Live", outro: "Outro" } as const;

export const ASSET_CATEGORIES: [string, string][] = [["logo", "Logo oficial"], ["fonte", "Fonte"], ["paleta", "Paleta de cores"], ["referencia", "Referência visual"],
  ["foto_loja", "Foto da loja"], ["foto_produto", "Foto de produto"], ["material_aprovado", "Material aprovado"]];
