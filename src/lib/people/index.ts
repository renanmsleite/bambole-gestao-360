/** Gestão de Pessoas — regras puras (espelham o banco onde há cálculo). */

export const CONTRACT_LABEL: Record<string, string> = { clt: "CLT", pj: "PJ", estagio: "Estágio", temporario: "Temporário", autonomo: "Autônomo", socio: "Sócio(a)", outro: "Outro" };
export const EMPLOYEE_STATUS: Record<string, string> = { ativo: "Ativo", afastado: "Afastado", desligado: "Desligado" };
export const SHIFT_KIND: Record<string, string> = { trabalho: "Trabalho", folga: "Folga", treinamento: "Treinamento" };
export const ENTRY_KIND: Record<string, string> = { entrada: "Entrada", inicio_intervalo: "Início do intervalo", fim_intervalo: "Fim do intervalo", saida: "Saída" };
export const TIME_OFF_KIND: Record<string, string> = { folga: "Folga", ferias: "Férias", compensacao: "Compensação", afastamento: "Afastamento", outro: "Outro" };
export const TIME_OFF_STATUS: Record<string, string> = { solicitado: "Aguardando", aprovado: "Aprovado", recusado: "Recusado", cancelado: "Cancelado" };
export const GOAL_METRIC: Record<string, string> = { numero: "Número", percentual: "Percentual", moeda: "Valor (R$)", sim_nao: "Sim/Não" };
export const GOAL_STATUS: Record<string, string> = { em_andamento: "Em andamento", atingida: "Atingida", nao_atingida: "Não atingida", cancelada: "Cancelada" };
export const DOC_CATEGORY: Record<string, string> = {
  contrato: "Contrato", admissao: "Admissão", identificacao: "Identificação", certificado: "Certificado", politica: "Política / termo assinado",
  ferias: "Férias", atestado: "Atestado", advertencia: "Advertência", desligamento: "Desligamento", outro: "Outro",
};
/** Sempre confidenciais (o banco força). */
export const ALWAYS_CONFIDENTIAL = ["atestado", "advertencia", "identificacao", "desligamento"];

export const TRACK_CATEGORY: Record<string, { label: string; hint: string }> = {
  historia:          { label: "História da empresa", hint: "Como a Bambolê nasceu, marcos, fundadoras e o que mudou desde então." },
  cultura:           { label: "Cultura", hint: "Valores, jeito de trabalhar, o que é inegociável e como se comportar com clientes e colegas." },
  posicionamento:    { label: "Posicionamento", hint: "Para quem vendemos, por que escolhem a Bambolê, tom de voz e promessa da marca." },
  atendimento:       { label: "Atendimento ao cliente", hint: "Recepção, escuta, sugestão por idade e tamanho, provador, fechamento e despedida." },
  vendas:            { label: "Técnicas de vendas", hint: "Sondagem, venda casada, objeções, aumentar peças por atendimento sem empurrar." },
  marcas:            { label: "Conhecimento sobre marcas", hint: "Cada marca vendida: público, modelagem, tabela de medidas, diferenciais e cuidados." },
  produtos:          { label: "Conhecimento sobre produtos", hint: "Tecidos, lavagem, tamanhos por idade, lançamentos e produtos de maior giro." },
  organizacao_loja:  { label: "Organização da loja", hint: "Araras por tamanho e cor, vitrine, exposição, etiquetas e reposição." },
  whatsapp:          { label: "Atendimento por WhatsApp", hint: "Tempo de resposta, fotos, consentimento, templates aprovados e como registrar no sistema." },
  pos_venda:         { label: "Pós-venda", hint: "Contato após a compra, trocas, recompra e aniversário da criança — só com consentimento." },
  procedimentos:     { label: "Procedimentos internos", hint: "Abertura e fechamento, caixa, trocas e devoluções, recebimento e uso da plataforma." },
  outro:             { label: "Outros", hint: "" },
};
export const LESSON_KIND: Record<string, string> = { texto: "Texto", video: "Vídeo", documento: "Documento", aula: "Aula presencial / ao vivo" };

export const CHECKLIST_CATEGORY: Record<string, string> = {
  abertura: "Abertura da loja", fechamento: "Fechamento da loja", araras: "Organização das araras", limpeza: "Limpeza", reposicao: "Reposição",
  caixa: "Conferência de caixa", recebimento: "Recebimento de mercadorias", digital: "Atendimento digital", outro: "Outro",
};
export const RUN_STATUS: Record<string, string> = { pendente: "Pendente", em_andamento: "Em andamento", concluido: "Concluído", nao_realizado: "Não realizado" };
export const WEEKDAY_SHORT = ["", "seg", "ter", "qua", "qui", "sex", "sáb", "dom"];

export const REVIEW_CRITERIA: [string, string][] = [
  ["atendimento", "Atendimento ao cliente"], ["vendas", "Resultado de vendas"], ["produto", "Conhecimento de produto"],
  ["organizacao", "Organização da loja"], ["pontualidade", "Pontualidade e assiduidade"], ["equipe", "Trabalho em equipe"], ["iniciativa", "Iniciativa"],
];

/** Modelos sugeridos — criados só quando a gestão pede, e editáveis. */
export const SUGGESTED_CHECKLISTS: { name: string; category: string; due_time: string | null; weekdays: number[]; schedule: "agendado" | "sob_demanda"; items: [string, boolean][] }[] = [
  { name: "Abertura da loja", category: "abertura", due_time: "09:15", weekdays: [1, 2, 3, 4, 5, 6], schedule: "agendado", items: [
    ["Desativar alarme e abrir a loja no horário", true], ["Ligar luzes, som e ar-condicionado", true], ["Conferir fundo de troco do caixa", true],
    ["Ligar maquininhas e conferir conexão", true], ["Conferir vitrine e manequins", true], ["Verificar mensagens do WhatsApp recebidas fora do horário", true], ["Revisar metas e campanhas do dia com a equipe", false]] },
  { name: "Fechamento da loja", category: "fechamento", due_time: "19:00", weekdays: [1, 2, 3, 4, 5, 6], schedule: "agendado", items: [
    ["Registrar todas as vendas do dia na plataforma", true], ["Fechar o caixa e conferir sangria", true], ["Guardar valores no local combinado", true],
    ["Desligar equipamentos, luzes e ar", true], ["Recolher peças dos provadores", true], ["Registrar atendimentos do dia por vendedora", false], ["Ativar alarme e trancar", true]] },
  { name: "Organização das araras", category: "araras", due_time: "11:00", weekdays: [1, 3, 5], schedule: "agendado", items: [
    ["Araras por tamanho, do menor para o maior", true], ["Cores agrupadas e cabides no mesmo sentido", true], ["Etiquetas de preço visíveis", true],
    ["Lançamentos na frente da loja", true], ["Peças danificadas separadas para análise", true]] },
  { name: "Limpeza", category: "limpeza", due_time: "10:00", weekdays: [1, 2, 3, 4, 5, 6], schedule: "agendado", items: [
    ["Balcão e caixa limpos", true], ["Provadores limpos e espelhos sem marcas", true], ["Piso varrido", true], ["Lixeiras esvaziadas", true], ["Banheiro conferido", false]] },
  { name: "Reposição", category: "reposicao", due_time: "15:00", weekdays: [1, 2, 3, 4, 5, 6], schedule: "agendado", items: [
    ["Repor tamanhos que acabaram na arara a partir do estoque", true], ["Anotar o que acabou também no estoque", true], ["Conferir reservas vencidas e devolver à arara", true]] },
  { name: "Conferência de caixa", category: "caixa", due_time: "18:45", weekdays: [1, 2, 3, 4, 5, 6], schedule: "agendado", items: [
    ["Somar dinheiro e comparar com o sistema", true], ["Conferir relatório das maquininhas (débito, crédito, PIX)", true],
    ["Registrar diferenças com justificativa", true], ["Separar comprovantes do dia", true]] },
  { name: "Recebimento de mercadorias", category: "recebimento", due_time: null, weekdays: [], schedule: "sob_demanda", items: [
    ["Conferir nota fiscal com o pedido de compra", true], ["Contar volumes e peças por grade", true], ["Registrar divergências e avarias com foto", true],
    ["Dar entrada no estoque pela plataforma", true], ["Etiquetar e separar para exposição", true]] },
  { name: "Atendimento digital", category: "digital", due_time: "17:00", weekdays: [1, 2, 3, 4, 5, 6], schedule: "agendado", items: [
    ["Responder todas as conversas do WhatsApp aguardando resposta", true], ["Atualizar etapa e oportunidade de cada atendimento", true],
    ["Responder directs e comentários do Instagram", true], ["Fazer os contatos de pós-venda da fila do CRM", false]] },
];

export const SUGGESTED_TRACK_ORDER = ["historia", "cultura", "posicionamento", "atendimento", "vendas", "marcas", "produtos", "organizacao_loja", "whatsapp", "pos_venda", "procedimentos"];

// ------------------------------------------------------------------ jornada
export type Entry = { tipo: string; hora: string; ajuste?: boolean };
/** Minutos trabalhados a partir dos registros do dia (mesma regra do banco: pares início→fim). */
export function workedMinutes(entries: { kind: string; at: string }[]): number {
  const e = [...entries].sort((a, b) => a.at.localeCompare(b.at));
  let total = 0;
  for (let i = 0; i < e.length - 1; i++) {
    if (["entrada", "fim_intervalo"].includes(e[i]!.kind) && ["inicio_intervalo", "saida"].includes(e[i + 1]!.kind))
      total += (Date.parse(e[i + 1]!.at) - Date.parse(e[i]!.at)) / 60000;
  }
  return Math.round(total);
}
export function nextEntryKinds(last: string | null): string[] {
  switch (last) {
    case null: case "saida": return ["entrada"];
    case "entrada": case "fim_intervalo": return ["inicio_intervalo", "saida"];
    case "inicio_intervalo": return ["fim_intervalo"];
    default: return ["entrada"];
  }
}
export function minutesLabel(m: number | null | undefined, signed = false): string {
  if (m === null || m === undefined) return "—";
  const sign = m < 0 ? "−" : signed && m > 0 ? "+" : "";
  const a = Math.abs(Math.round(m));
  return `${sign}${Math.floor(a / 60)}h${String(a % 60).padStart(2, "0")}`;
}
export function shiftMinutes(start: string | null, end: string | null, breakMin = 0): number {
  if (!start || !end) return 0;
  const [h1, m1] = start.split(":").map(Number), [h2, m2] = end.split(":").map(Number);
  return Math.max(0, h2! * 60 + m2! - (h1! * 60 + m1!) - breakMin);
}

// ------------------------------------------------------------------ comissão (espelha compute_commissions)
export function commission(gross: number, returns: number, pct: number, goal: number | null, bonusPct: number) {
  const base = Math.max(gross - returns, 0);
  const met = goal !== null && gross - returns >= goal;
  const value = Math.round(base * pct) / 100, bonus = met ? Math.round(base * bonusPct) / 100 : 0;
  return { base, met, value, bonus, total: Math.round((value + bonus) * 100) / 100 };
}

// ------------------------------------------------------------------ datas
export function mondayOf(iso: string): string {
  const d = new Date(iso + "T12:00:00Z"); const dow = d.getUTCDay() || 7; d.setUTCDate(d.getUTCDate() - dow + 1); return d.toISOString().slice(0, 10);
}
export function addDaysISO(iso: string, n: number): string { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
export function isoWeekday(iso: string): number { return new Date(iso + "T12:00:00Z").getUTCDay() || 7; }
export function monthStart(iso: string): string { return iso.slice(0, 7) + "-01"; }
export function monthEnd(iso: string): string { const d = new Date(monthStart(iso) + "T12:00:00Z"); d.setUTCMonth(d.getUTCMonth() + 1, 0); return d.toISOString().slice(0, 10); }
export function addMonthsISO(iso: string, n: number): string { const d = new Date(monthStart(iso) + "T12:00:00Z"); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); }

// ------------------------------------------------------------------ LGPD
export function cpfValid(raw: string): boolean {
  const c = raw.replace(/\D/g, "");
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
  for (const n of [9, 10]) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += Number(c[i]) * (n + 1 - i);
    const dv = ((sum * 10) % 11) % 10;
    if (dv !== Number(c[n])) return false;
  }
  return true;
}
/** Exibe só os 3 dígitos do meio, como manda a boa prática de minimização. */
export function maskCpf(c: string | null | undefined): string {
  if (!c) return "—";
  const d = c.replace(/\D/g, "");
  return d.length === 11 ? `***.${d.slice(3, 6)}.***-**` : "—";
}

// ------------------------------------------------------------------ vídeo
/** Converte links do YouTube/Vimeo em endereço de incorporação; outros links abrem em nova aba. */
export function videoEmbed(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return null;
    const host = u.hostname.replace(/^www\.|^m\./, "");
    if (host === "youtu.be") return `https://www.youtube-nocookie.com/embed/${u.pathname.slice(1)}`;
    if (host === "youtube.com") {
      const id = u.searchParams.get("v") ?? (u.pathname.startsWith("/shorts/") ? u.pathname.split("/")[2] : null);
      return id ? `https://www.youtube-nocookie.com/embed/${id}` : null;
    }
    if (host === "vimeo.com" && /^\/\d+/.test(u.pathname)) return `https://player.vimeo.com/video/${u.pathname.split("/")[1]}`;
    return null;
  } catch { return null; }
}

export type Question = { q: string; options: string[]; correct: number };
/** Lê questões no formato de texto: enunciado na 1ª linha, alternativas abaixo, a correta marcada com "*". Blocos separados por linha em branco. */
export function parseQuestions(text: string): { questions: Question[]; errors: string[] } {
  const blocks = text.split(/\n\s*\n/).map((b) => b.split("\n").map((l) => l.trim()).filter(Boolean)).filter((b) => b.length);
  const questions: Question[] = [], errors: string[] = [];
  blocks.forEach((b, i) => {
    const [q, ...opts] = b;
    const correct = opts.findIndex((o) => o.startsWith("*"));
    const options = opts.map((o) => o.replace(/^\*\s*/, "").replace(/^[-•]\s+/, "").replace(/^[a-eA-E][).]\s+/, ""));
    if (!q || q.length < 3) errors.push(`Questão ${i + 1}: enunciado muito curto.`);
    else if (options.length < 2) errors.push(`Questão ${i + 1}: informe pelo menos 2 alternativas.`);
    else if (correct < 0 || opts.filter((o) => o.startsWith("*")).length > 1) errors.push(`Questão ${i + 1}: marque exatamente uma alternativa correta com *.`);
    else questions.push({ q, options, correct });
  });
  return { questions, errors };
}
export function questionsToText(qs: Question[]): string {
  return qs.map((q) => [q.q, ...q.options.map((o, i) => (i === q.correct ? `* ${o}` : `- ${o}`))].join("\n")).join("\n\n");
}
