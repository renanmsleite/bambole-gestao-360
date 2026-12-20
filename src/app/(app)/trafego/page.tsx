import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { formatBRL, toNumber, todayISO } from "@/lib/format";
import { EmptyState } from "@/components/ui/empty-state";
import { CockpitHeader, ConnectHint, NO_DATA, NO_SOURCE, Panel, Stat, sourceText } from "@/modules/cockpit/blocks";
import { addDays, kommoAdRevenue, kommoConnection, sourceStates } from "@/modules/cockpit/queries";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Tráfego" };
export const dynamic = "force-dynamic";

const PERIODS = { "7": "7 dias", "30": "30 dias", mes: "Este mês" } as const;
type Period = keyof typeof PERIODS;
const ratio = (a: number | null, b: number | null) => (a !== null && b !== null && b > 0 ? a / b : null);
const addN = (x: number | null, v: unknown) => (v === null || v === undefined ? x : (x ?? 0) + toNumber(v));
const fmtRoas = (v: number) => v.toFixed(2).replace(".", ",");

type Camp = { id: string; name: string; platform: string; status: string; spend: number; conv: number | null; revenue: number | null; purchases: number | null; manual: boolean };

export default async function TrafegoPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const s = await getSession();
  if (!can(s.permissions, "marketing")) return <EmptyState title="Sem acesso ao tráfego" description="Peça a um proprietário para liberar o módulo Marketing." />;
  const raw = (await searchParams).p;
  const period: Period = raw && raw in PERIODS ? (raw as Period) : "7";
  const today = todayISO();
  const from = period === "mes" ? `${today.slice(0, 8)}01` : addDays(today, -(Number(period) - 1));
  const to = addDays(today, 1);
  const db = await createClient();
  const [conn, src] = await Promise.all([kommoConnection(s.org.id), sourceStates(s.org.id)]);
  const [{ data: results }, kommo] = await Promise.all([
    db.from("ad_results").select("ad_campaign_id, spend, conversations, revenue, conversions, ad_campaigns(name, platform, status, external_id)")
      .eq("org_id", s.org.id).gte("period_start", from).lt("period_start", to).limit(10000),
    conn?.lastSync ? kommoAdRevenue(db, s.org.id, conn, from, to) : Promise.resolve(null),
  ]);
  const camps = new Map<string, Camp>();
  for (const r of results ?? []) {
    const c = (Array.isArray(r.ad_campaigns) ? r.ad_campaigns[0] : r.ad_campaigns) as { name: string; platform: string; status: string; external_id: string | null } | null;
    const cur = camps.get(r.ad_campaign_id) ?? { id: r.ad_campaign_id, name: c?.name ?? "Campanha", platform: c?.platform ?? "", status: c?.status ?? "", spend: 0, conv: null, revenue: null, purchases: null, manual: !c?.external_id };
    cur.spend += toNumber(r.spend); cur.conv = addN(cur.conv, r.conversations); cur.revenue = addN(cur.revenue, r.revenue); cur.purchases = addN(cur.purchases, r.conversions);
    camps.set(r.ad_campaign_id, cur);
  }
  const list = [...camps.values()].sort((a, b) => b.spend - a.spend);
  const has = list.length > 0;
  const spend = list.reduce((x, c) => x + c.spend, 0);
  const conv = list.reduce<number | null>((x, c) => (c.conv === null ? x : (x ?? 0) + c.conv), null);
  const pixel = list.reduce<number | null>((x, c) => (c.revenue === null ? x : (x ?? 0) + c.revenue), null);
  const kommoValue = kommo && kommo.count > 0 ? kommo.value : null;
  const attributed = pixel === null && kommoValue === null ? null : (pixel ?? 0) + (kommoValue ?? 0);
  const roas = attributed !== null && attributed > 0 ? ratio(attributed, spend) : null; // sem venda atribuída, sem ROAS
  const meta = src.meta_ads;
  const metaSrc = meta?.connected ? sourceText("Meta Ads", meta.lastSync) : has ? "Lançamento manual (Marketing → Tráfego pago)" : undefined;
  const anyManual = list.some((c) => c.manual);
  const empty = has ? null : meta?.connected ? NO_DATA : NO_SOURCE;

  return (
    <div>
      <CockpitHeader title="Tráfego" description="Por campanha: quanto custou, quantas conversas trouxe e quanto vendeu."
        aside={<div className="flex items-center gap-1 rounded-md border border-border p-0.5 text-[12px]">
          {(Object.keys(PERIODS) as Period[]).map((k) => <Link key={k} href={`/trafego?p=${k}`} className={cn("rounded px-2.5 py-1", k === period ? "bg-surface-2 font-medium" : "text-muted hover:text-foreground")}>{PERIODS[k]}</Link>)}
        </div>} />

      {!meta?.connected && <div className="mb-4"><ConnectHint what="Conecte o Meta Ads para o gasto e as conversas entrarem sozinhos" href="/configuracoes/integracoes/meta_ads">Sem a conexão, só aparecem resultados lançados à mão em Marketing → Tráfego pago.</ConnectHint></div>}

      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        <Stat label="Gasto" empty={empty} value={formatBRL(spend)} hint={`${list.length} campanha(s)`} source={metaSrc} />
        <Stat label="Conversas" empty={empty ?? (conv === null ? NO_DATA : null)} value={conv ?? undefined} hint="Iniciadas pelo anúncio" source={metaSrc} />
        <Stat label="Custo por conversa" empty={empty ?? (ratio(spend, conv) === null ? NO_DATA : null)} value={formatBRL(ratio(spend, conv) ?? 0)} source={metaSrc} />
        <Stat label="Venda atribuída" empty={attributed === null ? (meta?.connected || conn ? NO_DATA : NO_SOURCE) : null} value={formatBRL(attributed ?? 0)}
          tone={roas !== null ? (roas >= 1 ? "success" : "danger") : undefined} hint={roas !== null ? `ROAS ${fmtRoas(roas)}` : "Sem venda atribuída: sem ROAS"}
          source={[pixel !== null ? "Pixel Meta" : null, kommoValue !== null ? sourceText("Kommo", conn?.lastSync) : null].filter(Boolean).join(" + ") || undefined} />
      </div>
      <p className="mt-2 text-[12px] text-subtle">Venda atribuída = compras registradas pelo pixel da Meta (por campanha) + vendas ganhas no Kommo com etiqueta de anúncio (sem campanha identificada).</p>

      <div className="mt-4">
        <Panel title="Por campanha" href="/marketing/trafego" linkLabel="Lançamentos" source={metaSrc ? `${metaSrc}${anyManual && meta?.connected ? " + lançamento manual" : ""}` : undefined}>
          {has ? (
            <ul className="divide-y divide-border">
              {list.map((c) => {
                const cpc = ratio(c.spend, c.conv), r = c.revenue !== null && c.revenue > 0 ? ratio(c.revenue, c.spend) : null;
                return (
                  <li key={c.id} className="py-2.5">
                    <div className="flex items-baseline justify-between gap-3"><p className="min-w-0 truncate text-sm font-medium">{c.name}</p><span className="shrink-0 text-sm tabular">{formatBRL(c.spend)}</span></div>
                    <div className="mt-1 grid grid-cols-3 gap-2 text-[12px]">
                      <div><p className="text-subtle">Conversas</p><p className="tabular">{c.conv ?? NO_DATA}</p></div>
                      <div><p className="text-subtle">Custo/conversa</p><p className="tabular">{cpc === null ? NO_DATA : formatBRL(cpc)}</p></div>
                      <div><p className="text-subtle">Venda atribuída</p><p className="tabular">{c.revenue === null || c.revenue === 0 ? NO_DATA : formatBRL(c.revenue)}{r !== null && <span className="text-muted"> · ROAS {fmtRoas(r)}</span>}</p></div>
                    </div>
                    <p className="mt-0.5 text-[11px] text-subtle">{c.platform}{c.status ? ` · ${c.status}` : ""} · {c.manual ? "lançamento manual" : "Meta Ads"}</p>
                  </li>);
              })}
              {kommoValue !== null && (
                <li className="py-2.5">
                  <div className="flex items-baseline justify-between gap-3"><p className="text-sm font-medium">Kommo: vendas com etiqueta de anúncio</p><span className="shrink-0 text-sm tabular">{formatBRL(kommoValue)}</span></div>
                  <p className="mt-0.5 text-[11px] text-subtle">{kommo!.count} venda(s) · campanha não identificada · {sourceText("Kommo", conn?.lastSync)}</p>
                </li>
              )}
            </ul>
          ) : <p className="text-[13px] text-muted">{empty}: nenhum resultado de anúncio neste período.</p>}
        </Panel>
      </div>
    </div>
  );
}
