import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, formatDate, formatDateTime, toNumber } from "@/lib/format";
import { contributionPct, maxDiscountPct, MOVEMENT_REASONS, RESERVATION_REASONS, sizeRank } from "@/lib/stock";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Kpi } from "@/modules/central/kpi";
import { loadMetrics, loadStockOptions } from "@/modules/estoque/queries";
import { LevelButton, ProductActions, ReservationButtons } from "@/modules/estoque/ui/product-actions";

export const metadata: Metadata = { title: "Produto" };

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await getSession();
  const supabase = await createClient();
  const { data: p } = await supabase.from("products").select("*, brands(name), suppliers(name), collections(name)").eq("id", id).eq("org_id", s.org.id).maybeSingle();
  if (!p) notFound();
  const costs = can(s.permissions, "estoque.custos");
  const [levels, moves, res, refs, photos, siblings, metrics, options, vc, org] = await Promise.all([
    supabase.from("v_stock_availability").select("unit_id, quantity, reserved, available, min_qty, location").eq("product_id", id),
    supabase.from("stock_movements").select("id, created_at, unit_id, quantity, reason, ref_type, ref_id, unit_cost, balance_after, notes, created_by").eq("product_id", id).order("created_at", { ascending: false }).limit(150),
    supabase.from("stock_reservations").select("id, unit_id, quantity, reason, notes, expires_on, status, created_at, customers(name)").eq("product_id", id).order("created_at", { ascending: false }).limit(30),
    supabase.from("product_external_refs").select("source, external_id").eq("product_id", id),
    supabase.from("attachments").select("id, storage_path, mime_type, file_name, category").eq("entity_type", "product").eq("entity_id", id).order("created_at"),
    p.model_code ? supabase.from("products").select("id, size, color, sku").eq("org_id", s.org.id).eq("model_code", p.model_code) : Promise.resolve({ data: [] as { id: string; size: string | null; color: string | null; sku: string | null }[] }),
    loadMetrics(s.org.id, null), loadStockOptions(s.org.id),
    supabase.rpc("stock_variable_cost_pct", { p_org: s.org.id }),
    supabase.from("organizations").select("marketing_min_margin_pct").eq("id", s.org.id).single(),
  ]);
  const m = metrics?.find((x) => x.product_id === id) ?? null;
  const unitName = (u: string) => options.units.find((x) => x.id === u)?.name ?? "Unidade";
  const users = [...new Set((moves.data ?? []).map((x) => x.created_by).filter(Boolean))] as string[];
  const { data: profs } = users.length ? await supabase.from("profiles").select("id, full_name, email").in("id", users) : { data: [] };
  const who = (u: string | null) => { const x = profs?.find((y) => y.id === u); return x ? x.full_name || x.email : u ? "—" : "sistema"; };
  const imgs = await Promise.all((photos.data ?? []).filter((f) => f.mime_type.startsWith("image/")).slice(0, 8).map(async (f) =>
    ({ ...f, url: (await supabase.storage.from("attachments").createSignedUrl(f.storage_path, 600)).data?.signedUrl ?? null })));
  const sib = (siblings.data ?? []).map((x) => ({ ...x, qty: metrics?.find((y) => y.product_id === x.id)?.qty ?? 0 })).sort((a, b) => sizeRank(a.size) - sizeRank(b.size));
  const vpct = (vc.data as { pct: number | null } | null)?.pct ?? null;
  const minM = toNumber(org.data?.marketing_min_margin_pct ?? 35);
  const price = p.sale_price === null ? null : toNumber(p.sale_price), cost = costs && p.cost_price !== null ? toNumber(p.cost_price) : null;
  const one = <T,>(x: unknown) => (Array.isArray(x) ? x[0] : x) as T | null;
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/estoque/produtos" className="text-[12px] text-muted hover:underline">← Produtos</Link>
          <h2 className="text-lg font-semibold">{p.name}{!p.active && <Badge variant="outline" className="ml-2">inativo</Badge>}</h2>
          <p className="text-[13px] text-muted">{[p.sku && `SKU ${p.sku}`, p.barcode && `EAN ${p.barcode}`, one<{ name: string }>(p.brands)?.name, p.size && `tam. ${p.size}`, p.color].filter(Boolean).join(" · ")}</p>
          <p className="text-[12px] text-subtle">{[one<{ name: string }>(p.suppliers)?.name && `Fornecedor: ${one<{ name: string }>(p.suppliers)!.name}`, one<{ name: string }>(p.collections)?.name && `Coleção: ${one<{ name: string }>(p.collections)!.name}`,
            p.category && [p.category, p.subcategory].filter(Boolean).join(" › "), p.first_entry_on && `Entrada: ${formatDate(p.first_entry_on)}`].filter(Boolean).join(" · ")}</p>
        </div>
        <ProductActions product={{ ...p, id, active: p.active }} options={options} orgId={s.org.id} perms={{ edit: can(s.permissions, "estoque", "edit"), create: can(s.permissions, "estoque", "create"), costs }} />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        <Kpi label="Estoque" value={String(m?.qty ?? 0)} hint={`${m?.reserved ?? 0} reservadas · ${m?.available ?? 0} disponíveis`} tone={(m?.qty ?? 0) < 0 ? "danger" : undefined} />
        <Kpi label="Preço" value={price === null ? "—" : formatBRL(price)} hint={p.promo_price !== null ? `promocional ${formatBRL(p.promo_price)}${p.promo_until ? ` até ${formatDate(p.promo_until)}` : ""}` : undefined} />
        {costs && <Kpi label="Custo médio" value={cost === null ? "—" : formatBRL(cost)} hint={cost !== null && price ? `markup ${(price / cost).toFixed(2).replace(".", ",")}×` : undefined} />}
        {costs && <Kpi label="Margem de contribuição" value={contributionPct(cost, price, vpct) === null ? "—" : `${String(contributionPct(cost, price, vpct)).replace(".", ",")}%`}
          hint={vpct === null ? "informe custos variáveis em Regras" : `desconto máx. ${String(maxDiscountPct(cost, price, vpct, minM) ?? "—").replace(".", ",")}% p/ manter ${minM}%`} />}
        <Kpi label="Vendas" value={`${m?.sold_90 ?? 0} em 90d`} hint={`${m?.sold_30 ?? 0} em 30d · ${m?.sold_365 ?? 0} em 12m${m?.last_sale ? ` · última ${formatDate(m.last_sale)}` : ""}`} />
        <Kpi label="Cobertura / idade" value={m?.coverage_days ? `${m.coverage_days} dias` : "—"} hint={`${m?.age_days ?? "—"} dias desde a última entrada · curva ${m?.abc ?? "C"}${m?.sell_through !== null && m?.sell_through !== undefined ? ` · sell-through ${Math.round(m.sell_through * 100)}%` : ""}`} />
      </div>

      <div className="grid gap-3 lg:grid-cols-[1fr_360px]">
        <Card><CardHeader><CardTitle>Disponibilidade por unidade</CardTitle></CardHeader>
          <CardContent className="pt-2"><table className="w-full text-[13px]"><thead className="text-left text-[12px] text-muted"><tr><th className="py-1.5 font-medium">Unidade</th><th className="py-1.5 text-right font-medium">Saldo</th><th className="py-1.5 text-right font-medium">Reservado</th><th className="py-1.5 text-right font-medium">Disponível</th><th className="py-1.5 text-right font-medium">Mínimo</th><th className="py-1.5 pl-3 font-medium">Local</th><th /></tr></thead>
            <tbody className="divide-y divide-border">{options.units.map((u) => { const l = levels.data?.find((x) => x.unit_id === u.id); return (
              <tr key={u.id}><td className="py-2">{u.name}</td><td className="py-2 text-right tabular">{l?.quantity ?? 0}</td><td className="py-2 text-right tabular">{l?.reserved ?? 0}</td>
                <td className={`py-2 text-right tabular ${l && l.min_qty > 0 && l.available <= l.min_qty ? "text-warning" : ""}`}>{l?.available ?? 0}</td><td className="py-2 text-right tabular">{l?.min_qty ?? 0}</td>
                <td className="py-2 pl-3 text-muted">{l?.location ?? "—"}</td><td className="py-2 text-right">{can(s.permissions, "estoque", "edit") && <LevelButton productId={id} unitId={u.id} unitName={u.name} min={l?.min_qty ?? 0} location={l?.location ?? null} />}</td></tr>); })}</tbody></table>
            {sib.length > 1 && <div className="mt-3"><p className="text-[12px] font-medium text-muted">Grade do modelo {p.model_code}</p><div className="mt-1 flex flex-wrap gap-1">{sib.map((x) =>
              <Link key={x.id} href={`/estoque/produtos/${x.id}`}><Badge variant={x.id === id ? "accent" : x.qty > 0 ? "outline" : "danger"}>{[x.size, x.color].filter(Boolean).join(" ") || x.sku}: {x.qty}</Badge></Link>)}</div></div>}
          </CardContent></Card>
        <Card><CardHeader><CardTitle>Fotos</CardTitle></CardHeader>
          <CardContent className="pt-2">{imgs.length === 0 ? <p className="text-[13px] text-muted">Nenhuma foto. Use o botão Fotos para enviar imagens reais do produto.</p> : (
            <div className="grid grid-cols-3 gap-2">{imgs.map((f) => f.url && <a key={f.id} href={f.url} target="_blank" rel="noopener noreferrer">
              {/* URL assinada e temporária do Storage: o otimizador do Next não se aplica */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={f.url} alt={f.file_name} className="aspect-square w-full rounded-md border border-border object-cover" /></a>)}</div>)}
            {p.description && <p className="mt-3 whitespace-pre-wrap text-[13px] text-muted">{p.description}</p>}
            {(refs.data ?? []).length > 0 && <p className="mt-3 text-[12px] text-muted">Códigos externos: {refs.data!.map((r) => `${r.source.toUpperCase()} ${r.external_id}`).join(" · ")}</p>}
          </CardContent></Card>
      </div>

      {(res.data ?? []).some((r) => r.status === "ativa") && <Card><CardHeader><CardTitle>Reservas ativas</CardTitle></CardHeader>
        <CardContent className="pt-2"><ul className="divide-y divide-border">{res.data!.filter((r) => r.status === "ativa").map((r) => <li key={r.id} className="flex items-center justify-between py-2 text-[13px]">
          <span>{r.quantity} un. · {unitName(r.unit_id)} · {RESERVATION_REASONS[r.reason]}{one<{ name: string }>(r.customers)?.name ? ` · ${one<{ name: string }>(r.customers)!.name}` : ""}{r.notes ? ` · ${r.notes}` : ""}
            <span className="block text-[11px] text-muted">até {formatDate(r.expires_on)}{r.expires_on < new Date().toISOString().slice(0, 10) ? " (vencida: não bloqueia mais)" : ""}</span></span>
          {can(s.permissions, "estoque", "create") && <ReservationButtons id={r.id} />}</li>)}</ul></CardContent></Card>}

      <Card><CardHeader><CardTitle>Histórico de movimentações</CardTitle></CardHeader>
        <CardContent className="pt-2">{(moves.data ?? []).length === 0 ? <p className="text-[13px] text-muted">Nenhuma movimentação.</p> : (
          <div className="overflow-x-auto"><table className="w-full text-[13px]"><thead className="text-left text-[12px] text-muted"><tr><th className="py-1.5 font-medium">Data</th><th className="py-1.5 font-medium">Tipo</th><th className="py-1.5 font-medium">Unidade</th>
            <th className="py-1.5 text-right font-medium">Qtd.</th><th className="py-1.5 text-right font-medium">Saldo</th>{costs && <th className="py-1.5 text-right font-medium">Custo un.</th>}<th className="py-1.5 pl-3 font-medium">Detalhe</th><th className="py-1.5 font-medium">Responsável</th></tr></thead>
            <tbody className="divide-y divide-border">{moves.data!.map((mv) => <tr key={mv.id}>
              <td className="py-1.5 tabular text-muted">{formatDateTime(mv.created_at)}</td><td className="py-1.5">{MOVEMENT_REASONS[mv.reason] ?? mv.reason}</td><td className="py-1.5">{unitName(mv.unit_id)}</td>
              <td className={`py-1.5 text-right tabular ${mv.quantity > 0 ? "text-success" : "text-danger"}`}>{mv.quantity > 0 ? "+" : ""}{mv.quantity}</td><td className="py-1.5 text-right tabular">{mv.balance_after ?? "—"}</td>
              {costs && <td className="py-1.5 text-right tabular">{mv.unit_cost === null ? "—" : formatBRL(mv.unit_cost)}</td>}
              <td className="py-1.5 pl-3 text-muted">{mv.ref_type === "sale_item" || mv.ref_type === "sale_return" ? <Link className="underline" href={mv.ref_type === "sale_item" ? "/comercial/vendas" : "/comercial/vendas"}>{mv.notes ?? "Comercial"}</Link> : mv.notes ?? mv.ref_type ?? "—"}</td>
              <td className="py-1.5 text-muted">{who(mv.created_by)}</td></tr>)}</tbody></table></div>)}</CardContent></Card>
    </div>
  );
}
