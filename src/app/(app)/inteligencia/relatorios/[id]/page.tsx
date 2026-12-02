import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, formatDate, formatDateTime } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { AiMarkdown } from "@/components/ai/markdown";
import type { SuggestedTask } from "@/lib/intelligence/prompts";
import { DeleteReport } from "@/modules/inteligencia/ui/controls";
import { TaskConfirm } from "@/modules/inteligencia/ui/task-confirm";

export const metadata: Metadata = { title: "Relatório executivo" };
type J = Record<string, any>;
const n = (v: unknown) => Number(v ?? 0);
const pct = (a: number, b: number) => (b > 0 ? `${a >= b ? "+" : ""}${Math.round((100 * (a - b)) / b)}%` : "—");
const STAGE: Record<string, string> = { ideia: "ideia", planejamento: "planejamento", producao: "produção", aprovacao: "aprovação", agendada: "agendada", em_andamento: "em andamento", finalizada: "finalizada", analisada: "analisada" };
const SEV: Record<string, "danger" | "warning" | "info"> = { critico: "danger", atencao: "warning", info: "info" };

function Box({ title, children }: { title: string; children: React.ReactNode }) {
  return <Card><CardHeader><CardTitle>{title}</CardTitle></CardHeader><CardContent className="grid gap-1 pt-1 text-[13px]">{children}</CardContent></Card>;
}
function L({ l, v, strong }: { l: string; v: React.ReactNode; strong?: boolean }) {
  return <div className={`flex justify-between gap-3 ${strong ? "font-medium" : ""}`}><span className="text-muted">{l}</span><span className="tabular text-right">{v}</span></div>;
}

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!can(s.permissions, "ia.relatorios")) return <EmptyState title="Sem acesso aos relatórios executivos" />;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data: r } = await supabase.from("ai_reports").select("*").eq("id", id).eq("org_id", s.org.id).maybeSingle();
  if (!r) notFound();
  const f = r.facts as J;
  const tasks = (f.tarefas_sugeridas ?? []) as SuggestedTask[];
  const alerts = (f.alertas ?? []) as J[];
  const canTasks = can(s.permissions, "agenda", "create");
  const analysis = r.analysis ? <Card><CardHeader><CardTitle>Análise da Inteligência Bambolê</CardTitle></CardHeader><CardContent className="pt-1"><AiMarkdown text={r.analysis} />
    {tasks.length > 0 && canTasks && <div className="mt-3 grid gap-1.5 border-t border-border pt-2 text-[13px]"><p className="text-[12px] text-muted">Ações sugeridas</p>
      {tasks.map((t, i) => <div key={i} className="flex items-center justify-between gap-2"><span>{t.titulo}</span><TaskConfirm title={t.titulo} priority={t.prioridade} days={t.prazo_dias} area={t.area} description={`Do relatório ${r.kind} de ${formatDate(r.period_start)}.`} label="Criar" /></div>)}</div>}
  </CardContent></Card> : <Card><CardContent className="py-3 text-[13px] text-muted">Sem análise da IA neste relatório ({r.analysis_status === "sem_ia" ? "chave da IA não configurada" : r.analysis_status === "orcamento" ? "orçamento ou limite atingido" : r.analysis_status === "desativada" ? "análise desativada nas configurações" : "a chamada falhou"}). Os números abaixo são completos.</CardContent></Card>;
  const risks = <Box title="Riscos (alertas abertos)">{alerts.length === 0 ? <p className="text-muted">Nenhum alerta aberto.</p> : alerts.map((a, i) => <p key={i}><Badge variant={SEV[a.gravidade]} className="mr-1.5">{a.gravidade}</Badge>{a.titulo}<span className="block text-[12px] text-muted">{a.detalhe}</span></p>)}</Box>;

  return (
    <div className="grid gap-3">
      <div className="flex items-start justify-between gap-2">
        <div><p className="text-[13px]"><Link href="/inteligencia/relatorios" className="underline">Relatórios</Link> › {r.kind === "diario" ? `Diário de ${formatDate(r.period_start)}` : `Semanal de ${formatDate(r.period_start)} a ${formatDate(r.period_end)}`}</p>
          <p className="mt-1 text-[12px] text-muted">Gerado em {formatDateTime(r.created_at)} {r.generated_by ? "manualmente" : "pela rotina automática"}. Fonte: dados da plataforma no momento da geração.</p></div>
        {can(s.permissions, "ia.relatorios", "delete") && <DeleteReport id={r.id} />}
      </div>
      {r.kind === "diario" ? (<>
        <div className="grid gap-3 lg:grid-cols-3">
          <Box title="Situação financeira">
            <L l="Saldo das contas" v={formatBRL(f.financeiro?.saldo_contas)} strong />
            <L l={`Vencido a pagar (${n(f.financeiro?.vencidos?.qtd_pagar)})`} v={formatBRL(f.financeiro?.vencidos?.pagar)} />
            <L l={`Vencido a receber (${n(f.financeiro?.vencidos?.qtd_receber)})`} v={formatBRL(f.financeiro?.vencidos?.receber)} />
          </Box>
          <Box title="Meta do dia">
            <L l="Meta do mês" v={f.comercial?.meta_mes != null ? formatBRL(f.comercial.meta_mes) : "não cadastrada"} />
            <L l="Realizado até ontem" v={formatBRL(f.comercial?.mes_ate_ontem)} />
            <L l="Falta" v={f.comercial?.falta_meta != null ? formatBRL(f.comercial.falta_meta) : "—"} />
            <L l="Dias de funcionamento restantes" v={f.comercial?.dias_restantes ?? "—"} />
            <L l="Vender hoje" v={f.comercial?.meta_do_dia != null ? formatBRL(f.comercial.meta_do_dia) : "—"} strong />
          </Box>
          <Box title="Desempenho comercial">
            <L l="Faturamento de ontem" v={formatBRL(f.comercial?.ontem?.faturamento)} strong />
            <L l="Mesmo dia da semana passada" v={formatBRL(f.comercial?.mesmo_dia_semana_passada)} />
            <L l="Vendas na loja / pedidos online" v={`${n(f.comercial?.ontem?.vendas_loja)} / ${n(f.comercial?.ontem?.pedidos_online)}`} />
            <L l="Mês até ontem vs. mesmo período do mês anterior" v={pct(n(f.comercial?.mes_ate_ontem), n(f.comercial?.mes_anterior_mesmo_periodo))} />
          </Box>
        </div>
        <div className="grid gap-3 lg:grid-cols-2">
          <Box title={`Contas a vencer (7 dias) · ${formatBRL(f.financeiro?.total_a_vencer_7d)}`}>
            {(f.financeiro?.a_vencer_7d ?? []).length === 0 ? <p className="text-muted">Nada a vencer.</p> : (f.financeiro.a_vencer_7d as J[]).map((e, i) => <L key={i} l={`${formatDate(e.vencimento)} · ${e.contraparte ?? e.descricao}`} v={formatBRL(e.valor)} />)}
          </Box>
          <Box title={`Recebimentos previstos (7 dias) · ${formatBRL(f.financeiro?.recebimentos_7d?.total)}`}>
            <L l="Títulos" v={n(f.financeiro?.recebimentos_7d?.quantidade)} />
            {Object.entries((f.financeiro?.recebimentos_7d?.por_forma ?? {}) as Record<string, number>).map(([k, v]) => <L key={k} l={k.replace("_", " ")} v={formatBRL(v)} />)}
          </Box>
        </div>
        <div className="grid gap-3 lg:grid-cols-3">
          <Box title="Oportunidades de vendas">
            <L l="Carrinhos abandonados (7 dias)" v={`${n(f.oportunidades?.carrinhos_abandonados_7d?.quantidade)} · ${formatBRL(f.oportunidades?.carrinhos_abandonados_7d?.valor)}`} />
            <L l="Clientes para reativar (60–150 dias, com consentimento)" v={n(f.oportunidades?.clientes_para_reativar)} />
            <L l="Conversas de WhatsApp abertas" v={n(f.oportunidades?.conversas_whatsapp_abertas)} />
          </Box>
          <Box title="Campanhas prioritárias">{(f.campanhas ?? []).length === 0 ? <p className="text-muted">Nenhuma campanha ativa ou nos próximos 14 dias.</p> : (f.campanhas as J[]).map((c, i) => <L key={i} l={c.campanha} v={`${STAGE[c.etapa] ?? c.etapa} · ${formatDate(c.inicio)}`} />)}</Box>
          <Box title="Pendências da equipe">
            <L l="Tarefas atrasadas" v={n(f.equipe?.tarefas_atrasadas)} /><L l="Tarefas para hoje" v={n(f.equipe?.tarefas_hoje)} />
            <L l="Checklists de hoje pendentes" v={n(f.equipe?.checklists_hoje_pendentes)} /><L l="Folgas aguardando decisão" v={n(f.equipe?.folgas_para_decidir)} />
          </Box>
        </div>
        <div className="grid gap-3 lg:grid-cols-2">{risks}{analysis}</div>
      </>) : (<>
        <div className="grid gap-3 lg:grid-cols-3">
          <Box title="Evolução das vendas">
            <L l="Faturamento da semana" v={formatBRL(f.vendas?.faturamento)} strong />
            <L l="Semana anterior" v={`${formatBRL(f.vendas?.semana_anterior)} (${pct(n(f.vendas?.faturamento), n(f.vendas?.semana_anterior))})`} />
            <L l="Vendas na loja / pedidos online" v={`${n(f.vendas?.vendas_loja)} / ${n(f.vendas?.pedidos_online)}`} />
            <L l="Faturamento online" v={formatBRL(f.vendas?.faturamento_online)} /><L l="Devoluções" v={formatBRL(f.vendas?.devolucoes)} />
            <div className="mt-1 grid grid-cols-7 gap-1 text-center text-[11px]">{((f.vendas?.por_dia ?? []) as J[]).map((d, i) => <div key={i} className="rounded bg-surface-2 py-1"><p className="text-muted">{formatDate(d.dia).slice(0, 5)}</p><p className="tabular">{Math.round(n(d.faturamento)).toLocaleString("pt-BR")}</p></div>)}</div>
          </Box>
          <Box title="Evolução financeira">
            <L l="Recebido" v={formatBRL(f.financeiro?.recebido)} /><L l="Pago" v={formatBRL(f.financeiro?.pago)} />
            <L l="Saldo no início / fim" v={`${formatBRL(f.financeiro?.saldo_inicio)} → ${formatBRL(f.financeiro?.saldo_fim)}`} strong />
            <L l="Vencido a pagar" v={formatBRL(f.financeiro?.vencido_pagar)} />
            <L l="Próxima semana: a pagar / a receber" v={`${formatBRL(f.financeiro?.a_pagar_proxima_semana)} / ${formatBRL(f.financeiro?.a_receber_proxima_semana)}`} />
          </Box>
          <Box title="Desempenho de marketing">
            <L l="Investimento em anúncios" v={formatBRL(f.marketing?.anuncios?.investimento)} /><L l="Receita atribuída" v={formatBRL(f.marketing?.anuncios?.receita_atribuida)} />
            <L l="ROAS" v={n(f.marketing?.anuncios?.investimento) > 0 ? `${(n(f.marketing.anuncios.receita_atribuida) / n(f.marketing.anuncios.investimento)).toFixed(1)}×` : "—"} />
            {((f.marketing?.campanhas_ativas ?? []) as J[]).map((c, i) => <L key={i} l={c.campanha} v={STAGE[c.etapa] ?? c.etapa} />)}
          </Box>
        </div>
        <div className="grid gap-3 lg:grid-cols-3">
          <Box title="Marcas da semana">{((f.vendas?.por_marca ?? []) as J[]).length === 0 ? <p className="text-muted">Sem vendas.</p> : (f.vendas.por_marca as J[]).map((b, i) => <L key={i} l={b.marca} v={`${formatBRL(b.faturamento)}${b.margem_pct != null ? ` · ${b.margem_pct}%` : ""}`} />)}</Box>
          <Box title="Estoque e clientes">
            <L l="Peças em estoque" v={n(f.estoque?.pecas).toLocaleString("pt-BR")} /><L l="Valor a custo" v={formatBRL(f.estoque?.valor_custo)} />
            <L l="SKUs com saldo sem custo cadastrado" v={n(f.estoque?.sem_custo)} />
            <L l="Clientes novos / que compraram / recorrentes" v={`${n(f.clientes?.novos)} / ${n(f.clientes?.compraram)} / ${n(f.clientes?.recorrentes)}`} />
            <L l="Vendas sem cliente identificado" v={n(f.clientes?.vendas_sem_cliente)} />
          </Box>
          <Box title="Equipe">
            <L l="Tarefas concluídas" v={n(f.equipe?.tarefas_concluidas)} /><L l="Tarefas atrasadas (fim da semana)" v={n(f.equipe?.tarefas_atrasadas)} />
            <L l="Checklists concluídos / não realizados" v={`${n(f.equipe?.checklists?.concluidos)} / ${n(f.equipe?.checklists?.nao_realizados)}`} />
            <L l="Atendimentos registrados" v={n(f.equipe?.atendimentos)} />
          </Box>
        </div>
        <div className="grid gap-3 lg:grid-cols-2">{risks}{analysis}</div>
      </>)}
    </div>
  );
}
