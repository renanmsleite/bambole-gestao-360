import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, formatDateTime, todayISO } from "@/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Dash } from "@/modules/ecommerce/ui/kpis";

export const metadata: Metadata = { title: "Pagamentos" };

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<{ de?: string; ate?: string }> }) {
  const sp = await searchParams;
  const s = await getSession();
  const supabase = await createClient();
  const today = todayISO(), from = /^\d{4}-\d{2}-\d{2}$/.test(sp.de ?? "") ? sp.de! : today.slice(0, 8) + "01", to = /^\d{4}-\d{2}-\d{2}$/.test(sp.ate ?? "") ? sp.ate! : today;
  const [{ data }, waiting, settings] = await Promise.all([supabase.rpc("get_ecommerce_dashboard", { p_org: s.org.id, p_from: from, p_to: to }),
    supabase.from("ecommerce_orders").select("id, external_id, customer_name, total, payment_method, ordered_at").eq("org_id", s.org.id).eq("status_group", "aguardando").order("ordered_at", { ascending: false }).limit(50),
    supabase.from("ecommerce_settings").select("payment_fees").eq("org_id", s.org.id).maybeSingle()]);
  const d = data as Dash | null;
  const fees = Object.entries((settings.data?.payment_fees ?? {}) as Record<string, number>);
  return (
    <div className="grid gap-3">
      <form className="flex flex-wrap items-end gap-2 text-[12px]"><label className="grid gap-0.5">De<input type="date" name="de" defaultValue={from} className="h-8 rounded-md border border-border bg-surface px-2" /></label>
        <label className="grid gap-0.5">Até<input type="date" name="ate" defaultValue={to} className="h-8 rounded-md border border-border bg-surface px-2" /></label><button className="h-8 rounded-md border border-border px-3">Aplicar</button></form>
      <div className="grid gap-3 lg:grid-cols-3">
        <Card className="lg:col-span-2"><CardHeader><CardTitle>Por forma de pagamento (pedidos pagos)</CardTitle></CardHeader>
          <CardContent className="overflow-x-auto pt-0">{!d || d.por_pagamento.length === 0 ? <p className="text-[13px] text-muted">Sem pedidos pagos no período.</p> : (
            <table className="w-full text-[13px]"><thead className="text-left text-[12px] text-muted"><tr><th className="py-1">Forma</th><th className="text-right">Pedidos</th><th className="text-right">Valor</th><th className="text-right">Taxas estimadas</th><th className="text-right">Líquido</th></tr></thead>
              <tbody className="divide-y divide-border">{d.por_pagamento.map((p) => <tr key={p.metodo}><td className="py-1.5">{p.metodo}</td><td className="text-right tabular">{p.pedidos}</td><td className="text-right tabular">{formatBRL(p.valor)}</td>
                <td className="text-right tabular">{p.taxas !== null ? formatBRL(p.taxas) : <span className="text-warning">sem taxa configurada</span>}</td><td className="text-right tabular">{formatBRL(Number(p.valor) - Number(p.taxas ?? 0))}</td></tr>)}</tbody></table>)}</CardContent></Card>
        <Card><CardHeader><CardTitle>Taxas configuradas</CardTitle><Link href="/ecommerce/integracoes" className="text-[12px] underline">editar</Link></CardHeader>
          <CardContent className="grid gap-1 pt-0 text-[13px]">{fees.length === 0 ? <p className="text-muted">Nenhuma. Cadastre a taxa de cada forma de pagamento (ex.: “Pix = 0,99”) com o nome exato que aparece nos pedidos.</p> : fees.map(([k, v]) => <div key={k} className="flex justify-between"><span>{k}</span><span className="tabular">{String(v).replace(".", ",")}%</span></div>)}</CardContent></Card>
      </div>
      <Card><CardHeader><CardTitle>Aguardando pagamento ({(waiting.data ?? []).length})</CardTitle></CardHeader>
        <CardContent className="pt-0">{(waiting.data ?? []).length === 0 ? <p className="text-[13px] text-muted">Nenhum pedido aguardando pagamento.</p> : (
          <ul className="divide-y divide-border">{(waiting.data ?? []).map((o) => <li key={o.id} className="flex justify-between gap-2 py-1.5 text-[13px]"><Link href={`/ecommerce/pedidos/${o.id}`} className="hover:underline">#{o.external_id} · {o.customer_name ?? "Cliente"}</Link>
            <span className="text-[12px] text-muted">{o.payment_method ?? "—"} · {formatDateTime(o.ordered_at)} · <span className="tabular text-foreground">{formatBRL(o.total)}</span></span></li>)}</ul>)}</CardContent></Card>
      <p className="text-[11px] text-muted">A confirmação do pagamento é feita pela Tray e pelo intermediador (o pedido muda de status). Taxas são estimativas a partir do percentual cadastrado; o valor exato está no extrato do intermediador. Receber no Financeiro: lance pelo extrato ou pela conciliação.</p>
    </div>
  );
}
