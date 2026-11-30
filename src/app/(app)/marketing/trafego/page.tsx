import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, todayISO } from "@/lib/format";
import { adMetrics, sumResults } from "@/lib/marketing/ads";
import type { SalesWindow } from "@/lib/commercial/types";
import { Input } from "@/components/ui/input";
import { Kpi } from "@/modules/central/kpi";
import { loadMkOptions, opts } from "@/modules/marketing/queries";
import { AdsView, type AdRow } from "@/modules/marketing/ui/ads";

export const metadata: Metadata = { title: "Tráfego pago" };
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export default async function AdsPage({ searchParams }: { searchParams: Promise<{ mc?: string }> }) {
  const s = await getSession();
  const { mc } = await searchParams;
  const supabase = await createClient();
  const today = todayISO();
  const [ads, res, o, base] = await Promise.all([
    supabase.from("ad_campaigns").select("*, campaigns(name)").eq("org_id", s.org.id).order("start_date", { ascending: false, nullsFirst: true }),
    supabase.from("ad_results").select("*").eq("org_id", s.org.id).order("period_start", { ascending: false }),
    loadMkOptions(s.org.id),
    can(s.permissions, "comercial") ? supabase.rpc("sales_window", { p_org: s.org.id, p_unit: null, p_from: new Date(Date.parse(today + "T12:00:00Z") - 90 * 864e5).toISOString().slice(0, 10), p_to: today }) : Promise.resolve({ data: null }),
  ]);
  const w = base.data as SalesWindow | null;
  const dataMc = w?.margem_contribuicao_pct === null || w?.margem_contribuicao_pct === undefined ? null : Number(w.margem_contribuicao_pct);
  const userMc = mc && /^\d{1,2}([.,]\d)?$/.test(mc) ? Number(mc.replace(",", ".")) : null;
  const mcPct = userMc ?? dataMc;
  const rows: AdRow[] = (ads.data ?? []).map((a) => ({ ...a, daily_budget: num(a.daily_budget), campaign: ((Array.isArray(a.campaigns) ? a.campaigns[0] : a.campaigns) as { name: string } | null)?.name ?? null,
    results: (res.data ?? []).filter((r) => r.ad_campaign_id === a.id).map((r) => ({ ...r, spend: Number(r.spend), revenue: num(r.revenue) })) }));
  const all = sumResults(rows.flatMap((r) => r.results)), m = adMetrics(all, mcPct);
  return (
    <div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kpi label="Investimento total" value={formatBRL(all.spend)} />
        <Kpi label="Receita atribuída" value={all.revenue !== null ? formatBRL(all.revenue) : "—"} />
        <Kpi label="ROAS" value={m.roas !== null ? m.roas.toFixed(2).replace(".", ",") : "—"} hint={m.breakEvenRoas !== null ? `equilíbrio ${m.breakEvenRoas.toFixed(2).replace(".", ",")}` : undefined} />
        <Kpi label="Resultado após anúncios" value={m.resultAfterAds !== null ? formatBRL(m.resultAfterAds) : "—"} tone={m.resultAfterAds === null ? undefined : m.resultAfterAds >= 0 ? "success" : "danger"} hint="margem gerada − investimento" />
        <Kpi label="CAC" value={m.cac !== null ? formatBRL(m.cac) : "—"} />
      </div>
      <form className="mt-3 flex flex-wrap items-center gap-2 text-[13px]">
        <span className="text-muted">Margem de contribuição considerada:</span>
        <Input name="mc" className="h-8 w-24" inputMode="decimal" defaultValue={mcPct !== null ? String(mcPct).replace(".", ",") : ""} placeholder="%" aria-label="Margem considerada em %" />
        <button type="submit" className="underline">Aplicar</button>
        <span className="text-subtle">{userMc !== null ? "valor informado para simulação" : dataMc !== null ? "dos últimos 90 dias no Comercial (após custo, taxas e impostos)" : `indisponível nos dados: ${w?.indisponivel.margem ?? "sem acesso ao Comercial"}`}</span>
      </form>
      <p className="mb-4 mt-1 text-[12px] text-subtle">ROAS sozinho engana: com margem de 30%, um ROAS de 3 ainda dá prejuízo. O equilíbrio é 100 ÷ margem%.</p>
      <AdsView rows={rows} campaigns={opts(o.campaigns)} mcPct={mcPct} canCreate={can(s.permissions, "marketing", "create")} canEdit={can(s.permissions, "marketing", "edit")} />
    </div>
  );
}
