import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayISO, toNumber } from "@/lib/format";
import { isAdLead, KOMMO_WON, waitingStageIds } from "@/lib/integrations/kommo";

type Db = SupabaseClient;
const TZ_OFFSET = "-03:00"; // America/Sao_Paulo (sem horário de verão desde 2019)

export const dayStart = (iso: string) => `${iso}T00:00:00${TZ_OFFSET}`;
export const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
/** Segunda-feira da semana de `iso` (+ deslocamento em semanas). */
export function weekStart(iso: string, offset = 0) {
  const d = new Date(`${iso}T12:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // 0 = segunda
  return addDays(iso, -dow + offset * 7);
}

// ---------------------------------------------------------------- Fontes (de onde vem cada número e quando foi atualizado)
export type SourceState = { connected: boolean; status: string; lastSync: string | null; error: string | null };
/** Estado de todas as integrações da organização (lido pelo servidor: a tela não exige a permissão de integrações). */
export async function sourceStates(org: string): Promise<Record<string, SourceState>> {
  const a = createAdminClient();
  if (!a) return {};
  const { data } = await a.from("integration_connections").select("provider, status, last_sync_at, last_success_at, last_error").eq("org_id", org);
  return Object.fromEntries((data ?? []).map((c) => [c.provider, {
    connected: !["nao_configurada", "desativada"].includes(c.status), status: c.status, lastSync: c.last_success_at ?? c.last_sync_at, error: c.last_error,
  }]));
}

// ---------------------------------------------------------------- Kommo
export type KommoConn = { status: string; lastSync: string | null; error: string | null; config: Record<string, unknown> } | null;

/** Estado da conexão com o Kommo (lido pelo servidor: a tela não exige a permissão de integrações). */
export async function kommoConnection(org: string): Promise<KommoConn> {
  const a = createAdminClient();
  if (!a) return null;
  const { data } = await a.from("integration_connections").select("status, last_sync_at, last_error, config").eq("org_id", org).eq("provider", "kommo").maybeSingle();
  if (!data || data.status === "nao_configurada") return null;
  return { status: data.status, lastSync: data.last_sync_at, error: data.last_error, config: (data.config ?? {}) as Record<string, unknown> };
}

export type KLeadRow = { lead_id: number; name: string | null; price: number; status_id: number | null; pipeline_id: number | null; responsible_name: string | null; tags: string[];
  created_at_k: string | null; updated_at_k: string | null; closed_at_k: string | null };
export type KStageRow = { status_id: number; pipeline_id: number; pipeline_name: string; name: string; sort: number; kind: string };
export type KTaskRow = { task_id: number; lead_id: number | null; text: string | null; task_type: string | null; complete_till: string | null; responsible_name: string | null };

export async function kommoSnapshot(db: Db, org: string, conn: KommoConn, today = todayISO()) {
  const since30 = dayStart(addDays(today, -29));
  const [{ data: stages }, { data: open }, { data: won }, { data: tasks }] = await Promise.all([
    db.from("kommo_stages").select("status_id, pipeline_id, pipeline_name, name, sort, kind").eq("org_id", org).order("sort"),
    db.from("kommo_leads").select("lead_id, name, price, status_id, pipeline_id, responsible_name, tags, created_at_k, updated_at_k, closed_at_k")
      .eq("org_id", org).is("closed_at_k", null).order("updated_at_k", { ascending: true }).limit(2000),
    db.from("kommo_leads").select("lead_id, name, price, status_id, pipeline_id, responsible_name, tags, created_at_k, updated_at_k, closed_at_k")
      .eq("org_id", org).eq("status_id", KOMMO_WON).gte("closed_at_k", since30).order("closed_at_k", { ascending: false }).limit(2000),
    db.from("kommo_tasks").select("task_id, lead_id, text, task_type, complete_till, responsible_name").eq("org_id", org).order("complete_till", { ascending: true }).limit(500),
  ]);
  const st = (stages ?? []) as KStageRow[];
  const waitIds = waitingStageIds(st, conn?.config.waiting_stages);
  const openLeads = ((open ?? []) as KLeadRow[]).filter((l) => l.status_id !== KOMMO_WON);
  const waiting = openLeads.filter((l) => l.status_id !== null && waitIds.has(l.status_id));
  const wonLeads = ((won ?? []) as KLeadRow[]).map((l) => ({ ...l, price: toNumber(l.price), fromAds: isAdLead(l.tags ?? [], conn?.config.ad_tags) }));
  const t0 = dayStart(today), t7 = dayStart(addDays(today, -6));
  const sum = (list: { price: number }[]) => list.reduce((s, l) => s + l.price, 0);
  const wonToday = wonLeads.filter((l) => (l.closed_at_k ?? "") >= t0);
  const won7 = wonLeads.filter((l) => (l.closed_at_k ?? "") >= t7);
  const endToday = dayStart(addDays(today, 1));
  const allTasks = (tasks ?? []) as KTaskRow[];
  const leadName = new Map([...openLeads, ...wonLeads].map((l) => [l.lead_id, l.name]));
  return {
    stages: st,
    stageName: new Map(st.map((s) => [s.status_id, `${s.name}`])),
    open: openLeads,
    waiting,
    tasks: allTasks.map((t) => ({ ...t, lead_name: t.lead_id ? leadName.get(t.lead_id) ?? null : null })),
    overdue: allTasks.filter((t) => t.complete_till && t.complete_till < t0).length,
    dueToday: allTasks.filter((t) => t.complete_till && t.complete_till >= t0 && t.complete_till < endToday).length,
    won: wonLeads,
    totals: {
      today: { count: wonToday.length, value: sum(wonToday) },
      d7: { count: won7.length, value: sum(won7) },
      d30: { count: wonLeads.length, value: sum(wonLeads) },
      openValue: sum(openLeads.map((l) => ({ price: toNumber(l.price) }))),
    },
  };
}

/** Valor atribuído a anúncios pelo Kommo (vendas ganhas com etiqueta de anúncio) entre duas datas. */
export async function kommoAdRevenue(db: Db, org: string, conn: KommoConn, from: string, toExclusive: string) {
  if (!conn) return null;
  const { data } = await db.from("kommo_leads").select("price, tags").eq("org_id", org).eq("status_id", KOMMO_WON)
    .gte("closed_at_k", dayStart(from)).lt("closed_at_k", dayStart(toExclusive)).limit(5000);
  const rows = (data ?? []).filter((l) => isAdLead((l.tags as string[]) ?? [], conn.config.ad_tags));
  return { count: rows.length, value: rows.reduce((s, l) => s + toNumber(l.price), 0) };
}

// ---------------------------------------------------------------- Vendas do dia (vindas do ERP Tray)
export async function salesToday(db: Db, org: string, unit: string | null, today = todayISO()) {
  let q = db.from("sales").select("total").eq("org_id", org).eq("status", "concluida").gte("sold_at", dayStart(today)).lt("sold_at", dayStart(addDays(today, 1)));
  if (unit) q = q.eq("unit_id", unit);
  const [{ data, error }, { data: last }] = await Promise.all([
    q.limit(5000),
    db.from("sales").select("created_at").eq("org_id", org).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (error) return null; // sem permissão de vendas
  // `lastRecord` nulo = nunca chegou venda: a tela mostra "sem dado", não R$ 0.
  return { count: data.length, value: data.reduce((s, r) => s + toNumber(r.total), 0), lastRecord: (last?.created_at as string | undefined) ?? null };
}

// ---------------------------------------------------------------- Conteúdo
export type PostRow = { id: string; scheduled_at: string | null; channel: string; format: string; title: string | null; status: string; responsible_name: string | null };
export const PENDING_RECORD = ["ideia", "producao"]; // ainda falta gravar/produzir
export const POST_STATUS: Record<string, string> = {
  ideia: "Ideia", producao: "Em produção", aprovacao: "Em aprovação", aprovado: "Pronto", reprovado: "Reprovado", publicado: "Publicado", cancelado: "Cancelado",
};
export const FORMAT_LABEL: Record<string, string> = { feed: "Feed", stories: "Stories", reels: "Reels", carrossel: "Carrossel", video: "Vídeo", texto: "Texto", live: "Live", outro: "Outro" };

/** Publicações do Instagram que mais performaram (alcance/visualizações) desde `fromIso`. */
export type IgTop = { media_id: string; caption: string | null; permalink: string | null; posted_at: string | null; media_product: string | null; reach: number | null; views: number | null; interactions: number | null; synced_at: string };
export async function topInstagram(db: Db, org: string, fromIso: string, limit = 5): Promise<{ rows: IgTop[]; lastSync: string | null } | null> {
  const { data, error } = await db.from("instagram_media").select("media_id, caption, permalink, posted_at, media_product, like_count, comments_count, insights, synced_at")
    .eq("org_id", org).gte("posted_at", fromIso).order("posted_at", { ascending: false }).limit(300);
  if (error) return null;
  const n = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));
  const rows = (data ?? []).map((m) => {
    const ins = (m.insights ?? {}) as Record<string, unknown>;
    const inter = n(ins.total_interactions) ?? ((m.like_count ?? 0) + (m.comments_count ?? 0) || null);
    return { media_id: m.media_id, caption: m.caption, permalink: m.permalink, posted_at: m.posted_at, media_product: m.media_product, reach: n(ins.reach), views: n(ins.views), interactions: inter, synced_at: m.synced_at as string };
  });
  const score = (r: IgTop) => r.views ?? r.reach ?? r.interactions ?? 0;
  return { rows: rows.sort((a, b) => score(b) - score(a)).slice(0, limit), lastSync: rows.reduce<string | null>((x, r) => (!x || r.synced_at > x ? r.synced_at : x), null) };
}

export async function postsBetween(db: Db, org: string, from: string, toExclusive: string) {
  const { data } = await db.from("editorial_posts").select("id, scheduled_at, channel, format, title, status, responsible_name")
    .eq("org_id", org).neq("status", "cancelado").gte("scheduled_at", dayStart(from)).lt("scheduled_at", dayStart(toExclusive)).order("scheduled_at");
  return (data ?? []) as PostRow[];
}

export async function nextPost(db: Db, org: string) {
  const { data } = await db.from("editorial_posts").select("id, scheduled_at, channel, format, title, status, responsible_name")
    .eq("org_id", org).not("status", "in", "(publicado,cancelado,reprovado)").gte("scheduled_at", new Date().toISOString()).order("scheduled_at").limit(1).maybeSingle();
  return (data ?? null) as PostRow | null;
}

export async function nextEvent(db: Db, org: string) {
  const { data } = await db.from("calendar_events").select("id, title, starts_at, all_day, location")
    .eq("org_id", org).gte("starts_at", new Date().toISOString()).order("starts_at").limit(1).maybeSingle();
  return data as { id: string; title: string; starts_at: string; all_day: boolean; location: string | null } | null;
}

// ---------------------------------------------------------------- Tarefas
export type TaskRow = { id: string; title: string; due_date: string | null; due_time: string | null; priority: string; status: string; assigned_to: string | null };
export async function openTasks(db: Db, org: string, today = todayISO()) {
  const { data } = await db.from("tasks").select("id, title, due_date, due_time, priority, status, assigned_to")
    .eq("org_id", org).not("status", "in", "(concluida,cancelada)").is("parent_id", null)
    .or(`due_date.lte.${today},due_date.is.null`).order("due_date", { ascending: true, nullsFirst: false }).limit(200);
  return (data ?? []) as TaskRow[];
}
