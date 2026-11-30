import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatDateTime, todayISO } from "@/lib/format";
import { RESERVATION_REASONS } from "@/lib/stock";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ReservationButtons } from "@/modules/estoque/ui/product-actions";

export const metadata: Metadata = { title: "Reservas" };

export default async function ReservationsPage() {
  const s = await getSession();
  const supabase = await createClient();
  const today = todayISO();
  const [act, closed, units] = await Promise.all([
    supabase.from("stock_reservations").select("id, product_id, unit_id, quantity, reason, notes, expires_on, created_at, products(name, sku, size), customers(name)").eq("org_id", s.org.id).eq("status", "ativa").order("expires_on").limit(300),
    supabase.from("stock_reservations").select("id, product_id, quantity, status, closed_at, products(name, size)").eq("org_id", s.org.id).neq("status", "ativa").order("closed_at", { ascending: false }).limit(30),
    supabase.from("units").select("id, name").eq("org_id", s.org.id),
  ]);
  const one = <T,>(x: unknown) => (Array.isArray(x) ? x[0] : x) as T | null;
  const unit = (id: string) => units.data?.find((u) => u.id === id)?.name ?? "—";
  return (
    <div className="grid gap-3">
      <Card><CardHeader><div><CardTitle>Reservas ativas ({(act.data ?? []).length})</CardTitle><CardDescription>Peças separadas para cliente, pedido do site, condicional ou vitrine. Reduzem o disponível até a validade; vencidas deixam de bloquear. Para reservar, abra o produto.</CardDescription></div></CardHeader>
        <CardContent className="pt-2">{(act.data ?? []).length === 0 ? <p className="text-[13px] text-muted">Nenhuma reserva ativa.</p> : (
          <ul className="divide-y divide-border">{act.data!.map((r) => { const p = one<{ name: string; sku: string | null; size: string | null }>(r.products); const late = r.expires_on < today; return (
            <li key={r.id} className="flex flex-wrap items-center gap-3 py-2 text-[13px]">
              <div className="min-w-60 flex-1"><Link href={`/estoque/produtos/${r.product_id}`} className="font-medium hover:underline">{p?.name}</Link> <span className="text-muted">{[p?.size && `tam. ${p.size}`, p?.sku].filter(Boolean).join(" · ")}</span>
                <span className="block text-[12px] text-muted">{r.quantity} un. · {unit(r.unit_id)} · {RESERVATION_REASONS[r.reason]}{one<{ name: string }>(r.customers)?.name ? ` · ${one<{ name: string }>(r.customers)!.name}` : ""}{r.notes ? ` · ${r.notes}` : ""} · criada {formatDateTime(r.created_at)}</span></div>
              <Badge variant={late ? "danger" : "outline"}>{late ? "vencida" : "até"} {formatDate(r.expires_on)}</Badge>
              {can(s.permissions, "estoque", "create") && <ReservationButtons id={r.id} />}</li>); })}</ul>)}</CardContent></Card>
      {(closed.data ?? []).length > 0 && <Card><CardHeader><CardTitle>Encerradas recentemente</CardTitle></CardHeader>
        <CardContent className="pt-2"><ul className="divide-y divide-border">{closed.data!.map((r) => { const p = one<{ name: string; size: string | null }>(r.products); return (
          <li key={r.id} className="flex items-center justify-between py-1.5 text-[13px]"><span>{p?.name}{p?.size ? ` (${p.size})` : ""} · {r.quantity} un.</span>
            <span className="text-[12px] text-muted">{r.status === "convertida" ? "vendida" : "cancelada"} {r.closed_at ? formatDateTime(r.closed_at) : ""}</span></li>); })}</ul></CardContent></Card>}
    </div>
  );
}
