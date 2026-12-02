import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime, todayISO } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { isSpecialist, SPECIALIST_BY_ID } from "@/lib/intelligence/specialists";
import { listAssignees } from "@/modules/inteligencia/actions";
import { SettingsForm } from "@/modules/inteligencia/ui/controls";

export const metadata: Metadata = { title: "Configurações da IA" };
const FEATURE: Record<string, string> = { assistente: "Assistente", especialista: "Especialista", conselho: "Conselho", relatorio_diario: "Relatório diário", relatorio_semanal: "Relatório semanal", modulo: "IA nos módulos" };
const usd = (v: number) => `US$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;

export default async function AiSettingsPage() {
  const s = await getSession();
  if (!can(s.permissions, "ia.configuracoes")) return <EmptyState title="Sem acesso às configurações da IA" />;
  const supabase = await createClient();
  const month = `${todayISO().slice(0, 7)}-01`;
  const [{ data: st }, { data: budget }, { data: usage }, people] = await Promise.all([
    supabase.from("ai_settings").select("*").eq("org_id", s.org.id).maybeSingle(),
    supabase.rpc("ai_budget", { p_org: s.org.id }),
    supabase.from("ai_usage").select("id, user_id, feature, specialist, model, input_tokens, output_tokens, cost_usd, status, error, question, created_at").eq("org_id", s.org.id).gte("created_at", month).order("created_at", { ascending: false }).limit(500),
    listAssignees(),
  ]);
  const b = (budget ?? {}) as Record<string, number>;
  const rows = usage ?? [];
  const byFeature = Object.entries(rows.reduce<Record<string, { n: number; cost: number }>>((a, r) => { const k = r.feature; a[k] ??= { n: 0, cost: 0 }; a[k].n++; a[k].cost += Number(r.cost_usd); return a; }, {}));
  const name = new Map(people);
  const keyOk = Boolean(process.env.ANTHROPIC_API_KEY), cronOk = Boolean(process.env.CRON_SECRET);
  return (
    <div className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-4">
        <Card><CardContent className="py-3"><p className="text-[12px] text-muted">Chave da IA no servidor</p><p className="mt-0.5 font-semibold">{keyOk ? "Configurada" : "Ausente"}</p><p className="text-[11px] text-muted">{keyOk ? "Nunca é enviada ao navegador." : "Cadastre ANTHROPIC_API_KEY na Vercel."}</p></CardContent></Card>
        <Card><CardContent className="py-3"><p className="text-[12px] text-muted">Rotina automática</p><p className="mt-0.5 font-semibold">{cronOk ? "Pronta" : "Sem CRON_SECRET"}</p><p className="text-[11px] text-muted">Alertas e relatórios às 07h.</p></CardContent></Card>
        <Card><CardContent className="py-3"><p className="text-[12px] text-muted">Gasto estimado no mês</p><p className="mt-0.5 font-semibold tabular">{usd(Number(b.month_cost ?? 0))}</p><p className="text-[11px] text-muted">de {usd(Number(b.budget ?? 0))} de orçamento</p></CardContent></Card>
        <Card><CardContent className="py-3"><p className="text-[12px] text-muted">Consultas no mês</p><p className="mt-0.5 font-semibold tabular">{rows.filter((r) => r.status === "ok").length}</p><p className="text-[11px] text-muted">{rows.filter((r) => r.status === "bloqueado").length} bloqueada(s) por limite</p></CardContent></Card>
      </div>
      <Card><CardHeader><CardTitle>Configurações</CardTitle></CardHeader><CardContent className="pt-2">
        {st ? (can(s.permissions, "ia.configuracoes", "edit") ? <SettingsForm row={st} people={people} /> : <p className="text-[13px] text-muted">Seu perfil pode ver, mas não alterar.</p>) : <p className="text-[13px] text-muted">Configurações não encontradas.</p>}
        <p className="mt-3 text-[12px] text-muted">O custo é estimado pelos tokens informados pela API e pelos preços acima (confira a tabela atual do seu plano). Ao atingir o orçamento, novas consultas são bloqueadas até o mês seguinte; os alertas e os números dos relatórios continuam funcionando, porque não usam IA.</p>
      </CardContent></Card>
      <Card><CardHeader><CardTitle>Registro de uso do mês</CardTitle></CardHeader><CardContent className="pt-1 text-[13px]">
        {byFeature.length > 0 && <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted">{byFeature.map(([k, v]) => <span key={k}>{FEATURE[k] ?? k}: {v.n} · <span className="tabular text-foreground">{usd(v.cost)}</span></span>)}</div>}
        {rows.length === 0 ? <p className="text-muted">Nenhuma chamada neste mês.</p> : (
          <table className="w-full"><thead><tr className="text-left text-[12px] text-muted"><th className="py-1 font-normal">Quando</th><th className="font-normal">Quem</th><th className="font-normal">Uso</th><th className="font-normal">Pergunta</th><th className="text-right font-normal">Tokens</th><th className="text-right font-normal">Custo</th><th className="font-normal">Situação</th></tr></thead>
            <tbody>{rows.slice(0, 100).map((r) => <tr key={r.id} className="border-t border-border"><td className="py-1 text-[12px]">{formatDateTime(r.created_at)}</td><td>{r.user_id ? name.get(r.user_id) ?? "—" : "Rotina"}</td>
              <td>{FEATURE[r.feature]}{r.specialist && isSpecialist(r.specialist) ? ` · ${SPECIALIST_BY_ID[r.specialist].name}` : r.feature === "modulo" && r.specialist ? ` · ${r.specialist}` : ""}</td><td className="max-w-64 truncate text-muted" title={r.question ?? ""}>{r.question ?? ""}</td>
              <td className="text-right tabular text-[12px]">{r.input_tokens + r.output_tokens > 0 ? `${r.input_tokens.toLocaleString("pt-BR")} / ${r.output_tokens.toLocaleString("pt-BR")}` : "—"}</td>
              <td className="text-right tabular">{usd(Number(r.cost_usd))}</td>
              <td><Badge variant={r.status === "ok" ? "success" : r.status === "bloqueado" ? "warning" : "danger"} title={r.error ?? ""}>{r.status}</Badge></td></tr>)}</tbody></table>)}
        <p className="mt-2 text-[11px] text-muted">O registro guarda quem usou, o recurso, um trecho da pergunta, tokens e custo. As respostas ficam só no histórico pessoal de cada um.</p>
      </CardContent></Card>
    </div>
  );
}
