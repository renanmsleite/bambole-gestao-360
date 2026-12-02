import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { AlertActions, RefreshAlerts } from "@/modules/inteligencia/ui/controls";
import { TaskConfirm } from "@/modules/inteligencia/ui/task-confirm";

export const metadata: Metadata = { title: "Alertas proativos" };
const SEV: Record<string, ["danger" | "warning" | "info", string]> = { critico: ["danger", "Crítico"], atencao: ["warning", "Atenção"], info: ["info", "Informativo"] };
const AREA: Record<string, string> = { financeiro: "financeiro", compras: "compras", comercial: "comercial", estoque: "estoque", crm: "crm", marketing: "marketing", agenda: "geral" };
const LINK: Record<string, string> = { caixa_insuficiente: "/financeiro/fluxo-de-caixa", fornecedores_vencidos: "/financeiro/contas-a-pagar", compras_acima_orcamento: "/compras",
  queda_faturamento: "/comercial", meta_em_risco: "/comercial", margem_reduzida: "/comercial", estoque_parado: "/estoque", estoque_insuficiente: "/estoque", clientes_inativos: "/clientes/oportunidades",
  campanhas_proximas: "/marketing", tarefas_atrasadas: "/agenda", recebimentos_divergentes: "/financeiro/recebiveis-de-cartao" };

export default async function AlertsPage({ searchParams }: { searchParams: Promise<{ todos?: string }> }) {
  const s = await getSession();
  const all = (await searchParams).todos === "1";
  const supabase = await createClient();
  let q = supabase.from("ai_alerts").select("id, rule, module, severity, title, detail, data, status, first_seen_at, last_seen_at, resolved_at, task_id").eq("org_id", s.org.id);
  if (!all) q = q.eq("status", "aberto");
  const { data } = await q.order("status").order("last_seen_at", { ascending: false }).limit(100);
  const rows = (data ?? []).sort((a, b) => ["critico", "atencao", "info"].indexOf(a.severity) - ["critico", "atencao", "info"].indexOf(b.severity));
  const canTasks = can(s.permissions, "agenda", "create");
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-3xl text-[13px] text-muted">Alertas calculados por regras sobre os dados reais (sem IA): caixa, fornecedores vencidos, compras acima do orçamento, queda de faturamento, meta em risco, margem, estoque parado e insuficiente, clientes inativos, campanhas próximas, tarefas atrasadas e recebimentos divergentes. Atualizados todo dia às 07h e quando você pede. Você vê só os dos módulos do seu perfil.</p>
        <div className="flex items-center gap-2"><a href={all ? "?" : "?todos=1"} className="text-[12px] underline">{all ? "Só abertos" : "Ver resolvidos e ignorados"}</a><RefreshAlerts /></div>
      </div>
      {rows.length === 0 ? <Card><CardContent className="py-6 text-center text-[13px] text-muted">Nenhum alerta {all ? "" : "aberto "}nos módulos que você acompanha. Clique em “Verificar agora” para recalcular.</CardContent></Card>
        : rows.map((a) => { const d = (a.data ?? {}) as Record<string, unknown>; const itens = Array.isArray(d.itens) ? d.itens as Record<string, unknown>[] : Array.isArray(d.campanhas) ? d.campanhas as Record<string, unknown>[] : [];
          return (
            <Card key={a.id} className={a.status !== "aberto" ? "opacity-70" : ""}><CardContent className="grid gap-2 py-3 text-[13px]">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div><p className="font-medium"><Badge variant={SEV[a.severity]![0]} className="mr-2">{SEV[a.severity]![1]}</Badge>{a.title}</p>
                  <p className="mt-1 text-muted">{a.detail}</p></div>
                <div className="flex flex-wrap items-center gap-1">
                  {LINK[a.rule] && <a href={LINK[a.rule]} className="px-2 text-[12px] underline">abrir</a>}
                  {a.task_id ? <Badge variant="success">Tarefa criada</Badge> : canTasks && a.status === "aberto" && <TaskConfirm title={`Resolver: ${a.title}`} description={a.detail ?? ""} priority={a.severity === "critico" ? "alta" : "media"} days={a.severity === "critico" ? 1 : 3} area={AREA[a.module]} alertId={a.id} />}
                  <AlertActions id={a.id} status={a.status} />
                </div>
              </div>
              {itens.length > 0 && <ul className="grid gap-0.5 text-[12px] text-muted">{itens.slice(0, 6).map((it, i) => <li key={i}>• {Object.values(it).map((v) => typeof v === "number" ? v.toLocaleString("pt-BR") : String(v ?? "")).join(" · ")}</li>)}</ul>}
              <p className="text-[11px] text-muted">Desde {formatDateTime(a.first_seen_at)} · última verificação {formatDateTime(a.last_seen_at)}{a.status !== "aberto" && a.resolved_at ? ` · ${a.status} em ${formatDateTime(a.resolved_at)}` : ""}</p>
            </CardContent></Card>); })}
    </div>
  );
}
