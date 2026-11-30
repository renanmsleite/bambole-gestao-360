import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, formatDate } from "@/lib/format";
import { TASK_KINDS } from "@/lib/crm";
import { STAGE_LABEL, formatPhone } from "@/lib/whatsapp";
import { waConfig } from "@/lib/whatsapp/cloud";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { loadAgents } from "@/modules/whatsapp/queries";
import { Conversation, StageBadge } from "@/modules/whatsapp/ui/conversation";
import { AssignControl, CloseButton, LabelsControl, OpportunityForm, SaleLink, StageControl } from "@/modules/whatsapp/ui/side-panel";

export const metadata: Metadata = { title: "Atendimento" };

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await getSession();
  const supabase = await createClient();
  const { data: c } = await supabase.from("wa_conversations").select("*").eq("id", id).eq("org_id", s.org.id).maybeSingle();
  if (!c) notFound();
  if (c.unread > 0) await supabase.from("wa_conversations").update({ unread: 0 }).eq("id", id);
  const canSales = can(s.permissions, "comercial") || can(s.permissions, "vendas");
  const [msgs, notes, labels, applied, quick, tpls, agents, cust, consent, tasks, sales, prods, chosen] = await Promise.all([
    supabase.from("wa_messages").select("id, direction, source, kind, body, status, error, sent_at").eq("conversation_id", id).order("sent_at").limit(500),
    supabase.from("wa_notes").select("id, body, created_at, created_by").eq("conversation_id", id).order("created_at"),
    supabase.from("wa_labels").select("id, name").eq("org_id", s.org.id).order("name"),
    supabase.from("wa_conversation_labels").select("label_id").eq("conversation_id", id),
    supabase.from("wa_quick_replies").select("id, shortcut, title, body").eq("org_id", s.org.id).order("shortcut"),
    supabase.from("wa_templates").select("id, name, category, body, status").eq("org_id", s.org.id).eq("status", "aprovado").order("name"),
    loadAgents(s.org.id),
    c.customer_id && can(s.permissions, "crm") ? supabase.from("customers").select("id, name, phone, city, usual_sizes, preferred_brand_ids, anonymized_at").eq("id", c.customer_id).single() : Promise.resolve({ data: null }),
    c.customer_id ? supabase.from("customer_consents").select("granted").eq("customer_id", c.customer_id).eq("channel", "whatsapp").eq("purpose", "marketing").order("recorded_at", { ascending: false }).limit(1) : Promise.resolve({ data: [] }),
    c.customer_id && can(s.permissions, "crm") ? supabase.from("crm_tasks").select("id, kind, due_date, reason").eq("customer_id", c.customer_id).eq("status", "pendente").order("due_date").limit(5) : Promise.resolve({ data: [] }),
    c.customer_id && canSales ? supabase.from("sales").select("id, sold_at, total, status, sale_items(description, size, quantity)").eq("customer_id", c.customer_id).order("sold_at", { ascending: false }).limit(10) : Promise.resolve({ data: [] }),
    can(s.permissions, "estoque") ? supabase.from("v_stock_availability").select("available, products!inner(id, name, size, color, sale_price, promo_price, promo_until, brand_id, active)").eq("org_id", s.org.id).gt("available", 0).limit(600) : Promise.resolve({ data: [] }),
    (c.product_ids as string[]).length ? supabase.from("products").select("id, name, size").in("id", c.product_ids) : Promise.resolve({ data: [] }),
  ]);
  const authors = [...new Set((notes.data ?? []).map((n) => n.created_by).filter(Boolean))] as string[];
  const { data: profs } = authors.length ? await supabase.from("profiles").select("id, full_name, email").in("id", authors) : { data: [] };
  const timeline = [
    ...(msgs.data ?? []).map((m) => ({ id: m.id, type: "msg" as const, direction: m.direction as "in" | "out", source: m.source, kind: m.kind, body: m.body, status: m.status, error: m.error, at: m.sent_at })),
    ...(notes.data ?? []).map((n) => ({ id: n.id, type: "note" as const, body: n.body, at: n.created_at, author: profs?.find((p) => p.id === n.created_by)?.full_name ?? "Equipe" })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  const today = new Date().toISOString().slice(0, 10);
  type P = { available: number; products: { id: string; name: string; size: string | null; color: string | null; sale_price: number | null; promo_price: number | null; promo_until: string | null; brand_id: string | null; active: boolean } };
  const sizes: string[] = cust.data?.usual_sizes ?? [], brands: string[] = cust.data?.preferred_brand_ids ?? [];
  const stock = ((prods.data ?? []) as unknown as P[]).filter((x) => x.products.active);
  const fit = stock.filter((x) => (!sizes.length || (x.products.size && sizes.includes(x.products.size))) && (!brands.length || (x.products.brand_id && brands.includes(x.products.brand_id))));
  const suggested = (fit.length ? fit : stock).slice(0, 10).map((x) => { const promo = x.products.promo_price !== null && (!x.products.promo_until || x.products.promo_until >= today);
    return { id: x.products.id, name: x.products.name, size: x.products.size, color: x.products.color, price: promo ? Number(x.products.promo_price) : x.products.sale_price === null ? null : Number(x.products.sale_price), available: x.available }; });
  const cfg = waConfig();
  const apiReady = cfg.ready && cfg.orgId === s.org.id;
  const consentNow = (consent.data as { granted: boolean }[] | null)?.[0]?.granted ?? null;
  const canEdit = can(s.permissions, "whatsapp", "edit");
  const name = cust.data && !cust.data.anonymized_at ? cust.data.name : c.contact_name ?? formatPhone(c.phone_digits);
  type Sale = { id: string; sold_at: string; total: number; status: string; sale_items: { description: string; size: string | null; quantity: number }[] };
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><Link href="/whatsapp/atendimentos" className="text-[12px] text-muted hover:underline">← Caixa de entrada</Link>
          <h2 className="flex items-center gap-2 text-lg font-semibold">{name} <StageBadge stage={c.stage} label={STAGE_LABEL[c.stage]!} />{c.status === "encerrado" && <Badge variant="outline">encerrado</Badge>}</h2>
          <p className="text-[13px] text-muted">{formatPhone(c.phone_digits)}{c.origin === "api" ? " · recebido pela API" : " · registrado manualmente"}{c.customer_id && can(s.permissions, "crm") ? <> · <Link href={`/clientes/${c.customer_id}`} className="underline">ficha do cliente</Link></> : " · contato não cadastrado"}</p></div>
        <CloseButton conv={c} canEdit={canEdit} />
      </div>
      <div className="grid gap-3 lg:grid-cols-[1fr_340px]">
        <Conversation conv={{ id, phone: c.phone_digits, name, last_inbound_at: c.last_inbound_at }} timeline={timeline} templates={tpls.data ?? []} quick={quick.data ?? []} suggested={suggested}
          apiReady={apiReady} aiEnabled={Boolean(process.env.ANTHROPIC_API_KEY)} canSend={can(s.permissions, "whatsapp", "create") && c.status === "aberto"} consent={consentNow} productIds={c.product_ids as string[]} />
        <div className="grid content-start gap-3">
          <Card><CardContent className="grid gap-3 pt-4">
            <StageControl conv={c} canEdit={canEdit} />
            <AssignControl conv={c} agents={agents} canEdit={canEdit && (can(s.permissions, "whatsapp.todos", "edit") || !c.assigned_user_id || c.assigned_user_id === s.user.id)} />
            <div><p className="mb-1 text-[12px] font-medium text-muted">Etiquetas</p><LabelsControl convId={id} all={labels.data ?? []} applied={(applied.data ?? []).map((x) => x.label_id)} canEdit={canEdit} /></div>
            <div className="text-[12px]">{consentNow === true ? <Badge variant="success">Aceita ofertas por WhatsApp</Badge> : consentNow === false ? <Badge variant="danger">Recusou ofertas por WhatsApp</Badge> : <Badge variant="outline">Sem consentimento para ofertas</Badge>}
              <p className="mt-1 text-muted">{consentNow === true ? "Pode receber novidades e campanhas." : "Responda ao que o cliente pediu; ofertas e campanhas exigem consentimento registrado na ficha."}</p></div>
          </CardContent></Card>
          <Card><CardHeader><CardTitle>Oportunidade</CardTitle></CardHeader><CardContent className="grid gap-3 pt-2">
            <OpportunityForm conv={c} canEdit={canEdit} />
            {(chosen.data ?? []).length > 0 && <p className="text-[12px] text-muted">Produtos apresentados: {chosen.data!.map((p) => `${p.name}${p.size ? ` (${p.size})` : ""}`).join(", ")}</p>}
            {canSales && <SaleLink convId={id} current={c.sale_id} sales={((sales.data ?? []) as Sale[]).filter((x) => x.status === "concluida").map((x) => ({ id: x.id, label: `${formatDate(x.sold_at)} · ${formatBRL(x.total)}` }))} />}
            {canSales && c.customer_id && <Link href={`/comercial/vendas/nova`} className="text-[12px] underline">Registrar venda no Comercial</Link>}
          </CardContent></Card>
          {c.customer_id && <Card><CardHeader><CardTitle>Histórico de compras</CardTitle></CardHeader><CardContent className="pt-2">
            {!canSales ? <p className="text-[12px] text-muted">Sem acesso a vendas.</p> : (sales.data ?? []).length === 0 ? <p className="text-[12px] text-muted">Nenhuma compra registrada.</p> : (
              <ul className="divide-y divide-border">{((sales.data ?? []) as Sale[]).map((v) => <li key={v.id} className="py-1.5 text-[12px]"><div className="flex justify-between"><span>{formatDate(v.sold_at)}{v.status === "cancelada" ? " · cancelada" : ""}</span><span className="tabular">{formatBRL(v.total)}</span></div>
                <p className="text-muted">{v.sale_items.map((i) => `${i.quantity}× ${i.description}${i.size ? ` (${i.size})` : ""}`).join("; ")}</p></li>)}</ul>)}
            {(tasks.data ?? []).length > 0 && <div className="mt-2 border-t border-border pt-2"><p className="text-[12px] font-medium">Pós-venda e relacionamento pendentes (CRM)</p>
              <ul className="text-[12px] text-muted">{(tasks.data as { id: string; kind: string; due_date: string; reason: string | null }[]).map((t) => <li key={t.id}>{formatDate(t.due_date)} · {TASK_KINDS[t.kind]}{t.reason ? ` · ${t.reason}` : ""}</li>)}</ul>
              <Link href="/clientes/fila" className="text-[12px] underline">Abrir fila do CRM</Link></div>}
          </CardContent></Card>}
        </div>
      </div>
    </div>
  );
}
