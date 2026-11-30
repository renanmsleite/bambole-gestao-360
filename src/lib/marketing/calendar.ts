/**
 * Calendário comercial brasileiro para varejo infantil (BUSINESS_RULES.md §27).
 * Datas móveis calculadas (Páscoa, Carnaval, Dia das Mães/Pais, Black Friday).
 * `leadDays` = antecedência recomendada para começar a campanha.
 */
export type DateRelevance = "muito_alta" | "alta" | "media";
export interface CommercialDate { date: string; end?: string; name: string; relevance: DateRelevance; leadDays: number; note: string }

const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const addDays = (s: string, n: number) => new Date(Date.parse(s + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
function nthWeekday(y: number, m: number, weekday: number, n: number) { // weekday 0=domingo
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  return iso(y, m, 1 + ((weekday - first + 7) % 7) + (n - 1) * 7);
}
/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher). */
export function easter(y: number) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(y, month, day);
}
export function blackFriday(y: number) { return addDays(nthWeekday(y, 11, 4, 4), 1); }

export function commercialDates(y: number, storeAnniversary?: string | null): CommercialDate[] {
  const e = easter(y);
  const list: CommercialDate[] = [
    { date: iso(y, 1, 10), end: iso(y, 2, 20), name: "Volta às aulas", relevance: "alta", leadDays: 21, note: "Roupas básicas, tênis, mochilas e uniformes de educação física; famílias compram com lista." },
    { date: addDays(e, -47), name: "Carnaval", relevance: "media", leadDays: 21, note: "Fantasias e acessórios infantis; bailinhos de escola e clubes." },
    { date: iso(y, 3, 15), name: "Dia do Consumidor", relevance: "media", leadDays: 10, note: "Data de oferta; cuidado para não ensinar a cliente a esperar desconto." },
    { date: e, name: "Páscoa", relevance: "media", leadDays: 21, note: "Looks de família e presentes com tema; combina com coleção outono." },
    { date: nthWeekday(y, 5, 0, 2), name: "Dia das Mães", relevance: "alta", leadDays: 30, note: "Tal mãe, tal filha, kits mãe-bebê e presentes pagos pelo pai/filhos." },
    { date: iso(y, 6, 1), end: iso(y, 7, 15), name: "Festas juninas", relevance: "alta", leadDays: 30, note: "Trajes caipiras infantis vendem por encomenda de escola: anuncie cedo." },
    { date: iso(y, 7, 1), end: iso(y, 7, 31), name: "Férias de julho", relevance: "media", leadDays: 14, note: "Inverno, viagens e passeios; boa janela para liquidar coleção de inverno no fim do mês." },
    { date: iso(y, 7, 26), name: "Dia dos Avós", relevance: "media", leadDays: 14, note: "Avós são compradores frequentes de presente: comunicação para eles." },
    { date: nthWeekday(y, 8, 0, 2), name: "Dia dos Pais", relevance: "media", leadDays: 21, note: "Kits pai e filho e presentes do bebê para o pai." },
    { date: iso(y, 9, 15), name: "Dia do Cliente", relevance: "media", leadDays: 10, note: "Ação de relacionamento para quem já comprou (Grupo VIP)." },
    { date: iso(y, 10, 12), name: "Dia das Crianças", relevance: "muito_alta", leadDays: 30, note: "Maior data do segmento ao lado do Natal: estoque, vitrine e influenciadoras com antecedência." },
    { date: blackFriday(y), name: "Black Friday", relevance: "alta", leadDays: 21, note: "Preço precisa ser real; prefira poucas peças com margem calculada a desconto geral." },
    { date: iso(y, 12, 25), name: "Natal", relevance: "muito_alta", leadDays: 45, note: "Looks de festa, presentes e embalagem; ticket médio mais alto do ano." },
    { date: iso(y, 12, 31), name: "Réveillon", relevance: "media", leadDays: 14, note: "Roupa branca e de festa infantil." },
  ];
  if (storeAnniversary) list.push({ date: `${y}-${storeAnniversary.slice(5, 10)}`, name: "Aniversário da Bambolê", relevance: "alta", leadDays: 30, note: "Data própria: relacionamento, brindes e condição para clientes fiéis." });
  return list.sort((a, b) => a.date.localeCompare(b.date));
}

/** Datas que caem (ou cujo preparo começa) no intervalo. */
export function datesInRange(from: string, to: string, storeAnniversary?: string | null): (CommercialDate & { prepStart: string })[] {
  const ys = new Set([Number(from.slice(0, 4)), Number(to.slice(0, 4)), Number(to.slice(0, 4)) + 1]);
  return [...ys].flatMap((y) => commercialDates(y, storeAnniversary)).map((d) => ({ ...d, prepStart: addDays(d.date, -d.leadDays) }))
    .filter((d) => (d.end ?? d.date) >= from && d.prepStart <= to).sort((a, b) => a.date.localeCompare(b.date));
}

export const RELEVANCE_LABEL: Record<DateRelevance, string> = { muito_alta: "Muito alta", alta: "Alta", media: "Média" };

/** Sazonalidade típica do varejo infantil (referência para o planejamento, não dado da loja). */
export const SEASONALITY = [
  { months: [1, 2], text: "Liquidação de verão e volta às aulas." },
  { months: [3, 4], text: "Lançamento outono-inverno; Páscoa." },
  { months: [5, 6, 7], text: "Pico de inverno, Dia das Mães e festas juninas." },
  { months: [8, 9], text: "Liquidação de inverno; lançamento primavera-verão." },
  { months: [10, 11, 12], text: "Dia das Crianças, Black Friday e Natal: maior faturamento do ano." },
];
