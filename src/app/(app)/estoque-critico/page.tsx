import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { formatBRL } from "@/lib/format";
import { EmptyState } from "@/components/ui/empty-state";
import { CockpitHeader, NO_DATA, NO_SOURCE, Panel, Stat, sourceText } from "@/modules/cockpit/blocks";
import { isEndingSoon, staleFullGrid } from "@/modules/cockpit/stock";
import { sourceStates } from "@/modules/cockpit/queries";
import { loadMetrics, type Metric } from "@/modules/estoque/queries";

export const metadata: Metadata = { title: "Estoque crítico" };
export const dynamic = "force-dynamic";

const variant = (m: Metric) => [m.size, m.color].filter(Boolean).join(" · ");
const br = (d: string) => d.split("-").reverse().join("/");

export default async function EstoqueCriticoPage() {
  const s = await getSession();
  if (!can(s.permissions, "estoque")) return <EmptyState title="Sem acesso ao estoque" description="Peça a um proprietário para liberar o módulo Estoque." />;
  const db = await createClient();
  const [metrics, { data: org }, src] = await Promise.all([
    loadMetrics(s.org.id, s.unitId),
    db.from("organizations").select("stale_stock_days").eq("id", s.org.id).single(),
    sourceStates(s.org.id),
  ]);
  if (!metrics) return <EmptyState title="Não foi possível ler o estoque" description="Tente de novo em instantes." />;
  const staleDays = org?.stale_stock_days ?? 60;
  const tray = src.erp?.connected ? { name: "ERP Tray", at: src.erp.lastSync } : src.ecommerce?.connected ? { name: "Tray", at: src.ecommerce.lastSync } : null;
  const source = tray ? sourceText(tray.name, tray.at) : metrics.length ? "Cadastro manual na Gestão" : undefined;
  const has = metrics.some((m) => m.qty > 0);
  const empty = has ? null : tray ? NO_DATA : NO_SOURCE;
  const ending = metrics.filter((m) => isEndingSoon(m)).sort((a, b) => (a.coverage_days ?? 999) - (b.coverage_days ?? 999) || b.sold_30 - a.sold_30);
  const stale = staleFullGrid(metrics.map((m) => ({ ...m, price: m.price === null ? null : Number(m.price), promo_price: m.promo_price === null ? null : Number(m.promo_price) })), staleDays);
  const endingTop = ending.filter((m) => m.abc === "A").length;

  return (
    <div>
      <CockpitHeader title="Estoque crítico" description={`Só as exceções: o que está acabando e as grades inteiras paradas há mais de ${staleDays} dias. Catálogo, compras e ajustes ficam na Tray.`} />
      {!has && <p className="mb-4 rounded-md border border-dashed border-border-strong p-3 text-[13px] text-muted">{empty}: {tray ? "a Tray ainda não enviou produtos com saldo." : "conecte o ERP Tray em Configurações → Integrações para o saldo chegar sozinho."}</p>}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
        <Stat label="Acabando" empty={empty} value={ending.length} tone={ending.length ? "warning" : undefined} hint={endingTop ? `${endingTop} curva A` : "Abaixo do mínimo ou < 15 dias de venda"} source={source} />
        <Stat label="Grades encalhadas" empty={empty} value={stale.length} tone={stale.length ? "danger" : undefined} hint={`${stale.reduce((x, m) => x + m.qty, 0)} peças sem venda em 90 dias`} source={source} />
        <Stat label="Valor parado" empty={empty ?? (stale.length ? null : NO_DATA)} value={formatBRL(stale.reduce((x, m) => x + m.value, 0))} hint="A preço de venda: candidato a promoção ou post" source={source} />
      </div>

      {has && <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Panel title={`Acabando (${ending.length})`} source={source}>
          {ending.length ? (
            <ul className="divide-y divide-border">{ending.slice(0, 40).map((m) => (
              <li key={m.product_id} className="flex items-center gap-3 py-2 text-sm">
                <div className="min-w-0 flex-1"><p className="truncate">{m.name}</p><p className="truncate text-[12px] text-muted">{[variant(m), m.abc === "A" ? "curva A" : null, `${m.sold_30} vendidas/30d`].filter(Boolean).join(" · ")}</p></div>
                <span className="shrink-0 text-right text-[12px]"><b className="tabular">{m.qty}</b> un.<br /><span className="text-warning">{m.coverage_days !== null ? `~${Math.round(m.coverage_days)} dias` : m.min_qty ? `mín. ${m.min_qty}` : ""}</span></span>
              </li>))}</ul>
          ) : <p className="text-[13px] text-muted">Nada acabando.</p>}
        </Panel>
        <Panel title={`Encalhados com grade cheia (${stale.length})`} source={source}>
          {stale.length ? (
            <ul className="divide-y divide-border">{stale.slice(0, 40).map((m) => (
              <li key={m.key} className="flex items-center gap-3 py-2 text-sm">
                <div className="min-w-0 flex-1"><p className="truncate">{m.name}</p>
                  <p className="truncate text-[12px] text-muted">{m.inStock}/{m.variants} variações com estoque{m.sizes.length ? ` (${m.sizes.slice(0, 6).join(", ")})` : ""} · {m.lastSale ? `última venda ${br(m.lastSale)}` : "nunca vendeu"}</p></div>
                <span className="shrink-0 text-right text-[12px]"><b className="tabular">{formatBRL(m.value)}</b><br /><span className="text-muted">{m.qty} peças · {m.ageDays} dias</span></span>
              </li>))}</ul>
          ) : <p className="text-[13px] text-muted">Nenhuma grade inteira parada.</p>}
        </Panel>
      </div>}
    </div>
  );
}
