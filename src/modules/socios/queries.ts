import "server-only";
import { createClient } from "@/lib/supabase/server";
import { todayISO } from "@/lib/format";

export const SOCIOS_NAV = [
  ["/socios", "Painel"], ["/socios/movimentacoes", "Movimentações dos sócios"], ["/socios/patrimonio", "Patrimônio e dívidas"], ["/socios/planejamento", "Planejamento estratégico"],
  ["/socios/crescimento", "Plano de crescimento"], ["/socios/decisoes", "Diário de decisões"], ["/socios/expansao", "Expansão"], ["/socios/acesso", "Acesso e auditoria"],
] as const;
export const PLAN_NAV = [["/socios/planejamento", "Objetivos, metas e indicadores"], ["/socios/planejamento/planos", "Planos de ação"], ["/socios/planejamento/swot", "Análise SWOT"], ["/socios/planejamento/projetos", "Projetos de crescimento e expansão"]] as const;

export const PERIODS: [string, string][] = [["mes", "Mês atual"], ["mes_anterior", "Mês anterior"], ["trimestre", "Trimestre atual"], ["ano", "Ano atual"], ["12m", "Últimos 12 meses"]];

const iso = (d: Date) => d.toISOString().slice(0, 10);
export function periodRange(p: string | undefined, today = todayISO()): { key: string; from: string; to: string; label: string } {
  const [y, m] = today.split("-").map(Number) as [number, number];
  const first = (yy: number, mm: number) => iso(new Date(Date.UTC(yy, mm - 1, 1)));
  const last = (yy: number, mm: number) => iso(new Date(Date.UTC(yy, mm, 0)));
  const key = PERIODS.some(([k]) => k === p) ? p! : "mes";
  const label = PERIODS.find(([k]) => k === key)![1];
  switch (key) {
    case "mes_anterior": { const d = new Date(Date.UTC(y, m - 2, 1)); return { key, label, from: iso(d), to: last(d.getUTCFullYear(), d.getUTCMonth() + 1) }; }
    case "trimestre": { const q = Math.floor((m - 1) / 3) * 3 + 1; return { key, label, from: first(y, q), to: today }; }
    case "ano": return { key, label, from: first(y, 1), to: today };
    case "12m": return { key, label, from: iso(new Date(Date.UTC(y, m - 12, 1))), to: today };
    default: return { key, label, from: first(y, m), to: today };
  }
}

/** Fim do período de uma meta. */
export function goalEnd(type: string, start: string) {
  const [y, m] = start.split("-").map(Number) as [number, number];
  const months = type === "anual" ? 12 : type === "trimestral" ? 3 : 1;
  return iso(new Date(Date.UTC(y, m - 1 + months, 0)));
}

export type PartnerPanel = {
  metricas: Record<string, number | null> & { dre: Record<string, number | null> };
  posicao: Record<string, number | null>;
  socios: { aportes: number; emprestimos_socios: number; devolucoes_emprestimo: number; retiradas: number; pro_labore: number; distribuicoes: number; saldo_socios: number; sem_socio: number;
    por_socio: { partner_id: string; nome: string; participacao: number; aportes: number; saidas: number }[] };
  investimentos: { total: number; itens: { descricao: string; valor: number; data: string }[] };
  dividas_ativas: number;
  serie: { mes: string; faturamento: number; resultado_operacional: number; saidas_socios: number }[];
  decisoes_para_avaliar: number;
};

export async function loadPanel(orgId: string, from: string, to: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_partner_panel", { p_org: orgId, p_from: from, p_to: to });
  return { panel: (data ?? null) as PartnerPanel | null, error: error?.message ?? null };
}

export async function periodMetrics(orgId: string, from: string, to: string) {
  const supabase = await createClient();
  const { data } = await supabase.rpc("partner_period_metrics", { p_org: orgId, p_from: from, p_to: to });
  return (data ?? null) as Record<string, number | null> | null;
}
export async function balancePosition(orgId: string) {
  const supabase = await createClient();
  const { data } = await supabase.rpc("partner_balance_position", { p_org: orgId });
  return (data ?? null) as Record<string, number | null> | null;
}

export async function loadPartners(orgId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("partners").select("id, name, user_id, share_pct, joined_on, active, notes").eq("org_id", orgId).order("active", { ascending: false }).order("name");
  return data ?? [];
}

export async function loadOwners(orgId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("memberships").select("user_id, profiles(full_name, email)").eq("org_id", orgId).eq("is_api", false).eq("role", "proprietario").eq("active", true);
  return (data ?? []).map((m) => { const p = m.profiles as unknown as { full_name: string | null; email: string } | null; return { id: m.user_id as string, name: p?.full_name || p?.email || "Usuário" }; });
}

export async function loadAccounts(orgId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("financial_accounts").select("id, name").eq("org_id", orgId).eq("active", true).order("name");
  return (data ?? []).map((a) => [a.id, a.name] as [string, string]);
}

export async function loadObjectiveOptions(orgId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("strategic_objectives").select("id, title, year").eq("org_id", orgId).neq("status", "cancelado").order("year", { ascending: false }).order("position");
  return (data ?? []).map((o) => [o.id, `${o.title} (${o.year})`] as [string, string]);
}
