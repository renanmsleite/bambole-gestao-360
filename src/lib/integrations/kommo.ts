// Kommo (API v4): conversão das respostas para as tabelas kommo_* e regras do cockpit. Funções puras (testáveis).

export type KPipeline = { id: number; name: string; sort?: number; _embedded?: { statuses?: KStatus[] } };
export type KStatus = { id: number; name: string; sort?: number; type?: number; pipeline_id?: number };
export type KLead = {
  id: number; name?: string; price?: number | null; status_id?: number; pipeline_id?: number; responsible_user_id?: number;
  created_at?: number; updated_at?: number; closed_at?: number | null; is_deleted?: boolean; _embedded?: { tags?: { name: string }[] };
};
export type KTask = { id: number; entity_id?: number; entity_type?: string; text?: string; task_type_id?: number; complete_till?: number; responsible_user_id?: number; is_completed?: boolean };

export const KOMMO_WON = 142;
export const KOMMO_LOST = 143;

/** Aceita "bambole", "bambole.kommo.com" ou a URL completa; devolve a base https://<sub>.kommo.com. */
export function kommoBase(input: string | null | undefined): string | null {
  const raw = (input ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  if (!raw) return null;
  const host = raw.includes(".") ? raw : `${raw}.kommo.com`;
  if (!/^[a-z0-9-]+\.(kommo\.com|amocrm\.(com|ru))$/.test(host)) return null;
  return `https://${host}`;
}

const ts = (v: number | null | undefined) => (v ? new Date(v * 1000).toISOString() : null);

export function stageKind(s: KStatus): "entrada" | "aberta" | "ganha" | "perdida" {
  if (s.id === KOMMO_WON) return "ganha";
  if (s.id === KOMMO_LOST) return "perdida";
  return s.type === 1 ? "entrada" : "aberta";
}

export function stageRows(org: string, pipelines: KPipeline[]) {
  return pipelines.flatMap((p) => (p._embedded?.statuses ?? []).map((s) => ({
    org_id: org, status_id: s.id, pipeline_id: p.id, pipeline_name: p.name.slice(0, 120), name: s.name.slice(0, 120), sort: s.sort ?? 0, kind: stageKind(s),
  })));
}

export function leadRow(org: string, l: KLead, users: Map<number, string>) {
  return {
    org_id: org, lead_id: l.id, name: l.name?.slice(0, 300) ?? null, price: Math.max(0, Number(l.price ?? 0)),
    pipeline_id: l.pipeline_id ?? null, status_id: l.status_id ?? null,
    responsible_name: l.responsible_user_id ? users.get(l.responsible_user_id) ?? null : null,
    tags: (l._embedded?.tags ?? []).map((t) => t.name.slice(0, 60)).slice(0, 30),
    created_at_k: ts(l.created_at), updated_at_k: ts(l.updated_at), closed_at_k: ts(l.closed_at), synced_at: new Date().toISOString(),
  };
}

const TASK_TYPES: Record<number, string> = { 1: "Follow-up", 2: "Reunião" };
export function taskRow(org: string, t: KTask, users: Map<number, string>) {
  return {
    org_id: org, task_id: t.id, lead_id: t.entity_type === "leads" ? t.entity_id ?? null : null, text: t.text?.slice(0, 500) ?? null,
    task_type: t.task_type_id ? TASK_TYPES[t.task_type_id] ?? "Tarefa" : "Tarefa", complete_till: ts(t.complete_till),
    responsible_name: t.responsible_user_id ? users.get(t.responsible_user_id) ?? null : null, synced_at: new Date().toISOString(),
  };
}

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
export const splitList = (s: unknown) => String(s ?? "").split(/[,;\n]/).map(norm).filter(Boolean);

type Stage = { status_id: number; pipeline_id: number; name: string; sort: number; kind: string };
/**
 * Etapas que contam como "aguardando atendimento": as informadas nas configurações (por nome) ou,
 * por padrão, a entrada (leads recebidos) e a primeira etapa aberta de cada funil.
 */
export function waitingStageIds(stages: Stage[], configured: unknown): Set<number> {
  const names = splitList(configured);
  if (names.length) return new Set(stages.filter((s) => names.includes(norm(s.name))).map((s) => s.status_id));
  const out = new Set<number>();
  const byPipe = new Map<number, Stage[]>();
  for (const s of stages) {
    if (s.kind === "entrada") out.add(s.status_id);
    if (s.kind === "aberta") byPipe.set(s.pipeline_id, [...(byPipe.get(s.pipeline_id) ?? []), s]);
  }
  for (const list of byPipe.values()) out.add(list.sort((a, b) => a.sort - b.sort)[0]!.status_id);
  return out;
}

/** Lead com etiqueta de anúncio (venda atribuída ao tráfego). Padrão: anuncio, trafego, meta ads, instagram ads. */
export const DEFAULT_AD_TAGS = "anuncio, trafego, meta ads, instagram ads, facebook ads";
export function isAdLead(tags: string[], configured: unknown): boolean {
  const wanted = splitList(configured || DEFAULT_AD_TAGS);
  return tags.some((t) => wanted.includes(norm(t)));
}
