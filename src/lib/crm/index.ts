/**
 * CRM de moda infantil (BUSINESS_RULES.md §30–36): rótulos, regras puras de contato,
 * WhatsApp por link (sem envio automático) e leitura de planilha de clientes.
 */
import { parseBRDate } from "../format";

export const AUTO_SEGMENTS: Record<string, { l: string; d: string }> = {
  novos: { l: "Novos", d: "Primeira compra nos últimos dias configurados" },
  vip: { l: "VIP", d: "Gasto em 12 meses acima do mínimo configurado" },
  recorrentes: { l: "Recorrentes", d: "Número mínimo de compras em 12 meses" },
  alto_valor: { l: "Alto valor", d: "20% que mais gastaram no total" },
  potenciais: { l: "Potenciais", d: "Cadastrados sem compra ou com 1 compra recente" },
  inativos_30: { l: "Inativos 30+ dias", d: "Última compra há 30 dias ou mais" },
  inativos_60: { l: "Inativos 60+ dias", d: "Última compra há 60 dias ou mais" },
  inativos_90: { l: "Inativos 90+ dias", d: "Última compra há 90 dias ou mais" },
  inativos_180: { l: "Inativos 180+ dias", d: "Última compra há 180 dias ou mais" },
};

export const RFM_SEGMENTS: Record<string, { d: string; acao: string }> = {
  "Campeões": { d: "Compraram há pouco, compram muito e gastam muito", acao: "Novidades em primeira mão e benefícios VIP; não precisam de desconto" },
  "Leais": { d: "Compram com frequência", acao: "Programa de fidelidade e lançamentos das marcas preferidas" },
  "Novos/Promissores": { d: "Compraram há pouco, poucas vezes", acao: "Pós-venda caprichado e segunda compra em até 60 dias" },
  "Potenciais leais": { d: "Recentes com frequência média", acao: "Sugestões de complemento e upgrade de tamanho" },
  "Não pode perder": { d: "Compravam muito, sumiram", acao: "Contato pessoal da vendedora antes de qualquer oferta" },
  "Em risco": { d: "Já compraram mais de uma vez, estão se afastando", acao: "Reativação com novidade no tamanho atual da criança" },
  "Hibernando": { d: "Pouca compra, pouca recência", acao: "Conteúdo e novidades; desconto só com estoque parado" },
  "Perdidos": { d: "Muito tempo sem comprar", acao: "Uma tentativa de reativação; sem insistência" },
  "Sem compras": { d: "Cadastrados sem compra registrada", acao: "Boas-vindas e convite para visitar a loja" },
};

export const TASK_KINDS: Record<string, string> = {
  agradecimento: "Agradecimento", satisfacao: "Satisfação", novidades: "Novidades", reativacao: "Reativação", relacionamento: "Relacionamento",
  recompra: "Recompra", oferta: "Oferta personalizada", complementar: "Venda complementar", upgrade: "Upgrade de tamanho", fidelizacao: "Fidelização", aniversario: "Aniversário",
};
export const TASK_STATUS: Record<string, { l: string; v: "outline" | "success" | "warning" | "danger" }> = {
  pendente: { l: "Pendente", v: "warning" }, feita: { l: "Feita", v: "success" }, sem_resposta: { l: "Sem resposta", v: "outline" }, cancelada: { l: "Cancelada", v: "outline" },
};
export const INTERACTION_CHANNELS: Record<string, string> = { whatsapp: "WhatsApp", loja: "Loja", ligacao: "Ligação", email: "E-mail", instagram: "Instagram", outro: "Outro" };
export const INTERACTION_KINDS: Record<string, string> = {
  atendimento: "Atendimento", pos_venda: "Pós-venda", oferta: "Oferta", reclamacao: "Reclamação", troca: "Troca", duvida: "Dúvida", relacionamento: "Relacionamento",
};
export const INTERACTION_OUTCOMES: Record<string, string> = {
  respondeu: "Respondeu", sem_resposta: "Sem resposta", comprou: "Comprou", agendou: "Agendou visita", nao_quer_contato: "Não quer contato", resolvido: "Resolvido",
};
export const CONSENT_CHANNELS: Record<string, string> = { whatsapp: "WhatsApp", email: "E-mail", sms: "SMS", ligacao: "Ligação" };
export const CONSENT_PURPOSES: Record<string, string> = { marketing: "Ofertas e novidades", pos_venda: "Pós-venda", pesquisa: "Pesquisa de satisfação" };
export const CONSENT_SOURCES: Record<string, string> = { loja: "Na loja", whatsapp: "Pelo WhatsApp", site: "Site", formulario: "Formulário", importacao: "Importação", outro: "Outro" };
export const CONTACT_PREFS: Record<string, string> = { whatsapp: "WhatsApp", email: "E-mail", ligacao: "Ligação", loja: "Só na loja", instagram: "Instagram" };

/** Contatos que oferecem produto exigem consentimento de marketing; pós-venda de uma compra é relacionamento contratual. */
export const MARKETING_KINDS = new Set(["novidades", "reativacao", "recompra", "oferta", "complementar", "upgrade", "fidelizacao", "aniversario"]);
export function contactAllowed(kind: string, consent: Record<string, { granted: boolean }> | null, channel = "whatsapp"): { ok: boolean; reason?: string } {
  const c = consent ?? {};
  if (c[`${channel}:marketing`]?.granted === false && MARKETING_KINDS.has(kind)) return { ok: false, reason: "O cliente recusou ofertas por este canal." };
  if (MARKETING_KINDS.has(kind) && !c[`${channel}:marketing`]?.granted) return { ok: false, reason: "Sem consentimento registrado para ofertas por este canal." };
  if (kind === "satisfacao" && c[`${channel}:pesquisa`]?.granted === false) return { ok: false, reason: "O cliente recusou pesquisas." };
  return { ok: true };
}

/** Normaliza telefone brasileiro para o formato do wa.me (55 + DDD + número). */
export function waPhone(phone: string | null | undefined): string | null {
  const d = (phone ?? "").replace(/\D/g, "");
  if (d.length === 10 || d.length === 11) return "55" + d;
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) return d;
  return null;
}
/** Link que abre a conversa no WhatsApp da vendedora com o texto pronto: o envio é sempre feito por uma pessoa. */
export function waLink(phone: string | null | undefined, text: string): string | null {
  const p = waPhone(phone);
  return p ? `https://wa.me/${p}?text=${encodeURIComponent(text)}` : null;
}

export const firstName = (n: string) => n.trim().split(/\s+/)[0] ?? n;

/** Texto-base sem IA, editável antes de enviar. Não cita preço nem condição promocional. */
export function defaultMessage(kind: string, name: string, store: string, products: { nome: string; tamanho?: string | null }[] = []): string {
  const n = firstName(name), list = products.slice(0, 3).map((p) => `• ${p.nome}${p.tamanho ? ` (tam. ${p.tamanho})` : ""}`).join("\n");
  const prod = list ? `\n\nSeparei estas opções:\n${list}` : "";
  switch (kind) {
    case "agradecimento": return `Oi, ${n}! Aqui é da ${store}. Obrigada pela compra! Qualquer dúvida sobre tamanho ou troca, é só me chamar por aqui. 💛`;
    case "satisfacao": return `Oi, ${n}! Tudo bem? As peças que você levou da ${store} serviram direitinho? Sua opinião ajuda muito a gente.`;
    case "novidades": return `Oi, ${n}! Chegaram novidades das marcas que você mais gosta aqui na ${store}.${prod}\n\nQuer que eu separe para você ver?`;
    case "reativacao": return `Oi, ${n}! Faz um tempinho que você não passa na ${store}. Chegou coisa nova no tamanho que você costuma levar.${prod}\n\nPosso te mostrar?`;
    case "recompra": return `Oi, ${n}! Está chegando a época em que você costuma renovar as peças. Separei algumas opções na ${store}.${prod}`;
    case "upgrade": return `Oi, ${n}! As crianças crescem rápido 😊 Já temos o próximo tamanho das marcas que você leva.${prod}\n\nQuer que eu reserve?`;
    case "complementar": return `Oi, ${n}! Separei algumas peças que combinam com o que você levou da ${store}.${prod}`;
    case "oferta": return `Oi, ${n}! Separei peças da marca e do tamanho que você compra, com uma condição especial para você.${prod}\n\nPosso te passar os detalhes?`;
    case "fidelizacao": return `Oi, ${n}! Obrigada por escolher a ${store}. Sempre que chegar novidade no seu tamanho eu te aviso por aqui, tudo bem?`;
    case "aniversario": return `Oi, ${n}! Este mês tem aniversário aí na família 🎉 Se quiser ideias de presente, a ${store} separa para você.`;
    default: return `Oi, ${n}! Aqui é da ${store}. Tudo bem?`;
  }
}

// ------------------------------------------------------------------ importação de clientes
export const CUSTOMER_COLUMNS: Record<string, string[]> = {
  name: ["nome", "cliente", "nome_cliente", "nome_do_cliente", "responsavel", "nome_responsavel"],
  phone: ["telefone", "celular", "whatsapp", "fone", "telefone_celular"],
  email: ["email", "e_mail", "mail"],
  city: ["cidade", "municipio"],
  instagram: ["instagram", "insta"],
  channel_name: ["canal", "origem", "canal_aquisicao", "como_conheceu"],
  registered_on: ["data_cadastro", "cadastro", "cliente_desde", "data"],
  consent: ["aceita_whatsapp", "consentimento", "aceita_ofertas", "optin", "opt_in", "aceita_marketing"],
  brands: ["marcas", "marcas_preferidas", "marca"],
  sizes: ["tamanhos", "tamanho", "tamanhos_usuais"],
  categories: ["categorias", "interesses", "categoria"],
  notes: ["observacoes", "obs", "notas"],
};
export const CUSTOMER_TEMPLATE_HEADERS = ["nome", "telefone", "email", "cidade", "instagram", "canal", "data_cadastro", "aceita_whatsapp", "marcas", "tamanhos", "categorias", "observacoes"];

export interface CustomerImportRow {
  name: string; phone: string | null; email: string | null; city: string | null; instagram: string | null; channel_name: string | null; registered_on: string | null;
  consent?: "true" | "false"; brands: string[]; sizes: string[]; categories: string[]; notes: string | null;
}
export interface CustomerPreview { line: number; status: "ok" | "erro" | "duplicado_arquivo"; errors: string[]; warnings: string[]; data: CustomerImportRow | null }

const pick = (r: Record<string, string>, key: string) => { for (const k of CUSTOMER_COLUMNS[key]!) if (r[k] !== undefined && r[k]!.trim() !== "") return r[k]!.trim(); return ""; };
const list = (v: string) => v.split(/[;,|/]/).map((x) => x.trim()).filter(Boolean).slice(0, 12);
const YES = new Set(["sim", "s", "yes", "y", "true", "1", "x", "aceita", "aceito"]), NO = new Set(["nao", "não", "n", "no", "false", "0", "recusa", "recusou"]);

export function buildCustomerPreview(rows: Record<string, string>[]): { rows: CustomerPreview[]; summary: { ok: number; erro: number; duplicado: number } } {
  const seen = new Map<string, number>();
  const out = rows.map((r, i): CustomerPreview => {
    const line = i + 2, errors: string[] = [], warnings: string[] = [];
    const name = pick(r, "name"), phoneRaw = pick(r, "phone"), emailRaw = pick(r, "email").toLowerCase();
    if (name.length < 2) errors.push("Nome ausente.");
    const digits = phoneRaw.replace(/\D/g, "");
    if (phoneRaw && !(digits.length >= 10 && digits.length <= 13)) errors.push(`Telefone inválido: ${phoneRaw}`);
    if (emailRaw && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(emailRaw)) errors.push(`E-mail inválido: ${emailRaw}`);
    if (!phoneRaw && !emailRaw) warnings.push("Sem telefone nem e-mail: não será possível deduplicar nem contatar.");
    const regRaw = pick(r, "registered_on"), reg = regRaw ? parseBRDate(regRaw) ?? (/^\d{4}-\d{2}-\d{2}/.test(regRaw) ? regRaw.slice(0, 10) : null) : null;
    if (regRaw && !reg) warnings.push(`Data de cadastro não reconhecida (${regRaw}); será usada a data de hoje.`);
    const cRaw = pick(r, "consent").toLowerCase();
    const consent = YES.has(cRaw) ? "true" : NO.has(cRaw) ? "false" : undefined;
    if (cRaw && !consent) warnings.push(`Consentimento "${cRaw}" não reconhecido: ficará sem consentimento.`);
    const key = digits ? digits.slice(-11) : emailRaw;
    if (key && seen.has(key)) return { line, status: "duplicado_arquivo", errors: [`Repete a linha ${seen.get(key)}.`], warnings, data: null };
    if (key) seen.set(key, line);
    if (errors.length) return { line, status: "erro", errors, warnings, data: null };
    return { line, status: "ok", errors, warnings, data: {
      name, phone: phoneRaw || null, email: emailRaw || null, city: pick(r, "city") || null, instagram: pick(r, "instagram").replace(/^@/, "") || null,
      channel_name: pick(r, "channel_name") || null, registered_on: reg, ...(consent ? { consent } : {}),
      brands: list(pick(r, "brands")), sizes: list(pick(r, "sizes")).map((s) => s.toUpperCase()), categories: list(pick(r, "categories")), notes: pick(r, "notes") || null } };
  });
  return { rows: out, summary: { ok: out.filter((x) => x.status === "ok").length, erro: out.filter((x) => x.status === "erro").length, duplicado: out.filter((x) => x.status === "duplicado_arquivo").length } };
}

/** Regras de segmento personalizado (avaliadas sobre crm_customer_stats). */
export interface SegmentRules {
  min_spent?: number | null; max_spent?: number | null; min_orders?: number | null; max_orders?: number | null; min_days?: number | null; max_days?: number | null;
  brand_id?: string | null; size?: string | null; category?: string | null; city?: string | null; channel?: string | null; rfm?: string | null; auto?: string | null; consent?: boolean | null;
}
export interface StatRow {
  customer_id: string; name: string; phone: string | null; email: string | null; city: string | null; marketing_consent: boolean; orders: number; total_spent: number | string;
  days_since: number | null; top_brands: { id: string; nome: string }[]; top_sizes: { nome: string }[]; top_categories: { nome: string }[]; preferred_channel: string | null;
  rfm_segment: string; segments: string[]; usual_sizes?: string[]; preferred_brand_ids?: string[]; interest_categories?: string[];
}
export function matchSegment(r: StatRow, s: SegmentRules): boolean {
  const spent = Number(r.total_spent);
  const eq = (a: string | null | undefined, b: string) => (a ?? "").toLocaleLowerCase("pt-BR").trim() === b.toLocaleLowerCase("pt-BR").trim();
  if (s.min_spent != null && spent < s.min_spent) return false;
  if (s.max_spent != null && spent > s.max_spent) return false;
  if (s.min_orders != null && r.orders < s.min_orders) return false;
  if (s.max_orders != null && r.orders > s.max_orders) return false;
  if (s.min_days != null && (r.days_since === null || r.days_since < s.min_days)) return false;
  if (s.max_days != null && (r.days_since === null || r.days_since > s.max_days)) return false;
  if (s.brand_id && !r.top_brands.some((b) => b.id === s.brand_id) && !(r.preferred_brand_ids ?? []).includes(s.brand_id)) return false;
  if (s.size && !r.top_sizes.some((z) => eq(z.nome, s.size!)) && !(r.usual_sizes ?? []).some((z) => eq(z, s.size!))) return false;
  if (s.category && !r.top_categories.some((c) => eq(c.nome, s.category!)) && !(r.interest_categories ?? []).some((c) => eq(c, s.category!))) return false;
  if (s.city && !eq(r.city, s.city)) return false;
  if (s.channel && !eq(r.preferred_channel, s.channel)) return false;
  if (s.rfm && r.rfm_segment !== s.rfm) return false;
  if (s.auto && !r.segments.includes(s.auto)) return false;
  if (s.consent && !r.marketing_consent) return false;
  return true;
}

export const SPEND_BANDS: [string, number, number | null][] = [["Até R$ 199", 0, 199.99], ["R$ 200 a 499", 200, 499.99], ["R$ 500 a 999", 500, 999.99], ["R$ 1.000 a 1.999", 1000, 1999.99], ["R$ 2.000 ou mais", 2000, null]];
