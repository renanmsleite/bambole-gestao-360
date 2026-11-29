import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { todayISO, toNumber } from "@/lib/format";
import { workingDaysInMonth } from "@/lib/goals";
import { Simulators } from "@/modules/financeiro/ui/simulators";

export const metadata: Metadata = { title: "Simuladores financeiros" };

export default async function SimulatorsPage() {
  const s = await getSession();
  const supabase = await createClient();
  const today = todayISO();
  const [org, acq, ov] = await Promise.all([
    supabase.from("organizations").select("card_fee_credit_pct").eq("id", s.org.id).single(),
    supabase.from("card_acquirers").select("anticipation_month_pct").eq("org_id", s.org.id).eq("active", true).limit(1).maybeSingle(),
    supabase.rpc("get_finance_overview", { p_org: s.org.id, p_unit: s.unitId, p_today: today }),
  ]);
  const o = ov.data as { working_capital?: { despesas_fixas_media: number | null; receita_liquida_media: number | null }; margins?: { receita_liquida: number; margem_contribuicao?: number; parcial: boolean }[] } | null;
  let mcPct: number | null = null;
  if (can(s.permissions, "financeiro.dre")) {
    const end = new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, 0)).toISOString().slice(0, 10);
    const start = new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 4, 1)).toISOString().slice(0, 10);
    const { data: d } = await supabase.rpc("dre_period", { p_org: s.org.id, p_unit: null, p_start: start, p_end: end, p_regime: "competencia" });
    const dd = d as Record<string, number> | null;
    if (dd && toNumber(dd.receita_bruta) > 0 && dd.cmv_cobertura !== null && toNumber(dd.cmv_cobertura) >= 80) mcPct = (toNumber(dd.margem_contribuicao) / toNumber(dd.receita_bruta)) * 100;
  }
  const { data: ticket } = await supabase.from("sales").select("total").eq("org_id", s.org.id).eq("status", "concluida").gte("sold_at", new Date(Date.parse(`${today}T00:00:00-03:00`) - 90 * 864e5).toISOString()).limit(5000);
  const avgTicket = ticket && ticket.length >= 10 ? ticket.reduce((a, x) => a + Number(x.total), 0) / ticket.length : null;
  return (
    <div>
      <p className="mb-4 max-w-3xl text-[13px] text-muted">Os campos já vêm com dados reais quando existem (taxas, despesas fixas médias, margem de contribuição dos últimos 3 meses e ticket médio de 90 dias). Nada aqui grava no sistema.</p>
      <Simulators defaults={{
        cardFeePct: toNumber(org.data?.card_fee_credit_pct) || 3.5, anticipationPct: toNumber(acq.data?.anticipation_month_pct),
        fixedMonthly: o?.working_capital?.despesas_fixas_media ? toNumber(o.working_capital.despesas_fixas_media) : null,
        mcPct, avgTicket, workingDays: workingDaysInMonth(today.slice(0, 7) + "-01", s.org.working_weekdays).length,
      }} />
    </div>
  );
}
