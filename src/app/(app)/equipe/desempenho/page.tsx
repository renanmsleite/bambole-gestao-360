import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, todayISO, toNumber } from "@/lib/format";
import { monthStart } from "@/lib/people";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { loadSellers } from "@/modules/equipe/queries";
import { PeopleFormButton } from "@/modules/equipe/ui/form";

export const metadata: Metadata = { title: "Desempenho comercial" };
type V = { seller_id: string; nome: string; user_id: string | null; faturamento: number; vendas: number; ticket_medio: number | null; pecas: number; pecas_por_atendimento: number | null;
  atendimentos: number | null; conversao: number | null; wa_atendimentos: number; wa_conversao: number | null; meta: number | null; atingimento: number | null; metas_mensais: number; metas_atingidas: number; comissao_estimada: number | null };
type Perf = { pode_ver_todos: boolean; vendedores: V[]; evolucao: { mes: string; seller_id: string; nome: string; faturamento: number; vendas: number }[]; conversao_aviso: string | null };
const n = (v: number | null | undefined, d = 1) => (v === null || v === undefined ? "—" : Number(v).toLocaleString("pt-BR", { maximumFractionDigits: d }));

export default async function PerformancePage({ searchParams }: { searchParams: Promise<{ de?: string; ate?: string }> }) {
  const sp = await searchParams;
  const s = await getSession();
  const supabase = await createClient();
  const today = todayISO();
  const from = /^\d{4}-\d{2}-\d{2}$/.test(sp.de ?? "") ? sp.de! : monthStart(today), to = /^\d{4}-\d{2}-\d{2}$/.test(sp.ate ?? "") ? sp.ate! : today;
  const [{ data, error }, sellers] = await Promise.all([supabase.rpc("get_team_performance", { p_org: s.org.id, p_from: from, p_to: to }), loadSellers(s.org.id)]);
  if (error) return <EmptyState title="Não foi possível carregar o desempenho" description={error.message} />;
  const p = data as Perf;
  const rows = p.vendedores;
  const months = [...new Set(p.evolucao.map((e) => e.mes))];
  const maxFat = Math.max(1, ...p.evolucao.map((e) => toNumber(e.faturamento)));
  const total = rows.reduce((a, r) => ({ f: a.f + toNumber(r.faturamento), v: a.v + r.vendas, p: a.p + r.pecas }), { f: 0, v: 0, p: 0 });
  const mySeller = sellers.find((x) => x.user_id === s.user.id);
  const canAtt = can(s.permissions, "comercial", "create");
  const attSellers = canAtt ? sellers.filter((x) => x.active) : mySeller ? [mySeller] : [];
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <form className="flex flex-wrap items-end gap-2 text-[12px]"><label className="grid gap-0.5">De<input type="date" name="de" defaultValue={from} className="h-8 rounded-md border border-border bg-surface px-2" /></label>
          <label className="grid gap-0.5">Até<input type="date" name="ate" defaultValue={to} className="h-8 rounded-md border border-border bg-surface px-2" /></label><Button size="sm" variant="outline" type="submit">Aplicar</Button></form>
        {attSellers.length > 0 && <PeopleFormButton action="attendance" title="Registrar atendimentos do dia" columns={1} description="Quantas pessoas cada vendedor atendeu (comprando ou não). É a base da conversão."
          fields={[{ name: "seller_id", label: "Vendedor", type: "select", options: attSellers.map((x) => [x.id, x.name]) }, { name: "day", label: "Dia", type: "date" }, { name: "attendances", label: "Atendimentos", type: "number" }]}
          defaults={{ day: today, seller_id: mySeller?.id ?? attSellers[0]?.id }} trigger={<Button size="sm">Registrar atendimentos</Button>} />}
      </div>
      {!p.pode_ver_todos && <p className="text-[12px] text-muted">Você vê apenas o seu desempenho.</p>}
      {rows.length === 0 ? <EmptyState title="Nenhum vendedor" description="Cadastre os vendedores em Comercial › Cadastros e vincule cada um ao usuário e à ficha." /> : (
        <Card><CardContent className="overflow-x-auto p-0">
          <table className="w-full min-w-[980px] text-[12px]"><thead className="border-b border-border text-right text-muted"><tr>
            <th className="px-3 py-2 text-left">Vendedor</th><th className="px-2">Faturamento</th><th className="px-2">Vendas</th><th className="px-2">Ticket médio</th><th className="px-2">Peças/atend.</th>
            <th className="px-2" title="Vendas nos dias com atendimentos registrados ÷ atendimentos">Conversão loja</th><th className="px-2">Conversão WhatsApp</th><th className="px-2">Meta</th><th className="px-2">Atingido</th><th className="px-2">Metas batidas</th><th className="px-3">Comissão est.</th></tr></thead>
            <tbody className="divide-y divide-border text-right tabular">{rows.map((r) => (
              <tr key={r.seller_id}><td className="px-3 py-2 text-left font-medium">{r.nome}</td><td className="px-2">{formatBRL(r.faturamento)}</td><td className="px-2">{r.vendas}</td>
                <td className="px-2">{r.ticket_medio !== null ? formatBRL(r.ticket_medio) : "—"}</td><td className="px-2">{n(r.pecas_por_atendimento, 2)}</td>
                <td className="px-2">{r.conversao !== null ? `${n(r.conversao)}%` : <span className="text-muted" title="Sem atendimentos registrados">—</span>}{r.atendimentos ? <span className="block text-[10px] text-muted">{r.atendimentos} atend.</span> : null}</td>
                <td className="px-2">{r.wa_conversao !== null ? `${n(r.wa_conversao)}%` : "—"}{r.wa_atendimentos ? <span className="block text-[10px] text-muted">{r.wa_atendimentos} conversas</span> : null}</td>
                <td className="px-2">{r.meta ? formatBRL(r.meta) : "—"}</td>
                <td className={`px-2 ${r.atingimento !== null && r.atingimento >= 100 ? "text-success" : ""}`}>{r.atingimento !== null ? `${n(r.atingimento)}%` : "—"}</td>
                <td className="px-2">{r.metas_mensais ? `${r.metas_atingidas}/${r.metas_mensais}` : "—"}</td>
                <td className="px-3">{r.comissao_estimada !== null ? formatBRL(r.comissao_estimada) : <span className="text-muted" title="Visível só para o próprio vendedor e para quem tem Remuneração e comissões">restrito</span>}</td></tr>))}</tbody>
            {rows.length > 1 && <tfoot className="border-t border-border text-right font-medium tabular"><tr><td className="px-3 py-2 text-left">Equipe</td><td className="px-2">{formatBRL(total.f)}</td><td className="px-2">{total.v}</td>
              <td className="px-2">{total.v ? formatBRL(total.f / total.v) : "—"}</td><td className="px-2">{total.v ? n(total.p / total.v, 2) : "—"}</td><td colSpan={6} /></tr></tfoot>}</table>
        </CardContent></Card>)}
      {p.conversao_aviso && <p className="text-[12px] text-muted">{p.conversao_aviso} Comissão estimada = faturamento do período × % do vendedor, sem descontar devoluções; o valor oficial sai do fechamento mensal em Comissões.</p>}
      {months.length > 0 && rows.length > 0 && <Card><CardHeader><CardTitle>Evolução mensal do faturamento (12 meses)</CardTitle></CardHeader>
        <CardContent className="grid gap-3 pt-2">{rows.map((r) => { const ev = p.evolucao.filter((e) => e.seller_id === r.seller_id); return (
          <div key={r.seller_id} className="grid grid-cols-[120px_1fr] items-end gap-3"><span className="text-[12px] font-medium">{r.nome}</span>
            <div className="flex h-16 items-end gap-1" role="img" aria-label={`Faturamento mensal de ${r.nome}`}>{ev.map((e) => (
              <div key={e.mes} className="flex flex-1 flex-col items-center justify-end">
                <div className="w-full rounded-t-[3px] bg-primary/80 hover:bg-primary" style={{ height: `${Math.max(1, (toNumber(e.faturamento) / maxFat) * 52)}px` }} title={`${e.mes.slice(5)}/${e.mes.slice(0, 4)}: ${formatBRL(e.faturamento)} · ${e.vendas} venda(s)`} />
                <span className="mt-0.5 text-[9px] text-muted">{e.mes.slice(5)}</span></div>))}</div></div>); })}
          <p className="text-[11px] text-muted">Mesma escala para todos os vendedores. Passe o mouse sobre a barra para ver valor e número de vendas.</p></CardContent></Card>}
    </div>
  );
}
