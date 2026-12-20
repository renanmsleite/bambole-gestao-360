// Conversão das respostas oficiais das APIs para as tabelas da plataforma (funções puras).

// ---------------------------------------------------------------- Meta Ads (Insights API)
export type MetaInsight = { campaign_id?: string; campaign_name?: string; date_start?: string; date_stop?: string; spend?: string; reach?: string; impressions?: string; clicks?: string;
  actions?: { action_type: string; value: string }[]; action_values?: { action_type: string; value: string }[] };
const PURCHASE = ["omni_purchase", "purchase", "offsite_conversion.fb_pixel_purchase", "onsite_web_purchase"];
const CONVERSATION = ["onsite_conversion.messaging_conversation_started_7d", "onsite_conversion.total_messaging_connection"];
const LEAD = ["lead", "onsite_conversion.lead_grouped", "offsite_conversion.fb_pixel_lead"];
const pickAction = (list: { action_type: string; value: string }[] | undefined, types: string[]) => {
  for (const t of types) { const a = list?.find((x) => x.action_type === t); if (a) return Number(a.value); }
  return null;
};
const int = (v: string | undefined) => (v === undefined || v === "" ? null : Math.round(Number(v)));
export function metaInsightRow(i: MetaInsight) {
  if (!i.campaign_id || !i.date_start) return null;
  const purchases = pickAction(i.actions, PURCHASE), revenue = pickAction(i.action_values, PURCHASE);
  return { external_id: i.campaign_id, name: (i.campaign_name || `Campanha ${i.campaign_id}`).slice(0, 160), day: i.date_start, end: i.date_stop ?? i.date_start,
    spend: Math.max(0, Math.round(Number(i.spend ?? 0) * 100) / 100), reach: int(i.reach), impressions: int(i.impressions), clicks: int(i.clicks),
    conversions: purchases === null ? null : Math.round(purchases), leads: (() => { const l = pickAction(i.actions, LEAD); return l === null ? null : Math.round(l); })(),
    revenue: revenue === null ? null : Math.round(revenue * 100) / 100,
    conversations: (() => { const c = pickAction(i.actions, CONVERSATION); return c === null ? null : Math.round(c); })() };
}
/** Janela incremental: reprocessa 3 dias antes do último dia sincronizado (atribuição muda), no máximo 37 dias na primeira vez. */
export function metaWindow(lastDay: string | null | undefined, today: string): { since: string; until: string } {
  const d = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
  const since = lastDay ? d(lastDay, -3) : d(today, -36);
  return { since: since < d(today, -36) ? d(today, -36) : since, until: today };
}

// ---------------------------------------------------------------- Instagram
export type IgMedia = { id: string; caption?: string; media_type?: string; media_product_type?: string; permalink?: string; timestamp?: string; like_count?: number; comments_count?: number };
export function igMediaRow(m: IgMedia) {
  return { media_id: m.id, media_type: m.media_type ?? null, media_product: m.media_product_type ?? null, caption: m.caption ? m.caption.slice(0, 2200) : null,
    permalink: m.permalink ?? null, posted_at: m.timestamp ?? null, like_count: m.like_count ?? null, comments_count: m.comments_count ?? null };
}
/** Métricas de publicação aceitas por tipo (Insights do Instagram); pedir métrica inválida derruba a chamada inteira. */
export function igMediaMetrics(m: { media_type?: string | null; media_product?: string | null }): string[] {
  if (m.media_product === "STORY") return ["reach", "views", "replies", "shares"];
  if (m.media_product === "REELS") return ["reach", "views", "saved", "shares", "comments", "likes", "total_interactions"];
  return ["reach", "views", "saved", "shares", "total_interactions"];
}
export function igInsightsToObject(data: { name: string; values?: { value: number }[]; total_value?: { value: number } }[] | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  for (const d of data ?? []) { const v = d.total_value?.value ?? d.values?.[0]?.value; if (typeof v === "number") out[d.name] = v; }
  return out;
}

// ---------------------------------------------------------------- Google Calendar
export type GEvent = { id: string; status?: string; summary?: string; description?: string; location?: string; start?: { date?: string; dateTime?: string }; end?: { date?: string; dateTime?: string }; htmlLink?: string };
export function googleEventRow(e: GEvent, tz = "America/Sao_Paulo") {
  if (e.status === "cancelled") return { cancelled: true as const, google_event_id: e.id };
  const allDay = Boolean(e.start?.date && !e.start?.dateTime);
  const starts = e.start?.dateTime ?? (e.start?.date ? `${e.start.date}T00:00:00-03:00` : null);
  if (!starts) return null;
  let ends = e.end?.dateTime ?? (e.end?.date ? `${e.end.date}T00:00:00-03:00` : null);
  if (ends && Date.parse(ends) < Date.parse(starts)) ends = null;
  const title = (e.summary ?? "").trim();
  void tz;
  return { cancelled: false as const, google_event_id: e.id, title: title.length >= 2 ? title.slice(0, 200) : "Compromisso (Google)", starts_at: starts, ends_at: ends, all_day: allDay,
    location: e.location?.slice(0, 300) ?? null, description: e.description ? e.description.slice(0, 4000) : null };
}
export function toGoogleEvent(ev: { title: string; starts_at: string; ends_at: string | null; all_day: boolean; location: string | null; description: string | null }) {
  const end = ev.ends_at ?? new Date(Date.parse(ev.starts_at) + 60 * 60000).toISOString();
  if (ev.all_day) {
    const d = (iso: string) => new Date(Date.parse(iso) - 3 * 3600e3).toISOString().slice(0, 10);
    const sd = d(ev.starts_at), ed = d(end) > sd ? d(end) : new Date(Date.parse(`${sd}T12:00:00Z`) + 864e5).toISOString().slice(0, 10);
    return { summary: ev.title, location: ev.location ?? undefined, description: ev.description ?? undefined, start: { date: sd }, end: { date: ed } };
  }
  return { summary: ev.title, location: ev.location ?? undefined, description: ev.description ?? undefined, start: { dateTime: ev.starts_at }, end: { dateTime: end } };
}

// ---------------------------------------------------------------- Canva
export type CanvaDesign = { id: string; title?: string; thumbnail?: { url?: string }; urls?: { edit_url?: string; view_url?: string }; page_count?: number; updated_at?: number };
export function canvaDesignRow(d: CanvaDesign) {
  return { design_id: d.id, title: d.title?.slice(0, 200) ?? null, thumbnail_url: d.thumbnail?.url ?? null, edit_url: d.urls?.edit_url ?? null, view_url: d.urls?.view_url ?? null,
    page_count: d.page_count ?? null, remote_updated_at: d.updated_at ? new Date(d.updated_at * 1000).toISOString() : null };
}

/** Hash estável para detectar mudança de conteúdo (exportações e mapa de registros). */
export function stableHash(v: unknown): string {
  const s = JSON.stringify(v, Object.keys((v ?? {}) as object).sort());
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16);
}
