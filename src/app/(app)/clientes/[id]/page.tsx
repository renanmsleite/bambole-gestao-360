import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, formatDate, formatDateTime, formatMonthLabel, toNumber } from "@/lib/format";
import { AUTO_SEGMENTS, CONSENT_CHANNELS, CONSENT_PURPOSES, CONSENT_SOURCES, CONTACT_PREFS, INTERACTION_CHANNELS, INTERACTION_KINDS, INTERACTION_OUTCOMES, RFM_SEGMENTS, TASK_KINDS, TASK_STATUS } from "@/lib/crm";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Kpi } from "@/modules/central/kpi";
import { loadCrmOptions } from "@/modules/crm/queries";
import { CustomerActions, RedeemButton, RemoveChildButton, TaskQuickActions } from "@/modules/crm/ui/detail-parts";
import { ContactButton } from "@/modules/crm/ui/contact";

export const metadata: Metadata = { title: "Ficha do cliente" };
type Stat = { orders: number; total_spent: number; avg_ticket: number | null; first_purchase: string | null; last_purchase: string | null; days_since: number | null; avg_interval: number | null;
  spent_12m: number; orders_12m: number; top_brands: { nome: string; q: number }[]; top_categories: { nome: string; q: number }[]; top_sizes: { nome: string; q: number; ultima: string }[];
  preferred_channel: string | null; r_score: number | null; f_score: number | null; m_score: number | null; rfm_segment: string; segments: string[]; customer_id: string };
const PM: Record<string, string> = { dinheiro: "Dinheiro", pix: "Pix", debito: "Débito", credito: "Crédito", boleto: "Boleto", credito_loja: "Crédito loja", outro: "Outro" };

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await getSession();
  const supabase = await createClient();
  const { data: c } = await supabase.from("customers").select("*, sales_channels(name)").eq("id", id).eq("org_id", s.org.id).maybeSingle();
  if (!c) notFound();
  const canSales = can(s.permissions, "comercial") || can(s.permissions, "vendas");
  const canLoyalty = can(s.permissions, "crm.fidelidade");
  const [stats, consent, consentLog, kids, inter, tasks, sales, options, bal, ledger, coupons] = await Promise.all([
    supabase.rpc("crm_customer_stats", { p_org: s.org.id }),
    supabase.rpc("customer_consent_status", { p_customer: id }),
    supabase.from("customer_consents").select("channel, purpose, granted, source, evidence, recorded_at").eq("customer_id", id).order("recorded_at", { ascending: false }).limit(30),
    supabase.from("customer_children").select("id, nickname, birth_month, current_size, consent_at").eq("customer_id", id).order("created_at"),
    supabase.from("customer_interactions").select("id, occurred_at, channel, kind, summary, outcome, sellers(name)").eq("customer_id", id).order("occurred_at", { ascending: false }).limit(50),
    supabase.from("crm_tasks").select("id, kind, due_date, status, reason, result, source, suggested_products, sellers(name)").eq("customer_id", id).order("due_date", { ascending: false }).limit(50),
    canSales ? supabase.from("sales").select("id, sold_at, status, total, payment_method, sales_channels(name), sale_items(description, size, quantity, brands(name))").eq("customer_id", id).order("sold_at", { ascending: false }).limit(30) : Promise.resolve({ data: null }),
    loadCrmOptions(s.org.id),
    canLoyalty ? supabase.rpc("loyalty_balance", { p_customer: id }) : Promise.resolve({ data: null }),
    canLoyalty ? supabase.from("loyalty_ledger").select("id, kind, points, amount, expires_on, notes, created_at").eq("customer_id", id).order("created_at", { ascending: false }).limit(30) : Promise.resolve({ data: null }),
    canLoyalty ? supabase.from("loyalty_coupons").select("id, code").eq("org_id", s.org.id).eq("status", "ativo").or(`customer_id.is.null,customer_id.eq.${id}`) : Promise.resolve({ data: null }),
  ]);
  const st = ((stats.data ?? []) as Stat[]).find((x) => x.customer_id === id) ?? null;
  const cs = (consent.data ?? {}) as Record<string, { granted: boolean; at: string; source: string }>;
  const anonymized = Boolean(c.anonymized_at);
  const brandNames = options.brands.filter((b) => (c.preferred_brand_ids as string[]).includes(b.id)).map((b) => b.name);
  const ai = Boolean(process.env.ANTHROPIC_API_KEY);
  const target = { id, name: c.name, phone: c.phone, consent: cs };
  const perms = { edit: can(s.permissions, "crm", "edit"), create: can(s.permissions, "crm", "create"), del: can(s.permissions, "crm", "delete") };
  const b = bal.data as { pontos: number; cashback: number; pontos_a_vencer_30d: number; cashback_a_vencer_30d: number } | null;
  const one = <T,>(x: unknown) => (Array.isArray(x) ? x[0] : x) as T | null;

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/clientes/lista" className="text-[12px] text-muted hover:underline">← Clientes</Link>
          <h2 className="text-lg font-semibold">{c.name}</h2>
          <p className="text-[13px] text-muted">{[c.phone, c.email, c.city, c.instagram ? `@${c.instagram}` : null].filter(Boolean).join(" · ") || "Sem contato cadastrado"}</p>
          <p className="text-[12px] text-subtle">Cliente desde {formatDate(c.registered_on)}{one<{ name: string }>(c.sales_channels)?.name ? ` · chegou por ${one<{ name: string }>(c.sales_channels)!.name}` : ""}
            {c.preferred_contact ? ` · prefere ${CONTACT_PREFS[c.preferred_contact]}` : ""}</p>
          <div className="mt-2 flex flex-wrap gap-1">
            {st?.segments.map((x) => <Badge key={x} variant={x === "vip" ? "accent" : x.startsWith("inativos") ? "warning" : "outline"}>{AUTO_SEGMENTS[x]?.l ?? x}</Badge>)}
            {st && <Badge variant="info" title={RFM_SEGMENTS[st.rfm_segment]?.acao}>RFM: {st.rfm_segment}{st.r_score ? ` (${st.r_score}${st.f_score}${st.m_score})` : ""}</Badge>}
            {c.marketing_consent ? <Badge variant="success">Aceita ofertas</Badge> : <Badge variant="outline">Sem consentimento para ofertas</Badge>}
          </div>
        </div>
        {!anonymized && <div className="flex flex-col items-end gap-2">
          <CustomerActions customer={{ ...c, id }} options={options} perms={perms} />
          {perms.create && <div className="flex gap-2"><ContactButton customer={target} kind="relacionamento" store={s.org.name} aiEnabled={ai} label="Contato de relacionamento" />
            <ContactButton customer={target} kind="novidades" store={s.org.name} aiEnabled={ai} label="Oferecer novidades" /></div>}
        </div>}
      </div>
      {anonymized && <p className="rounded-md border border-border bg-surface-2 px-3 py-2 text-[13px]">Cliente anonimizado em {formatDateTime(c.anonymized_at)}. Os dados pessoais foram removidos.</p>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        <Kpi label="Total gasto" value={st ? formatBRL(st.total_spent) : "—"} hint={st ? `${formatBRL(st.spent_12m)} em 12 meses` : canSales ? undefined : "sem acesso a vendas"} />
        <Kpi label="Compras" value={st ? String(st.orders) : "—"} hint={st ? `${st.orders_12m} em 12 meses` : undefined} />
        <Kpi label="Ticket médio" value={st?.avg_ticket ? formatBRL(st.avg_ticket) : "—"} />
        <Kpi label="Frequência" value={st?.avg_interval ? `a cada ${Math.round(Number(st.avg_interval))} dias` : "—"} hint={st && st.orders < 2 ? "precisa de 2+ compras" : undefined} />
        <Kpi label="Última compra" value={st?.last_purchase ? formatDate(st.last_purchase) : "—"} hint={st?.days_since !== null && st?.days_since !== undefined ? `há ${st.days_since} dias` : undefined}
          tone={st?.days_since && st.days_since >= 90 ? "warning" : undefined} />
        <Kpi label="Canal preferido" value={st?.preferred_channel ?? "—"} />
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <Card><CardHeader><CardTitle>Preferências</CardTitle></CardHeader>
          <CardContent className="grid gap-2 pt-2 text-[13px]">
            <p><span className="text-muted">Marcas (compradas): </span>{st?.top_brands.map((x) => `${x.nome} (${x.q})`).join(", ") || "—"}</p>
            <p><span className="text-muted">Marcas (declaradas): </span>{brandNames.join(", ") || "—"}</p>
            <p><span className="text-muted">Tamanhos (comprados): </span>{st?.top_sizes.map((x) => `${x.nome} (últ. ${formatDate(x.ultima)})`).join(", ") || "—"}</p>
            <p><span className="text-muted">Tamanhos (declarados): </span>{(c.usual_sizes as string[]).join(", ") || "—"}</p>
            <p><span className="text-muted">Categorias: </span>{[...new Set([...(st?.top_categories.map((x) => x.nome) ?? []), ...(c.interest_categories as string[])])].join(", ") || "—"}</p>
            {c.notes && <p className="whitespace-pre-wrap rounded-md bg-surface-2 p-2">{c.notes}</p>}
          </CardContent></Card>
        <Card><CardHeader><div><CardTitle>Consentimentos</CardTitle><CardDescription>Situação atual por canal; o histórico é a prova.</CardDescription></div></CardHeader>
          <CardContent className="pt-2 text-[13px]">
            {Object.keys(cs).length === 0 ? <p className="text-muted">Nenhum registro. Sem consentimento, só contatos de pós-venda de compras feitas.</p> : (
              <ul className="divide-y divide-border">{Object.entries(cs).map(([k, v]) => { const [ch, pu] = k.split(":"); return (
                <li key={k} className="flex items-center justify-between py-1.5"><span>{CONSENT_CHANNELS[ch!]} · {CONSENT_PURPOSES[pu!]}</span>
                  <span className="flex items-center gap-2 text-[12px] text-muted">{formatDate(v.at)}<Badge variant={v.granted ? "success" : "danger"}>{v.granted ? "autorizado" : "recusado"}</Badge></span></li>); })}</ul>)}
            {(consentLog.data ?? []).length > 0 && <details className="mt-2"><summary className="cursor-pointer text-[12px] text-muted">Histórico ({consentLog.data!.length})</summary>
              <ul className="mt-1 space-y-1 text-[12px]">{consentLog.data!.map((l, i) => <li key={i}>{formatDateTime(l.recorded_at)} · {CONSENT_CHANNELS[l.channel]} · {l.granted ? "autorizou" : "recusou"} · {CONSENT_SOURCES[l.source]}{l.evidence ? ` · ${l.evidence}` : ""}</li>)}</ul></details>}
          </CardContent></Card>
        <Card><CardHeader><div><CardTitle>Crianças</CardTitle><CardDescription>Opcional, mínimo e com consentimento do responsável.</CardDescription></div></CardHeader>
          <CardContent className="pt-2 text-[13px]">{(kids.data ?? []).length === 0 ? <p className="text-muted">Nenhuma informação registrada.</p> : (
            <ul className="divide-y divide-border">{kids.data!.map((k) => (
              <li key={k.id} className="flex items-center justify-between py-1.5"><span>{k.nickname || "Criança"}{k.birth_month ? ` · nasc. ${formatMonthLabel(k.birth_month, "long")}` : ""}{k.current_size ? ` · tam. ${k.current_size}` : ""}</span>
                {perms.edit && <RemoveChildButton id={k.id} />}</li>))}</ul>)}</CardContent></Card>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Card><CardHeader><CardTitle>Tarefas e contatos agendados</CardTitle></CardHeader>
          <CardContent className="pt-2">{(tasks.data ?? []).length === 0 ? <p className="text-[13px] text-muted">Nenhuma tarefa.</p> : (
            <ul className="divide-y divide-border">{tasks.data!.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-2 py-2 text-[13px]">
                <span className="w-20 tabular text-muted">{formatDate(t.due_date)}</span><span className="flex-1"><span className="font-medium">{TASK_KINDS[t.kind]}</span>{t.reason ? <span className="text-muted"> · {t.reason}</span> : null}
                  {t.result && <span className="block text-[12px] text-subtle">{t.result}</span>}</span>
                <Badge variant={TASK_STATUS[t.status]?.v}>{TASK_STATUS[t.status]?.l}</Badge>
                {t.status === "pendente" && perms.create && !anonymized && <><ContactButton customer={target} kind={t.kind} taskId={t.id} store={s.org.name} aiEnabled={ai} label="Fazer"
                  products={(t.suggested_products as { nome: string; tamanho: string | null }[] | null) ?? []} /><TaskQuickActions id={t.id} /></>}
              </li>))}</ul>)}</CardContent></Card>
        <Card><CardHeader><CardTitle>Histórico de atendimento</CardTitle></CardHeader>
          <CardContent className="pt-2">{(inter.data ?? []).length === 0 ? <p className="text-[13px] text-muted">Nenhum atendimento registrado.</p> : (
            <ul className="divide-y divide-border">{inter.data!.map((i) => (
              <li key={i.id} className="py-2 text-[13px]"><div className="flex items-center gap-2"><span className="tabular text-muted">{formatDateTime(i.occurred_at)}</span>
                <Badge variant="outline">{INTERACTION_CHANNELS[i.channel]}</Badge><span>{INTERACTION_KINDS[i.kind]}</span>{i.outcome && <Badge variant={i.outcome === "comprou" ? "success" : "outline"}>{INTERACTION_OUTCOMES[i.outcome]}</Badge>}
                <span className="ml-auto text-[12px] text-muted">{one<{ name: string }>(i.sellers)?.name}</span></div>
                <p className="mt-0.5 whitespace-pre-wrap text-muted">{i.summary}</p></li>))}</ul>)}</CardContent></Card>
      </div>

      <div className="grid gap-3 lg:grid-cols-[1fr_380px]">
        <Card><CardHeader><CardTitle>Compras</CardTitle></CardHeader>
          <CardContent className="pt-2">{!canSales ? <p className="text-[13px] text-muted">Sem acesso a vendas.</p> : (sales.data ?? []).length === 0 ? <p className="text-[13px] text-muted">Nenhuma compra vinculada a este cliente.</p> : (
            <ul className="divide-y divide-border">{(sales.data as { id: string; sold_at: string; status: string; total: number; payment_method: string; sales_channels: unknown; sale_items: { description: string; size: string | null; quantity: number; brands: unknown }[] }[]).map((v) => (
              <li key={v.id} className="py-2 text-[13px]"><div className="flex items-center gap-2"><Link href={`/comercial/vendas/${v.id}`} className="tabular hover:underline">{formatDate(v.sold_at)}</Link>
                <span className="text-muted">{one<{ name: string }>(v.sales_channels)?.name} · {PM[v.payment_method] ?? v.payment_method}</span>
                {v.status === "cancelada" && <Badge variant="danger">cancelada</Badge>}<span className="ml-auto tabular font-medium">{formatBRL(v.total)}</span></div>
                <p className="text-[12px] text-muted">{v.sale_items.map((it) => `${it.quantity}× ${it.description}${it.size ? ` (${it.size})` : ""}${one<{ name: string }>(it.brands)?.name ? ` · ${one<{ name: string }>(it.brands)!.name}` : ""}`).join("; ")}</p></li>))}</ul>)}</CardContent></Card>
        {canLoyalty && <Card><CardHeader><div><CardTitle>Fidelidade</CardTitle><CardDescription>Saldo válido e movimentos.</CardDescription></div>
          {b && perms.create && !anonymized && (toNumber(b.cashback) > 0 || b.pontos > 0 || (coupons.data ?? []).length > 0) && <RedeemButton customerId={id} coupons={coupons.data ?? []} balance={{ pontos: b.pontos, cashback: toNumber(b.cashback) }} />}</CardHeader>
          <CardContent className="pt-2 text-[13px]">
            {b && <div className="mb-2 grid grid-cols-2 gap-2"><div className="rounded-md bg-surface-2 p-2"><p className="text-[11px] text-muted">Pontos</p><p className="text-lg font-semibold tabular">{b.pontos}</p>{b.pontos_a_vencer_30d > 0 && <p className="text-[11px] text-warning">{b.pontos_a_vencer_30d} vencem em 30 dias</p>}</div>
              <div className="rounded-md bg-surface-2 p-2"><p className="text-[11px] text-muted">Cashback</p><p className="text-lg font-semibold tabular">{formatBRL(b.cashback)}</p>{toNumber(b.cashback_a_vencer_30d) > 0 && <p className="text-[11px] text-warning">{formatBRL(b.cashback_a_vencer_30d)} vencem em 30 dias</p>}</div></div>}
            {(ledger.data ?? []).length === 0 ? <p className="text-muted">Nenhum movimento.</p> : (
              <ul className="divide-y divide-border">{ledger.data!.map((l) => <li key={l.id} className="flex items-center justify-between py-1.5 text-[12px]"><span>{formatDate(l.created_at)} · {l.kind.replace("_", " ")}{l.notes ? ` · ${l.notes}` : ""}</span>
                <span className="tabular">{l.points ? `${l.points > 0 ? "+" : ""}${l.points} pts` : ""} {toNumber(l.amount) ? formatBRL(l.amount) : ""}</span></li>)}</ul>)}
          </CardContent></Card>}
      </div>
    </div>
  );
}
