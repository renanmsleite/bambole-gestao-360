import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, formatDate, formatDateTime, todayISO, toNumber } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Kpi } from "@/modules/central/kpi";
import { CouponActions, NewCouponButton, ProgramForm, ProgramStatusButtons } from "@/modules/crm/ui/loyalty";

export const metadata: Metadata = { title: "Fidelidade" };
const STATUS: Record<string, { l: string; v: "outline" | "success" | "warning" | "danger" }> = {
  rascunho: { l: "Rascunho", v: "outline" }, aguardando_aprovacao: { l: "Aguardando aprovação dos proprietários", v: "warning" }, ativo: { l: "Ativo", v: "success" }, pausado: { l: "Pausado", v: "outline" },
};
const KIND: Record<string, string> = { percentual: "%", valor: "R$", brinde: "Brinde" };

interface LiabilityRow { customer_id: string; name: string; phone: string | null; consent: boolean; saldo: number; vence_7d: number; proximo_vencimento: string | null }
interface Liability { total_aberto: number; clientes: number; vence_7d: number; concedido_mes: number; usado_mes: number; clientes_lista: LiabilityRow[] }

const addDays = (iso: string, d: number) => { const t = new Date(`${iso}T12:00:00`); t.setDate(t.getDate() + d); return t.toISOString().slice(0, 10); };
const STORE = "📍 Complexo Terraço – Av. Clotilde Verri, 423, Nova Jaboticabal - Piso Térreo";
/** Link wa.me com mensagem pronta (o envio é feito pela pessoa, no próprio WhatsApp). */
function waLink(c: LiabilityRow): string | null {
  const digits = (c.phone ?? "").replace(/\D/g, "");
  if (digits.length < 10) return null;
  const phone = digits.startsWith("55") && digits.length >= 12 ? digits : `55${digits}`;
  const first = c.name.trim().split(/\s+/)[0];
  const until = c.proximo_vencimento ? ` válido até ${formatDate(c.proximo_vencimento)}` : "";
  const text = `Oi, ${first}! Você tem ${formatBRL(c.saldo)} de cashback na Bambolê${until}. É só usar na sua próxima compra na loja: ${STORE}`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

export default async function LoyaltyPage() {
  const s = await getSession();
  if (!can(s.permissions, "crm.fidelidade")) return <EmptyState title="Sem acesso à fidelidade" description="Peça acesso a um proprietário." />;
  const supabase = await createClient();
  const today = todayISO();
  const [prog, coupons, ledger, segs, liab] = await Promise.all([
    supabase.from("loyalty_programs").select("*").eq("org_id", s.org.id).maybeSingle(),
    supabase.from("loyalty_coupons").select("*, customers(name), crm_segments(name)").eq("org_id", s.org.id).order("created_at", { ascending: false }),
    supabase.from("loyalty_ledger").select("kind, points, amount, expires_on, coupon_id").eq("org_id", s.org.id).limit(50000),
    supabase.from("crm_segments").select("id, name").eq("org_id", s.org.id).order("name"),
    supabase.rpc("cashback_liability", { p_org: s.org.id }),
  ]);
  const lb = (liab.data ?? null) as Liability | null;
  const p = prog.data, L = ledger.data ?? [];
  const valid = (r: { expires_on: string | null }) => !r.expires_on || r.expires_on >= today;
  const pts = Math.max(0, L.filter((r) => r.points > 0 && r.kind !== "estorno" && valid(r)).reduce((a, r) => a + r.points, 0) + L.filter((r) => r.points < 0 || r.kind === "estorno").reduce((a, r) => a + r.points, 0));
  const used = L.filter((r) => ["pontos_resgate", "cashback_uso", "cupom_uso"].includes(r.kind)).length;
  const uses = (id: string) => L.filter((r) => r.coupon_id === id && r.kind === "cupom_uso").length;
  const isOwner = s.role === "proprietario", canEdit = can(s.permissions, "crm.fidelidade", "edit");
  return (
    <div className="grid gap-3">
      <p className="rounded-md border border-border bg-surface-2 px-3 py-2 text-[13px]">Benefícios financeiros (pontos, cashback e cupons) só passam a valer depois que um <strong>proprietário</strong> ativa. Mudar valores de um programa ativo sem ser proprietário o devolve para aprovação. Pontos e cashback acumulam automaticamente em vendas com cliente identificado. O cashback é usado no registro da venda (entra como desconto, com limite por compra); cancelamentos e devoluções estornam o ganho e devolvem o que foi usado.</p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Situação do programa" value={p ? STATUS[p.status]!.l.split(" ")[0] : "Não configurado"} hint={p?.approved_at ? `ativado em ${formatDateTime(p.approved_at)}` : undefined} tone={p?.status === "ativo" ? "success" : p?.status === "aguardando_aprovacao" ? "warning" : undefined} />
        <Kpi label="Pontos em aberto" value={String(pts)} hint={p ? `≈ ${formatBRL(pts * toNumber(p.point_value))} em descontos` : undefined} />
        <Kpi label="Cashback em aberto" value={lb ? formatBRL(lb.total_aberto) : "—"} hint={lb ? `devido a ${lb.clientes} cliente(s) · ${formatBRL(lb.vence_7d)} vence em 7 dias` : "passivo com clientes"} />
        <Kpi label="Usos registrados" value={String(used)} hint={`${(coupons.data ?? []).filter((c) => c.status === "ativo").length} cupom(ns) ativo(s)`} />
      </div>
      <Card><CardHeader><div><CardTitle>Programa de fidelidade</CardTitle><CardDescription>{p ? <Badge variant={STATUS[p.status]!.v}>{STATUS[p.status]!.l}</Badge> : "Configure as regras e envie para aprovação."}</CardDescription></div>
        {p && <ProgramStatusButtons status={p.status} isOwner={isOwner} canEdit={canEdit} />}</CardHeader>
        <CardContent className="pt-2"><ProgramForm program={p} canEdit={canEdit} /></CardContent></Card>
      {lb && (lb.clientes > 0 || lb.concedido_mes > 0) && (
        <Card><CardHeader><div><CardTitle>Cashback por cliente</CardTitle>
          <CardDescription>No mês: {formatBRL(lb.concedido_mes)} concedidos, {formatBRL(lb.usado_mes)} usados. Ordenado pelo vencimento mais próximo. O aviso abre o WhatsApp com a mensagem pronta; nada é enviado sem você.</CardDescription></div></CardHeader>
          <CardContent className="pt-2">{lb.clientes_lista.length === 0 ? <p className="text-[13px] text-muted">Nenhum cliente com saldo.</p> : (
            <table className="w-full text-[13px]">
              <thead><tr className="text-left text-[12px] text-muted"><th className="py-1 font-medium">Cliente</th><th className="py-1 text-right font-medium">Saldo</th><th className="py-1 font-medium">Vence</th><th className="py-1"><span className="sr-only">Aviso</span></th></tr></thead>
              <tbody className="divide-y divide-border">{lb.clientes_lista.slice(0, 100).map((c) => { const link = waLink(c); const soon = c.proximo_vencimento && c.proximo_vencimento <= addDays(today, 7); return (
                <tr key={c.customer_id}>
                  <td className="py-2"><a className="hover:underline" href={`/clientes/${c.customer_id}`}>{c.name}</a>{!c.consent && <span className="ml-2 text-[11px] text-muted">sem consentimento de marketing</span>}</td>
                  <td className="py-2 text-right tabular">{formatBRL(c.saldo)}</td>
                  <td className="py-2">{c.proximo_vencimento ? <Badge variant={soon ? "warning" : "outline"}>{formatDate(c.proximo_vencimento)}</Badge> : "—"}</td>
                  <td className="py-2 text-right">{link ? <a className="text-[12px] font-medium hover:underline" href={link} target="_blank" rel="noopener noreferrer">Avisar no WhatsApp</a> : <span className="text-[12px] text-muted">sem telefone</span>}</td>
                </tr>); })}</tbody>
            </table>)}</CardContent></Card>
      )}
      <Card><CardHeader><div><CardTitle>Cupons</CardTitle><CardDescription>Criados como rascunho; um proprietário ativa. Cupons pessoais valem só para o cliente indicado.</CardDescription></div>
        {canEdit && <NewCouponButton segments={segs.data ?? []} />}</CardHeader>
        <CardContent className="pt-2">{(coupons.data ?? []).length === 0 ? <p className="text-[13px] text-muted">Nenhum cupom.</p> : (
          <ul className="divide-y divide-border">{coupons.data!.map((c) => { const expired = c.valid_until < today; return (
            <li key={c.id} className="flex flex-wrap items-center gap-3 py-2 text-[13px]">
              <span className="w-32 font-mono font-medium">{c.code}</span>
              <span className="flex-1">{c.kind === "brinde" ? "Brinde" : c.kind === "percentual" ? `${String(c.value).replace(".", ",")}% de desconto` : `${formatBRL(c.value)} de desconto`}
                {toNumber(c.min_purchase) > 0 ? ` · compra mínima ${formatBRL(c.min_purchase)}` : ""}{c.description ? ` · ${c.description}` : ""}
                <span className="block text-[12px] text-muted">{formatDate(c.valid_from)} a {formatDate(c.valid_until)} · {uses(c.id)}{c.max_uses ? `/${c.max_uses}` : ""} uso(s)
                  {(c.customers as { name: string } | null)?.name ? ` · só ${(c.customers as { name: string }).name}` : ""}{(c.crm_segments as { name: string } | null)?.name ? ` · público: ${(c.crm_segments as { name: string }).name}` : ""}</span></span>
              <Badge variant={expired ? "outline" : c.status === "ativo" ? "success" : "outline"}>{expired && c.status === "ativo" ? "vencido" : c.status}</Badge><span className="sr-only">{KIND[c.kind]}</span>
              {canEdit && <CouponActions id={c.id} status={c.status} isOwner={isOwner} />}
            </li>); })}</ul>)}</CardContent></Card>
    </div>
  );
}
