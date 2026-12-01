import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, formatDate, todayISO } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePartner } from "@/modules/socios/access";
import { balancePosition } from "@/modules/socios/queries";
import { ASSET_CATEGORY } from "@/modules/socios/fields";
import { DeleteButton, SocForm } from "@/modules/socios/ui/controls";

export const metadata: Metadata = { title: "Patrimônio e dívidas" };
const DEBT_KIND: Record<string, string> = { emprestimo: "Empréstimo", financiamento: "Financiamento", cartao: "Cartão", fornecedor: "Fornecedor", tributos: "Tributos", outro: "Outro" };

export default async function AssetsPage() {
  const s = await requirePartner();
  const supabase = await createClient();
  const [pos, assets, debts, open] = await Promise.all([
    balancePosition(s.org.id),
    supabase.from("business_assets").select("id, name, category, acquired_on, acquisition_value, current_value, valued_on, active, notes").eq("org_id", s.org.id).order("active", { ascending: false }).order("current_value", { ascending: false }),
    supabase.from("debts").select("id, kind, creditor, principal, monthly_rate, installments, status, critical").eq("org_id", s.org.id).eq("status", "ativa").order("creditor"),
    supabase.from("financial_entries").select("debt_id, amount, paid_amount, due_date").eq("org_id", s.org.id).not("debt_id", "is", null).in("status", ["pendente", "parcial"]),
  ]);
  const a = assets.data ?? [];
  const byCat = Object.entries(ASSET_CATEGORY).map(([k, l]) => [l, a.filter((x) => x.active && x.category === k).reduce((t, x) => t + Number(x.current_value), 0)] as const).filter(([, v]) => v > 0);
  const openBy = new Map<string, { saldo: number; parcelas: number; proxima: string | null }>();
  for (const e of open.data ?? []) {
    const o = openBy.get(e.debt_id!) ?? { saldo: 0, parcelas: 0, proxima: null };
    o.saldo += Number(e.amount) - Number(e.paid_amount ?? 0); o.parcelas += 1; if (!o.proxima || e.due_date < o.proxima) o.proxima = e.due_date;
    openBy.set(e.debt_id!, o);
  }
  const p = pos ?? {};
  const today = todayISO(), yearAgo = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`;
  return (
    <div className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[["Ativos", p.ativos], ["Obrigações", p.a_pagar], ["Patrimônio líquido cadastrado", p.patrimonio_liquido], ["Capital de giro", p.capital_de_giro]].map(([l, v]) =>
          <Card key={String(l)}><CardContent className="py-3"><p className="text-[12px] text-muted">{l}</p><p className={`mt-0.5 text-lg font-semibold tabular ${Number(v) < 0 ? "text-danger" : ""}`}>{formatBRL(v)}</p></CardContent></Card>)}
      </div>
      <p className="text-[12px] text-muted">Capital de giro = caixa {formatBRL(p.caixa)} + recebíveis em até 12 meses + estoque a custo {formatBRL(p.estoque_custo)} − contas a pagar em até 12 meses. Caixa, recebíveis e obrigações vêm do Financeiro; estoque, do cadastro de produtos (custo × quantidade).</p>

      <Card><CardHeader><CardTitle>Bens da empresa</CardTitle><SocForm kind="asset" defaults={{ active: true, category: "equipamento" }} /></CardHeader>
        <CardContent className="pt-2 text-[13px]">
          {a.length === 0 ? <p className="text-muted">Cadastre imóveis, veículos, equipamentos, mobiliário, benfeitorias e aplicações para compor o patrimônio.</p> : (<>
            {byCat.length > 0 && <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted">{byCat.map(([l, v]) => <span key={l}>{l}: <span className="tabular text-foreground">{formatBRL(v)}</span></span>)}</div>}
            <table className="w-full"><thead><tr className="text-left text-[12px] text-muted"><th className="py-1 font-normal">Bem</th><th className="font-normal">Categoria</th><th className="font-normal">Aquisição</th><th className="text-right font-normal">Valor atual</th><th className="font-normal">Avaliado em</th><th /></tr></thead>
              <tbody>{a.map((x) => <tr key={x.id} className={`border-t border-border ${x.active ? "" : "text-muted"}`}><td className="py-1.5">{x.name}{!x.active && <Badge className="ml-2">Baixado</Badge>}</td><td>{ASSET_CATEGORY[x.category]}</td>
                <td>{x.acquired_on ? `${formatDate(x.acquired_on)}${x.acquisition_value ? ` · ${formatBRL(x.acquisition_value)}` : ""}` : "—"}</td><td className="text-right tabular">{formatBRL(x.current_value)}</td>
                <td className={x.valued_on && x.valued_on < yearAgo ? "text-warning" : ""}>{formatDate(x.valued_on)}</td>
                <td className="whitespace-nowrap text-right"><SocForm kind="asset" edit row={x} /><DeleteButton kind="asset" id={x.id} what="o bem" /></td></tr>)}</tbody></table></>)}
        </CardContent></Card>

      <Card><CardHeader><CardTitle>Endividamento</CardTitle><Link href="/financeiro/endividamento" className="text-[12px] underline">gerenciar no Financeiro</Link></CardHeader>
        <CardContent className="pt-2 text-[13px]">
          {(debts.data ?? []).length === 0 ? <p className="text-muted">Nenhuma dívida ativa cadastrada no Financeiro.</p> : (
            <table className="w-full"><thead><tr className="text-left text-[12px] text-muted"><th className="py-1 font-normal">Credor</th><th className="font-normal">Tipo</th><th className="text-right font-normal">Contratado</th><th className="font-normal">Juros a.m.</th><th className="text-right font-normal">Saldo em aberto</th><th className="font-normal">Parcelas restantes</th><th className="font-normal">Próximo vencimento</th></tr></thead>
              <tbody>{(debts.data ?? []).map((d) => { const o = openBy.get(d.id); return <tr key={d.id} className="border-t border-border"><td className="py-1.5">{d.creditor}{d.critical && <Badge variant="warning" className="ml-2">Crítica</Badge>}</td>
                <td>{DEBT_KIND[d.kind]}</td><td className="text-right tabular">{formatBRL(d.principal)}</td><td className="tabular">{Number(d.monthly_rate).toLocaleString("pt-BR")}%</td>
                <td className="text-right tabular">{formatBRL(o?.saldo ?? 0)}</td><td className="tabular">{o?.parcelas ?? 0} de {d.installments}</td><td>{formatDate(o?.proxima ?? null)}</td></tr>; })}</tbody></table>)}
          <p className="mt-2 text-[11px] text-muted">Saldo em aberto = parcelas ainda não pagas (principal + juros). Fornecedores e demais contas a pagar: {formatBRL(p.fornecedores_outros)}.</p>
        </CardContent></Card>
    </div>
  );
}
