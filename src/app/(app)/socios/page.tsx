import type { Metadata } from "next";
import Link from "next/link";
import { formatBRL, formatDate } from "@/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requirePartner } from "@/modules/socios/access";
import { loadPanel, periodRange, PERIODS } from "@/modules/socios/queries";
import { NativePeriodSelect } from "@/modules/socios/ui/controls";
import { PanelSeriesChart } from "@/modules/socios/ui/charts";

export const metadata: Metadata = { title: "Espaço dos Sócios" };

const n = (v: unknown) => Number(v ?? 0);
const pct = (v: unknown) => (v === null || v === undefined ? "—" : `${Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);

function Kpi({ label, value, hint, tone }: { label: string; value: string; hint?: React.ReactNode; tone?: "danger" | "success" }) {
  return (
    <Card><CardContent className="py-3">
      <p className="text-[12px] text-muted">{label}</p>
      <p className={`mt-0.5 text-lg font-semibold tabular ${tone === "danger" ? "text-danger" : tone === "success" ? "text-success" : ""}`}>{value}</p>
      {hint && <p className="mt-0.5 text-[11px] text-muted">{hint}</p>}
    </CardContent></Card>
  );
}
function Line_({ l, v, strong, muted }: { l: string; v: unknown; strong?: boolean; muted?: boolean }) {
  return <div className={`flex justify-between ${strong ? "border-t border-border pt-1 font-medium" : ""} ${muted ? "text-muted" : ""}`}><span>{l}</span><span className="tabular">{formatBRL(v)}</span></div>;
}

export default async function PartnerPanelPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const s = await requirePartner();
  const range = periodRange((await searchParams).p);
  const { panel, error } = await loadPanel(s.org.id, range.from, range.to);
  if (!panel) return <EmptyState title="Não foi possível montar o painel" description={error ?? "Tente novamente."} />;
  const m = panel.metricas, pos = panel.posicao, so = panel.socios;
  const op = n(m.resultado_operacional), liq = n(m.resultado_liquido);
  const ownerOut = n(so.retiradas) + n(so.distribuicoes) + n(so.pro_labore) + n(so.devolucoes_emprestimo);
  const retained = op - ownerOut;
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] text-muted">{range.label}: {formatDate(range.from)} a {formatDate(range.to)}. Faturamento consolidado = vendas da loja concluídas − devoluções + pedidos online pagos/enviados.</p>
        <NativePeriodSelect value={range.key} options={PERIODS} />
      </div>
      {panel.decisoes_para_avaliar > 0 && <Card><CardContent className="py-3 text-[13px]"><Link href="/socios/decisoes" className="underline">{panel.decisoes_para_avaliar} decisão(ões) já passaram do prazo de avaliação</Link> — registre o resultado efetivo.</CardContent></Card>}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Faturamento consolidado" value={formatBRL(m.faturamento)} hint={<>Loja {formatBRL(m.faturamento_loja)} · Online {formatBRL(m.faturamento_online)}</>} />
        <Kpi label="Resultado operacional" value={formatBRL(op)} tone={op < 0 ? "danger" : undefined} hint={<>Margem {pct(m.margem_operacional)} · antes da remuneração dos sócios</>} />
        <Kpi label="Resultado líquido" value={formatBRL(liq)} tone={liq < 0 ? "danger" : undefined} hint="Após pró-labore e resultado financeiro (juros, encargos)" />
        <Kpi label="Patrimônio líquido cadastrado" value={formatBRL(pos.patrimonio_liquido)} hint={<>Ativos {formatBRL(pos.ativos)} − obrigações {formatBRL(pos.a_pagar)}</>} />
        <Kpi label="Capital de giro" value={formatBRL(pos.capital_de_giro)} tone={n(pos.capital_de_giro) < 0 ? "danger" : undefined} hint="Caixa + recebíveis e estoque − contas a pagar em 12 meses" />
        <Kpi label="Endividamento" value={formatBRL(pos.dividas)} hint={<>{panel.dividas_ativas} dívida(s) ativa(s) · obrigações = {pct(pos.endividamento_pct)} dos ativos</>} />
        <Kpi label="Investimentos no período" value={formatBRL(panel.investimentos.total)} hint="Títulos em categorias de investimento" />
        <Kpi label="Retido na empresa" value={formatBRL(retained)} tone={retained < 0 ? "danger" : "success"} hint="Resultado operacional − tudo o que saiu para os sócios" />
      </div>

      <Card><CardHeader><CardTitle>Últimos 12 meses</CardTitle></CardHeader><CardContent className="pt-2"><PanelSeriesChart data={panel.serie} /></CardContent></Card>

      <div className="grid gap-3 lg:grid-cols-3">
        <Card><CardHeader><CardTitle>Resultado da empresa</CardTitle><Link href="/financeiro/dre" className="text-[12px] underline">DRE completo</Link></CardHeader>
          <CardContent className="grid gap-1 pt-2 text-[13px]">
            <Line_ l="Faturamento consolidado" v={m.faturamento} />
            <Line_ l="Receita líquida da loja (DRE)" v={m.dre.receita_liquida} muted />
            <Line_ l="Lucro bruto da loja" v={m.dre.lucro_bruto} muted />
            <Line_ l="Resultado dos pedidos online" v={m.online_resultado} muted />
            <Line_ l="Resultado operacional (sem remuneração dos sócios)" v={op} strong />
            <Line_ l="(−) Pró-labore" v={-n(m.pro_labore_dre)} />
            <Line_ l="Resultado operacional após pró-labore" v={m.resultado_operacional_pos_prolabore} strong />
            <Line_ l="Resultado líquido" v={liq} strong />
            <p className="mt-1 text-[11px] text-muted">Retiradas, distribuições e aportes nunca entram no resultado: estão ao lado.</p>
          </CardContent></Card>
        <Card><CardHeader><CardTitle>Movimentações dos sócios</CardTitle><Link href="/socios/movimentacoes" className="text-[12px] underline">detalhar</Link></CardHeader>
          <CardContent className="grid gap-1 pt-2 text-[13px]">
            <Line_ l="Aportes" v={so.aportes} /><Line_ l="Empréstimos dos sócios" v={so.emprestimos_socios} />
            <Line_ l="(−) Pró-labore" v={-n(so.pro_labore)} /><Line_ l="(−) Retiradas" v={-n(so.retiradas)} />
            <Line_ l="(−) Distribuições de resultados" v={-n(so.distribuicoes)} /><Line_ l="(−) Devoluções de empréstimo" v={-n(so.devolucoes_emprestimo)} />
            <Line_ l="Saldo líquido sócios → empresa" v={so.saldo_socios} strong />
            {n(so.sem_socio) > 0 && <p className="mt-1 text-[11px] text-warning">{formatBRL(so.sem_socio)} lançados direto no Financeiro em categorias de sócios, sem indicar qual sócio.</p>}
          </CardContent></Card>
        <Card><CardHeader><CardTitle>Por sócio</CardTitle></CardHeader>
          <CardContent className="grid gap-1.5 pt-2 text-[13px]">
            {so.por_socio.length === 0 ? <p className="text-muted">Cadastre os sócios e as participações em <Link href="/socios/movimentacoes" className="underline">Movimentações</Link>.</p>
              : so.por_socio.map((p) => <div key={p.partner_id} className="grid grid-cols-[1fr_auto] gap-x-3"><span className="font-medium">{p.nome} <span className="font-normal text-muted">· {pct(p.participacao)}</span></span>
                <span className="tabular">{formatBRL(n(p.aportes) - n(p.saidas))}</span>
                <span className="col-span-2 text-[11px] text-muted">Entrou {formatBRL(p.aportes)} · saiu {formatBRL(p.saidas)}{n(p.participacao) > 0 && op > 0 ? ` · parte no resultado operacional ${formatBRL((op * n(p.participacao)) / 100)}` : ""}</span></div>)}
          </CardContent></Card>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Card><CardHeader><CardTitle>Patrimônio na data de hoje</CardTitle><Link href="/socios/patrimonio" className="text-[12px] underline">detalhar</Link></CardHeader>
          <CardContent className="grid gap-1 pt-2 text-[13px]">
            <Line_ l="Caixa e bancos" v={pos.caixa} /><Line_ l="Contas a receber" v={pos.a_receber} /><Line_ l="Estoque a custo" v={pos.estoque_custo} /><Line_ l="Bens cadastrados" v={pos.bens_cadastrados} />
            <Line_ l="Total de ativos" v={pos.ativos} strong />
            <Line_ l="(−) Dívidas e renegociações" v={-n(pos.dividas)} /><Line_ l="(−) Fornecedores e outras contas" v={-n(pos.fornecedores_outros)} />
            <Line_ l="Patrimônio líquido cadastrado" v={pos.patrimonio_liquido} strong />
            <p className="mt-1 text-[11px] text-muted">Vale o que está cadastrado: bens sem valor atualizado ou contas fora do sistema distorcem o número. Não é avaliação (valuation) da empresa.</p>
          </CardContent></Card>
        <Card><CardHeader><CardTitle>Investimentos no período</CardTitle></CardHeader>
          <CardContent className="grid gap-1 pt-2 text-[13px]">
            {panel.investimentos.itens.length === 0 ? <p className="text-muted">Nenhum título em categoria de investimento no período.</p>
              : panel.investimentos.itens.slice(0, 8).map((i, k) => <div key={k} className="flex justify-between gap-3"><span className="truncate">{i.descricao} <span className="text-muted">· {formatDate(i.data)}</span></span><span className="tabular">{formatBRL(i.valor)}</span></div>)}
          </CardContent></Card>
      </div>
    </div>
  );
}
