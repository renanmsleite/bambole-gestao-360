import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, formatDate, todayISO } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePartner } from "@/modules/socios/access";
import { loadAccounts, loadOwners, loadPartners } from "@/modules/socios/queries";
import { MOVEMENT_IN, MOVEMENT_KIND } from "@/modules/socios/fields";
import { DeleteButton, SocForm } from "@/modules/socios/ui/controls";

export const metadata: Metadata = { title: "Movimentações dos sócios" };

export default async function MovementsPage({ searchParams }: { searchParams: Promise<{ ano?: string }> }) {
  const s = await requirePartner();
  const supabase = await createClient();
  const year = Number((await searchParams).ano) || Number(todayISO().slice(0, 4));
  const from = `${year}-01-01`, to = `${year}-12-31`;
  const [partners, owners, accounts, mov, loose] = await Promise.all([
    loadPartners(s.org.id), loadOwners(s.org.id), loadAccounts(s.org.id),
    supabase.from("partner_movements").select("id, partner_id, kind, amount, movement_date, description, financial_entry_id, financial_entries(status)").eq("org_id", s.org.id)
      .gte("movement_date", from).lte("movement_date", to).order("movement_date", { ascending: false }),
    supabase.from("financial_entries").select("id, description, amount, competence_date, status, financial_categories!inner(partner_kind)").eq("org_id", s.org.id)
      .not("financial_categories.partner_kind", "is", null).gte("competence_date", from).lte("competence_date", to).not("status", "in", "(cancelado,renegociado)").order("competence_date", { ascending: false }),
  ]);
  const rows = mov.data ?? [];
  const linked = new Set(rows.map((r) => r.financial_entry_id).filter(Boolean));
  const looseRows = (loose.data ?? []).filter((e) => !linked.has(e.id));
  const pName = new Map(partners.map((p) => [p.id, p.name]));
  const totals = Object.keys(MOVEMENT_KIND).map((k) => [k, rows.filter((r) => r.kind === k).reduce((a, r) => a + Number(r.amount), 0)] as const);
  const shares = partners.filter((p) => p.active).reduce((a, p) => a + Number(p.share_pct), 0);
  const partnerOpts = partners.filter((p) => p.active).map((p) => [p.id, p.name] as [string, string]);
  const ownerOpts = owners.map((o) => [o.id, o.name] as [string, string]);
  return (
    <div className="grid gap-3">
      <Card><CardHeader><CardTitle>Sócios e participações</CardTitle><SocForm kind="partner" opts={{ owners: ownerOpts }} defaults={{ active: true }} /></CardHeader>
        <CardContent className="pt-2 text-[13px]">
          {partners.length === 0 ? <p className="text-muted">Cadastre os sócios (com a participação de cada um) para separar aportes e retiradas por pessoa.</p> : (
            <table className="w-full"><thead><tr className="text-left text-[12px] text-muted"><th className="py-1 font-normal">Sócio</th><th className="font-normal">Participação</th><th className="font-normal">Entrada</th><th /></tr></thead>
              <tbody>{partners.map((p) => <tr key={p.id} className="border-t border-border"><td className="py-1.5">{p.name}{!p.active && <Badge className="ml-2">Inativo</Badge>}{p.user_id && <span className="ml-2 text-[11px] text-muted">usuário vinculado</span>}</td>
                <td className="tabular">{Number(p.share_pct).toLocaleString("pt-BR")}%</td><td>{formatDate(p.joined_on)}</td>
                <td className="text-right"><SocForm kind="partner" edit row={p} opts={{ owners: ownerOpts }} /><DeleteButton kind="partner" id={p.id} what="o sócio" /></td></tr>)}</tbody></table>)}
          {partners.length > 0 && Math.abs(shares - 100) > 0.001 && <p className="mt-2 text-[12px] text-warning">As participações dos sócios ativos somam {shares.toLocaleString("pt-BR")}%, não 100%.</p>}
        </CardContent></Card>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[13px]"><Link href={`?ano=${year - 1}`} className="underline">← {year - 1}</Link><span className="font-medium">{year}</span><Link href={`?ano=${year + 1}`} className="underline">{year + 1} →</Link></div>
        {partnerOpts.length > 0 && <SocForm kind="movement" variant="default" opts={{ partners: partnerOpts, accounts }} defaults={{ movement_date: todayISO(), kind: "retirada", create_entry: true }} />}
      </div>
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {totals.map(([k, v]) => <Card key={k}><CardContent className="py-3"><p className="text-[12px] text-muted">{MOVEMENT_KIND[k]}</p><p className="mt-0.5 font-semibold tabular">{formatBRL(v)}</p></CardContent></Card>)}
      </div>
      <Card><CardHeader><CardTitle>Movimentações de {year}</CardTitle></CardHeader>
        <CardContent className="pt-2 text-[13px]">
          {rows.length === 0 ? <p className="text-muted">Nenhuma movimentação registrada neste ano.</p> : (
            <table className="w-full"><thead><tr className="text-left text-[12px] text-muted"><th className="py-1 font-normal">Data</th><th className="font-normal">Sócio</th><th className="font-normal">Tipo</th><th className="font-normal">Descrição</th><th className="text-right font-normal">Valor</th><th className="font-normal">Financeiro</th><th /></tr></thead>
              <tbody>{rows.map((r) => { const st = (r.financial_entries as unknown as { status: string } | null)?.status; return (
                <tr key={r.id} className="border-t border-border"><td className="py-1.5">{formatDate(r.movement_date)}</td><td>{pName.get(r.partner_id) ?? "—"}</td><td>{MOVEMENT_KIND[r.kind]}</td>
                  <td className="max-w-64 truncate text-muted">{r.description ?? ""}</td>
                  <td className={`text-right tabular ${MOVEMENT_IN.has(r.kind) ? "text-success" : ""}`}>{MOVEMENT_IN.has(r.kind) ? "+" : "−"}{formatBRL(r.amount)}</td>
                  <td>{r.financial_entry_id ? <Badge variant={st === "pago" ? "success" : "outline"}>{st === "pago" ? "Pago" : st === "parcial" ? "Parcial" : "Em aberto"}</Badge> : <span className="text-[12px] text-muted">só registro</span>}</td>
                  <td className="whitespace-nowrap text-right"><SocForm kind="movementEdit" edit row={r} />{!r.financial_entry_id && <DeleteButton kind="movement" id={r.id} what="a movimentação" />}</td></tr>); })}</tbody></table>)}
          <p className="mt-2 text-[11px] text-muted">Movimentação com título no Financeiro é corrigida ou cancelada lá (contas a pagar/receber); aqui só a descrição e a data do registro.</p>
        </CardContent></Card>
      {looseRows.length > 0 && <Card><CardHeader><CardTitle>Lançados no Financeiro sem indicar o sócio</CardTitle></CardHeader>
        <CardContent className="grid gap-1 pt-2 text-[13px]">
          {looseRows.map((e) => <div key={e.id} className="flex justify-between gap-3"><span>{formatDate(e.competence_date)} · {e.description}</span><span className="tabular">{formatBRL(e.amount)}</span></div>)}
          <p className="mt-1 text-[11px] text-muted">Entram nos totais do painel. Para atribuir a um sócio, cancele o título no Financeiro e registre por aqui com “Lançar também no Financeiro”.</p>
        </CardContent></Card>}
    </div>
  );
}
