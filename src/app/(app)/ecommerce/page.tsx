import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, formatDateTime, isoHoursAgo, todayISO } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { contentIssues, loadConnection, loadListings } from "@/modules/ecommerce/queries";
import { STATUS_GROUP_LABEL } from "@/modules/ecommerce/nav";
import { DailyBars, EcomKpis, type Dash } from "@/modules/ecommerce/ui/kpis";

export const metadata: Metadata = { title: "E-commerce" };

export default async function EcomPanel() {
  const s = await getSession();
  const supabase = await createClient();
  const today = todayISO(), from = today.slice(0, 8) + "01";
  const [{ data, error }, { conn }, listings, toShip, carts, recent] = await Promise.all([
    supabase.rpc("get_ecommerce_dashboard", { p_org: s.org.id, p_from: from, p_to: today }), loadConnection(s.org.id), loadListings(s.org.id),
    supabase.from("ecommerce_orders").select("id", { count: "exact", head: true }).eq("org_id", s.org.id).eq("status_group", "pago").is("tracking_code", null),
    supabase.from("ecommerce_carts").select("id, last_seen_at, converted_order_id, contacted_at").eq("org_id", s.org.id).is("converted_order_id", null).is("contacted_at", null).lt("last_seen_at", isoHoursAgo(24)).limit(500),
    supabase.from("ecommerce_orders").select("id, external_id, customer_name, total, status, status_group, ordered_at").eq("org_id", s.org.id).order("ordered_at", { ascending: false }).limit(8)]);
  if (error) return <EmptyState title="Não foi possível carregar os indicadores" description={error.message} />;
  const d = data as Dash;
  const incomplete = listings.filter((l) => contentIssues(l).length > 0).length;
  const connected = conn?.status === "conectado";
  return (
    <div className="grid gap-3">
      {!connected && <Card className="border-warning/40"><CardContent className="flex flex-wrap items-center justify-between gap-2 py-3 text-[13px]">
        <span><b>Loja virtual ainda não conectada.</b> {conn?.status === "expirado" ? "O acesso expirou." : "Pedidos, carrinhos e estoque só sincronizam depois de conectar a Tray."} Enquanto isso, prepare anúncios, fotos, descrições, SEO, categorias e cupons aqui.</span>
        <Link href="/ecommerce/integracoes" className="underline">Ver como conectar</Link></CardContent></Card>}
      <div className="flex items-center justify-between"><h2 className="text-[13px] font-semibold">Este mês ({from.split("-").reverse().join("/")} a hoje)</h2><Link href="/ecommerce/relatorios" className="text-[12px] underline">relatórios</Link></div>
      <EcomKpis d={d} />
      <div className="grid gap-3 lg:grid-cols-3">
        <Card className="lg:col-span-2"><CardHeader><CardTitle>Faturamento por dia</CardTitle></CardHeader><CardContent className="pt-2"><DailyBars rows={d.por_dia} from={from} to={today} /></CardContent></Card>
        <Card><CardHeader><CardTitle>Pendências</CardTitle></CardHeader>
          <CardContent className="grid gap-1.5 pt-2 text-[13px]">
            <Link href="/ecommerce/envios" className={`flex justify-between hover:underline ${toShip.count ? "text-warning" : ""}`}><span>Pedidos pagos sem rastreio</span><span className="tabular">{toShip.count ?? 0}</span></Link>
            <Link href="/ecommerce/carrinhos" className="flex justify-between hover:underline"><span>Carrinhos abandonados sem contato</span><span className="tabular">{(carts.data ?? []).length}</span></Link>
            <Link href="/ecommerce/descricoes" className="flex justify-between hover:underline"><span>Anúncios com conteúdo incompleto</span><span className="tabular">{incomplete}</span></Link>
            <Link href="/ecommerce/integracoes" className="flex justify-between hover:underline"><span>Última sincronização de pedidos</span><span className="text-[12px] text-muted">{conn?.last_order_sync_at ? formatDateTime(conn.last_order_sync_at) : "nunca"}</span></Link>
          </CardContent></Card>
      </div>
      <Card><CardHeader><CardTitle>Últimos pedidos</CardTitle><Link href="/ecommerce/pedidos" className="text-[12px] underline">todos</Link></CardHeader>
        <CardContent className="pt-0">{(recent.data ?? []).length === 0 ? <p className="text-[13px] text-muted">Nenhum pedido sincronizado.</p> : (
          <ul className="divide-y divide-border">{(recent.data ?? []).map((o) => <li key={o.id} className="flex items-center justify-between gap-2 py-1.5 text-[13px]">
            <Link href={`/ecommerce/pedidos/${o.id}`} className="hover:underline">#{o.external_id} · {o.customer_name ?? "Cliente"}</Link>
            <span className="flex items-center gap-2"><span className="text-[12px] text-muted">{formatDateTime(o.ordered_at)}</span><Badge variant={o.status_group === "cancelado" ? "danger" : o.status_group === "aguardando" ? "warning" : "success"}>{STATUS_GROUP_LABEL[o.status_group]}</Badge><span className="tabular">{formatBRL(o.total)}</span></span></li>)}</ul>)}</CardContent></Card>
    </div>
  );
}
