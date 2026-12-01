import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, todayISO, toNumber } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { DailyBars, EcomKpis, type Dash } from "@/modules/ecommerce/ui/kpis";
import { EcomFormButton } from "@/modules/ecommerce/ui/form";

export const metadata: Metadata = { title: "Relatórios do e-commerce" };
const shift = (iso: string, days: number) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ de?: string; ate?: string }> }) {
  const sp = await searchParams;
  const s = await getSession();
  const supabase = await createClient();
  const today = todayISO();
  const from = /^\d{4}-\d{2}-\d{2}$/.test(sp.de ?? "") ? sp.de! : today.slice(0, 8) + "01", to = /^\d{4}-\d{2}-\d{2}$/.test(sp.ate ?? "") ? sp.ate! : today;
  const span = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
  const pFrom = shift(from, -span), pTo = shift(from, -1);
  const [cur, prev, traffic] = await Promise.all([
    supabase.rpc("get_ecommerce_dashboard", { p_org: s.org.id, p_from: from, p_to: to }), supabase.rpc("get_ecommerce_dashboard", { p_org: s.org.id, p_from: pFrom, p_to: pTo }),
    supabase.from("ecommerce_traffic").select("day, sessions, source").eq("org_id", s.org.id).gte("day", from).lte("day", to).order("day", { ascending: false })]);
  if (cur.error) return <EmptyState title="Não foi possível carregar" description={cur.error.message} />;
  const d = cur.data as Dash, p = prev.data as Dash;
  const delta = (a: number | null, b: number | null) => { if (a === null || b === null || !b) return "—"; const v = (100 * (a - b)) / Math.abs(b); return `${v > 0 ? "+" : ""}${v.toFixed(1).replace(".", ",")}%`; };
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <form className="flex flex-wrap items-end gap-2 text-[12px]"><label className="grid gap-0.5">De<input type="date" name="de" defaultValue={from} className="h-8 rounded-md border border-border bg-surface px-2" /></label>
          <label className="grid gap-0.5">Até<input type="date" name="ate" defaultValue={to} className="h-8 rounded-md border border-border bg-surface px-2" /></label><Button size="sm" variant="outline" type="submit">Aplicar</Button>
          <Link href={`?de=${shift(today, -29)}&ate=${today}`} className="underline">30 dias</Link><Link href={`?de=${today.slice(0, 4)}-01-01&ate=${today}`} className="underline">no ano</Link></form>
        {can(s.permissions, "ecommerce", "edit") && <EcomFormButton action="traffic" title="Registrar sessões do dia" columns={1} description="A Tray não fornece tráfego. Copie as sessões do Google Analytics (ou do relatório de visitas da Tray) para calcular a conversão."
          fields={[{ name: "day", label: "Dia", type: "date" }, { name: "sessions", label: "Sessões", type: "number" }, { name: "source", label: "Fonte", type: "select", options: [["google_analytics", "Google Analytics"], ["tray", "Relatório da Tray"], ["manual", "Outra"]] }]}
          defaults={{ day: shift(today, -1), source: "google_analytics" }} trigger={<Button size="sm">Registrar sessões</Button>} />}
      </div>
      <EcomKpis d={d} />
      <Card><CardHeader><CardTitle>Comparação com o período anterior ({pFrom.split("-").reverse().join("/")} a {pTo.split("-").reverse().join("/")})</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto pt-0"><table className="w-full text-[13px]"><thead className="text-left text-[12px] text-muted"><tr><th className="py-1">Indicador</th><th className="text-right">Atual</th><th className="text-right">Anterior</th><th className="text-right">Variação</th></tr></thead>
          <tbody className="divide-y divide-border">{([["Faturamento", d.faturamento, p.faturamento, true], ["Pedidos", d.pedidos, p.pedidos, false], ["Ticket médio", d.ticket_medio, p.ticket_medio, true],
            ["Conversão (%)", d.conversao, p.conversao, false], ["Abandono (%)", d.abandono, p.abandono, false], ["Custo de envio", d.frete_custo, p.frete_custo, true], ["Lucro bruto", d.lucro_bruto, p.lucro_bruto, true]] as [string, number | null, number | null, boolean][])
            .map(([l, a, b, money]) => <tr key={l}><td className="py-1.5">{l}</td><td className="text-right tabular">{a === null ? "—" : money ? formatBRL(a) : toNumber(a).toLocaleString("pt-BR")}</td>
              <td className="text-right tabular">{b === null ? "—" : money ? formatBRL(b) : toNumber(b).toLocaleString("pt-BR")}</td><td className="text-right tabular">{delta(a === null ? null : toNumber(a), b === null ? null : toNumber(b))}</td></tr>)}</tbody></table></CardContent></Card>
      <div className="grid gap-3 lg:grid-cols-3">
        <Card className="lg:col-span-2"><CardHeader><CardTitle>Faturamento por dia</CardTitle></CardHeader><CardContent className="pt-2"><DailyBars rows={d.por_dia} from={from} to={to} /></CardContent></Card>
        <Card><CardHeader><CardTitle>Sessões registradas</CardTitle></CardHeader>
          <CardContent className="grid gap-1 pt-0 text-[13px]">{(traffic.data ?? []).length === 0 ? <p className="text-muted">Nenhuma no período: a conversão fica sem cálculo.</p> : (traffic.data ?? []).slice(0, 14).map((t) => <div key={t.day} className="flex justify-between"><span>{t.day.split("-").reverse().join("/")}</span><span className="tabular">{t.sessions.toLocaleString("pt-BR")}</span></div>)}</CardContent></Card>
      </div>
      <Card><CardHeader><CardTitle>Produtos mais vendidos</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto pt-0">{d.mais_vendidos.length === 0 ? <p className="text-[13px] text-muted">Sem vendas no período.</p> : (
          <table className="w-full text-[13px]"><thead className="text-left text-[12px] text-muted"><tr><th className="py-1">#</th><th>Produto</th><th className="text-right">Peças</th><th className="text-right">Receita</th><th className="text-right">% da receita</th></tr></thead>
            <tbody className="divide-y divide-border">{d.mais_vendidos.map((m, i) => <tr key={m.chave}><td className="py-1.5">{i + 1}</td><td>{m.nome}{!m.product_id && <span className="text-[11px] text-warning"> · sem vínculo</span>}</td><td className="text-right tabular">{m.qtd}</td>
              <td className="text-right tabular">{formatBRL(m.receita)}</td><td className="text-right tabular">{d.faturamento ? `${((100 * Number(m.receita)) / Number(d.faturamento)).toFixed(1).replace(".", ",")}%` : "—"}</td></tr>)}</tbody></table>)}</CardContent></Card>
      <p className="text-[11px] text-muted">Faturamento e pedidos consideram os status configurados como pagos ou enviados. Rentabilidade = receita − custo dos produtos (do pedido ou do cadastro) − custo real do frete − taxas estimadas. Itens sem custo, pedidos sem custo de frete e formas de pagamento sem taxa deixam o número parcial, e isso é indicado.</p>
    </div>
  );
}
