/**
 * Central de produtividade (BUSINESS_RULES.md §51–57): rótulos e regras puras.
 */
export const TASK_STATUSES: [string, string][] = [
  ["caixa_entrada", "Caixa de entrada"], ["a_fazer", "A fazer"], ["em_andamento", "Em andamento"], ["aguardando", "Aguardando"],
  ["em_revisao", "Em revisão"], ["concluida", "Concluída"], ["cancelada", "Cancelada"],
];
export const STATUS_LABEL: Record<string, string> = Object.fromEntries(TASK_STATUSES);
export const OPEN_STATUSES = ["caixa_entrada", "a_fazer", "em_andamento", "aguardando", "em_revisao"];
export const PRIORITIES: [string, string][] = [["urgente", "Urgente"], ["alta", "Alta"], ["media", "Média"], ["baixa", "Baixa"]];
export const PRIORITY_LABEL: Record<string, string> = Object.fromEntries(PRIORITIES);
export const PRIORITY_RANK: Record<string, number> = { urgente: 0, alta: 1, media: 2, baixa: 3 };
export const DEPARTMENTS: [string, string][] = [
  ["diretoria", "Diretoria"], ["financeiro", "Financeiro"], ["comercial", "Comercial"], ["compras", "Compras"], ["estoque", "Estoque"],
  ["marketing", "Marketing"], ["crm", "Relacionamento (CRM)"], ["ecommerce", "E-commerce"], ["equipe", "Equipe"], ["administrativo", "Administrativo"], ["geral", "Geral"],
];
export const DEPARTMENT_LABEL: Record<string, string> = Object.fromEntries(DEPARTMENTS);
export const PROJECT_STATUS: Record<string, { l: string; v: "outline" | "info" | "warning" | "success" | "danger" }> = {
  planejado: { l: "Planejado", v: "outline" }, em_andamento: { l: "Em andamento", v: "info" }, pausado: { l: "Pausado", v: "warning" }, concluido: { l: "Concluído", v: "success" }, cancelado: { l: "Cancelado", v: "outline" },
};
export const EVENT_KINDS: [string, string][] = [
  ["compromisso", "Compromisso"], ["reuniao_representante", "Reunião com representante"], ["reuniao_equipe", "Reunião de equipe"], ["gravacao", "Gravação"],
  ["entrega_mercadoria", "Entrega de mercadoria"], ["lancamento", "Lançamento"], ["data_comemorativa", "Data comemorativa"], ["administrativo", "Tarefa administrativa"], ["outro", "Outro"],
];
export const EVENT_LABEL: Record<string, string> = Object.fromEntries(EVENT_KINDS);
export const AGENDA_SOURCES: Record<string, string> = { evento: "Compromisso", tarefa: "Tarefa", financeiro: "Financeiro", campanha: "Campanha", compras: "Entrega", marketing: "Marketing", lembrete: "Lembrete", data: "Data comercial" };

export type Recurrence = { freq: "daily" | "weekly" | "monthly" | "yearly"; interval?: number; weekdays?: number[]; monthday?: number; until?: string };
const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (s: string, n: number) => { const d = new Date(s + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const isoDow = (s: string) => { const g = new Date(s + "T12:00:00Z").getUTCDay(); return g === 0 ? 7 : g; };

/** Mesma regra de next_occurrence (SQL): próxima data da série ou null se terminou. */
export function nextOccurrence(r: Recurrence, from: string): string | null {
  const n = Math.max(1, r.interval ?? 1);
  let d: string | null = null;
  if (r.freq === "daily") d = addDays(from, n);
  else if (r.freq === "weekly") {
    const wd = r.weekdays ?? [];
    if (!wd.length) d = addDays(from, 7 * n);
    else {
      const base = addDays(from, -(isoDow(from) - 1));
      for (let i = 1; i <= 7 * n + 7; i++) {
        const c = addDays(from, i), weeks = Math.floor((Date.parse(c) - Date.parse(base)) / (7 * 864e5));
        if (wd.includes(isoDow(c)) && weeks % n === 0) { d = c; break; }
      }
    }
  } else if (r.freq === "monthly") {
    const f = new Date(from + "T12:00:00Z"), md = r.monthday ?? f.getUTCDate();
    const y = f.getUTCFullYear(), m = f.getUTCMonth() + n;
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    d = iso(new Date(Date.UTC(y, m, Math.min(md, last), 12)));
  } else if (r.freq === "yearly") { const f = new Date(from + "T12:00:00Z"); f.setUTCFullYear(f.getUTCFullYear() + n); d = iso(f); }
  if (d && r.until && d > r.until) return null;
  return d;
}
const WD = ["", "seg", "ter", "qua", "qui", "sex", "sáb", "dom"];
export function describeRecurrence(r: Recurrence | null | undefined): string {
  if (!r) return "Não se repete";
  const n = Math.max(1, r.interval ?? 1);
  const base = r.freq === "daily" ? (n === 1 ? "Todo dia" : `A cada ${n} dias`)
    : r.freq === "weekly" ? `${n === 1 ? "Toda semana" : `A cada ${n} semanas`}${r.weekdays?.length ? ` (${r.weekdays.map((w) => WD[w]).join(", ")})` : ""}`
    : r.freq === "monthly" ? `${n === 1 ? "Todo mês" : `A cada ${n} meses`}${r.monthday ? ` no dia ${r.monthday}` : ""}`
    : n === 1 ? "Todo ano" : `A cada ${n} anos`;
  return r.until ? `${base}, até ${r.until.split("-").reverse().join("/")}` : base;
}

// ------------------------------------------------------------------ classificação da caixa de entrada (sem IA)
export type InboxSuggestion = { tipo: "tarefa" | "lembrete" | "anotacao" | "evento"; titulo: string; departamento: string | null; prioridade: "baixa" | "media" | "alta" | "urgente"; prazo: string | null; motivo: string; origem: "regras" | "ia" };
const DEPT_WORDS: [string, RegExp][] = [
  ["financeiro", /\b(pagar|boleto|conta|fatura|imposto|banco|fluxo|caixa|dre|cobran|receber|pix)\b/i],
  ["compras", /\b(pedido|fornecedor|representante|cole[cç][aã]o|grade|comprar|or[cç]amento de mercadoria)\b/i],
  ["estoque", /\b(estoque|invent[aá]rio|etiqueta|reposi[cç][aã]o|contagem)\b/i],
  ["marketing", /\b(post|instagram|reels|campanha|foto|v[ií]deo|grava[cç][aã]o|influenc|an[uú]ncio|tr[aá]fego|vitrine|arte)\b/i],
  ["crm", /\b(cliente|vip|fideliza|p[oó]s-venda|aniversari)\b/i],
  ["ecommerce", /\b(site|e-?commerce|tray|loja virtual|frete)\b/i],
  ["equipe", /\b(treinamento|escala|f[eé]rias|contrata|vendedora|reuni[aã]o de equipe|folha)\b/i],
  ["comercial", /\b(venda|meta|desconto|promo[cç][aã]o|atendimento)\b/i],
];
export function ruleSuggestion(text: string, today: string): InboxSuggestion {
  const t = text.trim();
  const low = t.toLowerCase();
  const tipo: InboxSuggestion["tipo"] = /^(lembrar|lembrete|me lembra)/.test(low) ? "lembrete" : /^(ideia|id[eé]ia|anotar|nota)\b/.test(low) ? "anotacao"
    : /\b(reuni[aã]o|encontro|visita|consulta|grava[cç][aã]o)\b.*\b(\d{1,2}h|\d{1,2}:\d{2})/.test(low) ? "evento" : "tarefa";
  const dep = DEPT_WORDS.find(([, re]) => re.test(t))?.[0] ?? null;
  const prioridade = /\b(urgente|urg[eê]ncia|agora|imediat)/.test(low) ? "urgente" : /\b(hoje|importante|priorit)/.test(low) ? "alta" : "media";
  let prazo: string | null = null;
  if (/\bhoje\b/.test(low)) prazo = today;
  else if (/(^|[^a-zà-ú])amanh[aã]($|[^a-zà-ú])/.test(low)) prazo = addDays(today, 1);
  else { const m = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(low); if (m) { const y = m[3] ? (m[3].length === 2 ? "20" + m[3] : m[3]) : today.slice(0, 4); const c = `${y}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`; if (!Number.isNaN(Date.parse(c))) prazo = c < today && !m[3] ? `${Number(y) + 1}${c.slice(4)}` : c; } }
  const titulo = t.replace(/^(lembrar de|lembrar|lembrete:?|me lembra de|ideia:?|anotar:?|tarefa:?)\s*/i, "").replace(/\s+/g, " ").slice(0, 200);
  return { tipo, titulo: titulo.charAt(0).toUpperCase() + titulo.slice(1), departamento: dep, prioridade, prazo, motivo: "Sugestão automática por palavras-chave", origem: "regras" };
}

// ------------------------------------------------------------------ modelos de projeto
export type TemplateTask = { t: string; d: string; o: number; p?: "baixa" | "media" | "alta" | "urgente"; after?: number[] };
export const PROJECT_TEMPLATES: Record<string, { name: string; department: string; days: number; description: string; tasks: TemplateTask[] }> = {
  natal: { name: "Campanha de Natal", department: "marketing", days: 75, description: "Planejamento, compras, produção, vitrine, equipe e análise da campanha de Natal.", tasks: [
    { t: "Definir meta de vendas e orçamento da campanha", d: "diretoria", o: 0, p: "alta" }, { t: "Revisar estoque e planejar pedidos de Natal com as marcas", d: "compras", o: 3, p: "alta", after: [0] },
    { t: "Definir condições comerciais (com margem de contribuição)", d: "comercial", o: 7, after: [0] }, { t: "Aprovar campanha no Marketing Studio", d: "marketing", o: 12, p: "alta", after: [2] },
    { t: "Gravar fotos e vídeos dos looks de Natal", d: "marketing", o: 20, after: [3] }, { t: "Montar vitrine e decoração da loja", d: "comercial", o: 30 },
    { t: "Treinar equipe: embrulhos, trocas e atendimento", d: "equipe", o: 32 }, { t: "Programar posts, anúncios e mensagens do Grupo VIP", d: "marketing", o: 35, after: [4] },
    { t: "Acompanhar vendas diárias e reposição", d: "comercial", o: 45 }, { t: "Analisar resultados e registrar aprendizados", d: "diretoria", o: 75, after: [8] }] },
  black: { name: "Black Bambolê", department: "comercial", days: 45, description: "Campanha de Black Friday com descontos que preservam a margem.", tasks: [
    { t: "Selecionar produtos parados e calcular desconto máximo (Estoque › Inteligência)", d: "estoque", o: 0, p: "alta" }, { t: "Definir regras e prazos da Black Bambolê", d: "comercial", o: 3, after: [0] },
    { t: "Aprovar campanha e peças", d: "marketing", o: 8, p: "alta", after: [1] }, { t: "Aquecer o Grupo VIP e as clientes consentidas", d: "crm", o: 14, after: [2] },
    { t: "Preparar o site (preços, banners, frete)", d: "ecommerce", o: 18, after: [1] }, { t: "Etiquetar e organizar a loja", d: "estoque", o: 20 },
    { t: "Escala reforçada da equipe", d: "equipe", o: 20 }, { t: "Analisar margem real e giro pós-campanha", d: "diretoria", o: 45 }] },
  colecao: { name: "Nova coleção", department: "compras", days: 90, description: "Da seleção de marcas ao lançamento da coleção.", tasks: [
    { t: "Analisar vendas da coleção anterior por marca e tamanho", d: "compras", o: 0, p: "alta" }, { t: "Definir orçamento (Open to Buy)", d: "financeiro", o: 5, after: [0] },
    { t: "Reuniões com representantes", d: "compras", o: 10, after: [1] }, { t: "Fechar pedidos e grades", d: "compras", o: 25, p: "alta", after: [2] },
    { t: "Receber, conferir e cadastrar produtos", d: "estoque", o: 60, after: [3] }, { t: "Fotos e conteúdo de lançamento", d: "marketing", o: 65, after: [4] },
    { t: "Lançamento para o Grupo VIP", d: "crm", o: 70, after: [5] }, { t: "Acompanhar sell-through das primeiras semanas", d: "comercial", o: 90 }] },
  financeiro: { name: "Organização financeira", department: "financeiro", days: 60, description: "Estruturar contas, categorias, conciliação e rotina financeira.", tasks: [
    { t: "Cadastrar contas bancárias e saldos iniciais", d: "financeiro", o: 0, p: "alta" }, { t: "Revisar plano de contas e categorias do DRE", d: "financeiro", o: 5 },
    { t: "Lançar contas a pagar dos próximos 90 dias", d: "financeiro", o: 7, after: [0] }, { t: "Importar extratos e conciliar", d: "financeiro", o: 14, after: [0] },
    { t: "Definir pró-labore e retiradas dos sócios", d: "diretoria", o: 20 }, { t: "Criar rotina semanal de fluxo de caixa", d: "financeiro", o: 30 }, { t: "Primeiro fechamento mensal com DRE", d: "financeiro", o: 45 }] },
  reforma: { name: "Reforma da loja", department: "administrativo", days: 60, description: "Orçamentos, cronograma e execução da reforma.", tasks: [
    { t: "Definir escopo e orçamento máximo", d: "diretoria", o: 0, p: "alta" }, { t: "Levantar 3 orçamentos", d: "administrativo", o: 5, after: [0] },
    { t: "Aprovar fornecedor e cronograma", d: "diretoria", o: 15, after: [1] }, { t: "Comunicar clientes sobre horários", d: "crm", o: 20 },
    { t: "Acompanhar execução", d: "administrativo", o: 25 }, { t: "Fotos e divulgação do novo espaço", d: "marketing", o: 60 }] },
  expansao: { name: "Expansão", department: "diretoria", days: 120, description: "Estudo e implantação de nova unidade ou canal.", tasks: [
    { t: "Estudo de viabilidade (mercado, ponto, investimento)", d: "diretoria", o: 0, p: "alta" }, { t: "Projeção financeira e payback", d: "financeiro", o: 15, after: [0] },
    { t: "Decisão dos sócios", d: "diretoria", o: 30, p: "alta", after: [1] }, { t: "Contrato e documentação", d: "administrativo", o: 40, after: [2] },
    { t: "Contratação e treinamento da equipe", d: "equipe", o: 80 }, { t: "Estoque inicial", d: "compras", o: 90 }, { t: "Inauguração", d: "marketing", o: 120 }] },
  ecommerce: { name: "Desenvolvimento do e-commerce", department: "ecommerce", days: 90, description: "Catálogo, operação e divulgação da loja virtual.", tasks: [
    { t: "Definir escopo, plataforma e integrações", d: "ecommerce", o: 0, p: "alta" }, { t: "Fotos e descrições do catálogo", d: "marketing", o: 10 },
    { t: "Integrar estoque (sem duplicar produtos)", d: "estoque", o: 20, after: [0] }, { t: "Frete, pagamentos e políticas de troca", d: "ecommerce", o: 25 },
    { t: "Testes de compra ponta a ponta", d: "ecommerce", o: 45, after: [2, 3] }, { t: "Lançamento e divulgação", d: "marketing", o: 60, after: [4] }, { t: "Acompanhar conversão e abandono", d: "ecommerce", o: 90 }] },
  treinamento: { name: "Treinamento da equipe", department: "equipe", days: 30, description: "Atendimento, produto, sistema e metas.", tasks: [
    { t: "Levantar necessidades com cada vendedora", d: "equipe", o: 0 }, { t: "Treinamento de produto e tabela de tamanhos", d: "equipe", o: 7 },
    { t: "Treinamento da plataforma (vendas, CRM, WhatsApp)", d: "equipe", o: 10 }, { t: "Técnicas de atendimento e pós-venda", d: "equipe", o: 14 },
    { t: "Avaliação e feedback individual", d: "equipe", o: 30, after: [1, 2, 3] }] },
};

// ------------------------------------------------------------------ ICS (iCalendar) para assinar no Google Calendar
export type IcsItem = { uid: string; titulo: string; inicio: string; fim: string | null; dia_inteiro: boolean; local: string | null; descricao: string | null; recorrencia: Recurrence | null; atualizado: string };
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
const fold = (line: string) => { const out: string[] = []; let l = line; while (l.length > 74) { out.push(l.slice(0, 74)); l = " " + l.slice(74); } out.push(l); return out.join("\r\n"); };
const utc = (s: string) => new Date(s).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const dateOnly = (s: string, tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(s)).replace(/-/g, "");
function rrule(r: Recurrence): string {
  const parts = [`FREQ=${r.freq.toUpperCase()}`];
  if (r.interval && r.interval > 1) parts.push(`INTERVAL=${r.interval}`);
  if (r.freq === "weekly" && r.weekdays?.length) parts.push(`BYDAY=${r.weekdays.map((w) => ["", "MO", "TU", "WE", "TH", "FR", "SA", "SU"][w]).join(",")}`);
  if (r.freq === "monthly" && r.monthday) parts.push(`BYMONTHDAY=${r.monthday}`);
  if (r.until) parts.push(`UNTIL=${r.until.replace(/-/g, "")}T235959Z`);
  return parts.join(";");
}
export function buildIcs(items: IcsItem[], tz: string, calName: string): string {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Bambole Gestao 360//Agenda//PT-BR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", `X-WR-CALNAME:${esc(calName)}`, `X-WR-TIMEZONE:${tz}`];
  for (const it of items) {
    lines.push("BEGIN:VEVENT", `UID:${it.uid}@bambole-gestao-360`, `DTSTAMP:${utc(it.atualizado)}`, `SUMMARY:${esc(it.titulo)}`);
    if (it.dia_inteiro) {
      const d = dateOnly(it.inicio, tz); const n = new Date(Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8) + 1)).toISOString().slice(0, 10).replace(/-/g, "");
      lines.push(`DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${n}`);
    } else {
      lines.push(`DTSTART:${utc(it.inicio)}`, `DTEND:${utc(it.fim ?? new Date(Date.parse(it.inicio) + 3600000).toISOString())}`);
    }
    if (it.local) lines.push(`LOCATION:${esc(it.local)}`);
    if (it.descricao) lines.push(`DESCRIPTION:${esc(it.descricao.slice(0, 1000))}`);
    if (it.recorrencia) lines.push(`RRULE:${rrule(it.recorrencia)}`);
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
