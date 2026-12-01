import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, formatDateTime, isoHoursAgo } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { IdAction, SyncButton } from "@/modules/ecommerce/ui/controls";

export const metadata: Metadata = { title: "Carrinhos abandonados" };

export default async function CartsPage() {
  const s = await getSession();
  const supabase = await createClient();
  const [carts, settings, conn] = await Promise.all([
    supabase.from("ecommerce_carts").select("id, session_id, customer_name, customer_email, items_count, value, first_seen_at, last_seen_at, converted_order_id, contacted_at").eq("org_id", s.org.id).order("last_seen_at", { ascending: false }).limit(300),
    supabase.from("ecommerce_settings").select("cart_abandon_hours").eq("org_id", s.org.id).maybeSingle(), supabase.from("ecommerce_connections").select("status").eq("org_id", s.org.id).maybeSingle()]);
  const hours = settings.data?.cart_abandon_hours ?? 24, limit = Date.parse(isoHoursAgo(hours));
  const rows = (carts.data ?? []).map((c) => ({ ...c, st: c.converted_order_id ? "convertido" : Date.parse(c.last_seen_at) < limit ? "abandonado" : "aberto" }));
  const ab = rows.filter((r) => r.st === "abandonado"), conv = rows.filter((r) => r.st === "convertido");
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
        <span><b>{ab.length}</b> abandonado(s) · <b>{conv.length}</b> convertido(s){ab.length + conv.length ? ` · taxa de abandono ${Math.round((100 * ab.length) / (ab.length + conv.length))}%` : ""} · abandonado = sem pedido após {hours}h</span>
        {can(s.permissions, "ecommerce.integracoes", "edit") && <SyncButton kind="carrinhos" label="Sincronizar carrinhos" disabled={conn.data?.status !== "conectado"} />}
      </div>
      {rows.length === 0 ? <EmptyState title="Nenhum carrinho" description="Os carrinhos vêm da Tray depois de conectar a loja." /> : (
        <Card><CardContent className="overflow-x-auto p-0"><table className="w-full text-[13px]"><thead className="border-b border-border text-left text-[12px] text-muted"><tr>
          <th className="px-3 py-2">Sessão</th><th className="px-3 py-2">Cliente</th><th className="px-3 py-2">Itens</th><th className="px-3 py-2">Valor</th><th className="px-3 py-2">Visto pela última vez</th><th className="px-3 py-2">Situação</th><th /></tr></thead>
          <tbody className="divide-y divide-border">{rows.map((c) => <tr key={c.id}><td className="px-3 py-2 text-[11px] text-muted">{c.session_id.slice(0, 12)}…</td>
            <td className="px-3 py-2">{c.customer_name ?? <span className="text-muted">não identificado</span>}{c.customer_email && <span className="block text-[11px] text-muted">{c.customer_email}</span>}</td>
            <td className="px-3 py-2 tabular">{c.items_count ?? "—"}</td><td className="px-3 py-2 tabular">{c.value !== null ? formatBRL(c.value) : "—"}</td><td className="px-3 py-2 text-[12px]">{formatDateTime(c.last_seen_at)}</td>
            <td className="px-3 py-2"><Badge variant={c.st === "convertido" ? "success" : c.st === "abandonado" ? "warning" : "outline"}>{c.st}</Badge>{c.contacted_at && <span className="block text-[11px] text-muted">contato em {formatDateTime(c.contacted_at)}</span>}</td>
            <td className="px-3 py-2 text-right">{c.st === "abandonado" && !c.contacted_at && can(s.permissions, "ecommerce", "edit") && <IdAction action="cartContacted" id={c.id} label="Registrar contato" variant="ghost" />}</td></tr>)}</tbody></table></CardContent></Card>)}
      <p className="text-[11px] text-muted">Limitação da API da Tray: a listagem de carrinhos devolve só o identificador da sessão, sem cliente, itens ou valor. Por isso o painel mede a taxa de abandono (carrinhos que não viraram pedido), mas a recuperação com mensagem personalizada depende do recurso de carrinho abandonado da própria Tray ou de um aplicativo da loja. Contato com cliente só com consentimento (CRM).</p>
    </div>
  );
}
