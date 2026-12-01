import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, formatDate, todayISO } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { EcomFormButton, type EcomField } from "@/modules/ecommerce/ui/form";
import { DeleteButton, IdAction, SyncButton } from "@/modules/ecommerce/ui/controls";

export const metadata: Metadata = { title: "Cupons" };
type C = { id: string; code: string; description: string | null; kind: string; value: number; min_order_value: number | null; starts_on: string | null; ends_on: string | null; usage_limit: number | null; active: boolean; tray_coupon_id: string | null; campaign_id: string | null };

export default async function CouponsPage() {
  const s = await getSession();
  const supabase = await createClient();
  const [coupons, uses, camps, conn] = await Promise.all([
    supabase.from("ecommerce_coupons").select("id, code, description, kind, value, min_order_value, starts_on, ends_on, usage_limit, active, tray_coupon_id, campaign_id").eq("org_id", s.org.id).order("created_at", { ascending: false }),
    supabase.from("ecommerce_orders").select("coupon_code, total, discount, status_group").eq("org_id", s.org.id).not("coupon_code", "is", null),
    supabase.from("campaigns").select("id, name").eq("org_id", s.org.id).order("starts_on", { ascending: false }).limit(50),
    supabase.from("ecommerce_connections").select("status").eq("org_id", s.org.id).maybeSingle()]);
  const P = s.permissions, edit = can(P, "ecommerce", "edit"), integ = can(P, "ecommerce.integracoes", "edit"), today = todayISO();
  const stats = new Map<string, { n: number; rev: number; disc: number }>();
  for (const u of uses.data ?? []) if (["pago", "enviado"].includes(u.status_group)) { const k = u.coupon_code!; const v = stats.get(k) ?? { n: 0, rev: 0, disc: 0 }; v.n++; v.rev += Number(u.total); v.disc += Number(u.discount); stats.set(k, v); }
  const fields: EcomField[] = [
    { name: "code", label: "Código", placeholder: "NATAL10" }, { name: "kind", label: "Tipo", type: "select", options: [["percentual", "Percentual (%)"], ["valor", "Valor (R$)"], ["frete_gratis", "Frete grátis"]] },
    { name: "value", label: "Valor do desconto", type: "money", hint: "% ou R$, conforme o tipo. Frete grátis: 0." }, { name: "min_order_value", label: "Pedido mínimo (R$)", type: "money" },
    { name: "starts_on", label: "Início", type: "date" }, { name: "ends_on", label: "Fim", type: "date" }, { name: "usage_limit", label: "Limite de usos", type: "number" },
    { name: "campaign_id", label: "Campanha", type: "select", allowEmpty: true, options: (camps.data ?? []).map((c) => [c.id, c.name]) }, { name: "active", label: "Ativo", type: "checkbox" },
    { name: "description", label: "Descrição interna", span: 2 },
  ];
  const rows = (coupons.data ?? []) as C[];
  return (
    <div className="grid gap-3">
      <div className="flex justify-end gap-2">{integ && <SyncButton kind="cupons" label="Importar da Tray" disabled={conn.data?.status !== "conectado"} />}
        {edit && <EcomFormButton action="coupon" title="Novo cupom" fields={fields} defaults={{ kind: "percentual", active: true }} trigger={<Button size="sm">Novo cupom</Button>} />}</div>
      {rows.length === 0 ? <EmptyState title="Nenhum cupom" description="Crie cupons aqui e publique na Tray, ou importe os que já existem na loja." /> : (
        <Card><CardContent className="overflow-x-auto p-0"><table className="w-full text-[13px]"><thead className="border-b border-border text-left text-[12px] text-muted"><tr>
          <th className="px-3 py-2">Cupom</th><th className="px-3 py-2">Desconto</th><th className="px-3 py-2">Validade</th><th className="px-3 py-2">Usos (pagos)</th><th className="px-3 py-2">Receita</th><th className="px-3 py-2">Tray</th><th /></tr></thead>
          <tbody className="divide-y divide-border">{rows.map((c) => { const st = stats.get(c.code); const expired = c.ends_on && c.ends_on < today; return (
            <tr key={c.id} className={c.active && !expired ? "" : "opacity-60"}><td className="px-3 py-2 font-medium">{c.code}{c.description && <span className="block text-[11px] font-normal text-muted">{c.description}</span>}</td>
              <td className="px-3 py-2">{c.kind === "percentual" ? `${Number(c.value).toLocaleString("pt-BR")}%` : c.kind === "valor" ? formatBRL(c.value) : "Frete grátis"}{c.min_order_value ? <span className="block text-[11px] text-muted">mín. {formatBRL(c.min_order_value)}</span> : null}</td>
              <td className="px-3 py-2 text-[12px]">{c.starts_on ? formatDate(c.starts_on) : "—"} a {c.ends_on ? formatDate(c.ends_on) : "—"}{expired && <Badge variant="outline" className="ml-1">vencido</Badge>}</td>
              <td className="px-3 py-2 tabular">{st?.n ?? 0}{c.usage_limit ? ` / ${c.usage_limit}` : ""}</td><td className="px-3 py-2 tabular">{st ? formatBRL(st.rev) : "—"}{st?.disc ? <span className="block text-[11px] text-muted">−{formatBRL(st.disc)} desc.</span> : null}</td>
              <td className="px-3 py-2 text-[12px]">{c.tray_coupon_id ? `#${c.tray_coupon_id}` : <span className="text-muted">não publicado</span>}</td>
              <td className="px-3 py-2 text-right">{integ && conn.data?.status === "conectado" && <IdAction action="publishCoupon" id={c.id} label={c.tray_coupon_id ? "Atualizar na Tray" : "Publicar na Tray"} variant="ghost" />}
                {edit && <EcomFormButton action="coupon" title="Editar cupom" fields={fields} row={c as unknown as Record<string, unknown> & { id: string }} trigger={<Button size="sm" variant="ghost">Editar</Button>} />}
                {can(P, "ecommerce", "delete") && <DeleteButton kind="coupon" id={c.id} what={`o cupom ${c.code}`} />}</td></tr>); })}</tbody></table></CardContent></Card>)}
      <p className="text-[11px] text-muted">Usos e receita contam pedidos pagos com o código do cupom. Restrições por produto, categoria ou cliente continuam no painel da Tray.</p>
    </div>
  );
}
