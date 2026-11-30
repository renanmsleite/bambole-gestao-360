import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { todayISO } from "@/lib/format";
import { STAGE_LABEL } from "@/lib/marketing/formats";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { loadMkOptions, opts } from "@/modules/marketing/queries";
import { CampaignsKanban, CampaignsList, NewCampaignButton, type CampaignRow } from "@/modules/marketing/ui/campaigns-board";
import { MonthGrid, type GridEvent } from "@/modules/marketing/ui/month-grid";

export const metadata: Metadata = { title: "Campanhas" };

export default async function CampaignsPage({ searchParams }: { searchParams: Promise<{ view?: string; mes?: string }> }) {
  const s = await getSession();
  const { view = "kanban", mes } = await searchParams;
  const today = todayISO();
  const supabase = await createClient();
  const [{ data }, o] = await Promise.all([
    supabase.from("campaigns").select("id, name, stage, approval_status, starts_on, ends_on, budget, revenue_goal, owner_names, objective").eq("org_id", s.org.id).order("starts_on", { ascending: false }).limit(500),
    loadMkOptions(s.org.id),
  ]);
  const ids = (data ?? []).map((c) => c.id);
  const revenue = new Map<string, number>();
  const canSales = can(s.permissions, "comercial");
  if (canSales && ids.length) {
    const { data: sales } = await supabase.from("sales").select("campaign_id, total").eq("org_id", s.org.id).eq("status", "concluida").in("campaign_id", ids);
    for (const x of sales ?? []) revenue.set(x.campaign_id!, (revenue.get(x.campaign_id!) ?? 0) + Number(x.total));
  }
  const rows: CampaignRow[] = (data ?? []).map((c) => ({ ...c, budget: c.budget === null ? null : Number(c.budget), revenue_goal: c.revenue_goal === null ? null : Number(c.revenue_goal),
    revenue: canSales ? revenue.get(c.id) ?? 0 : null }));
  const month = /^\d{4}-\d{2}$/.test(mes ?? "") ? mes! : today.slice(0, 7);
  const [y, m] = month.split("-").map(Number);
  const first = `${month}-01`, last = new Date(Date.UTC(y!, m!, 0)).toISOString().slice(0, 10);
  const shift = (k: number) => new Date(Date.UTC(y!, m! - 1 + k, 1)).toISOString().slice(0, 7);
  const events: GridEvent[] = [];
  for (const c of rows.filter((r) => r.stage !== "cancelada")) {
    const end = c.ends_on ?? c.starts_on;
    for (let d = c.starts_on < first ? first : c.starts_on; d <= end && d <= last; d = new Date(Date.parse(d + "T12:00:00Z") + 864e5).toISOString().slice(0, 10)) {
      events.push({ date: d, label: c.name, href: `/marketing/campanhas/${c.id}`, tone: ["agendada", "em_andamento"].includes(c.stage) ? 1 : ["finalizada", "analisada"].includes(c.stage) ? 4 : 3, meta: STAGE_LABEL[c.stage] });
    }
  }
  const tab = (k: string, l: string) => <Link href={`?view=${k}`} className={cn("rounded-md px-3 py-1.5 text-[13px]", view === k ? "bg-surface-2 font-medium" : "text-muted hover:bg-surface-2")}>{l}</Link>;
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1">{tab("kanban", "Kanban")}{tab("lista", "Lista")}{tab("calendario", "Calendário")}</div>
        {can(s.permissions, "marketing", "create") && <NewCampaignButton plans={opts(o.plans)} channels={opts(o.channels)} />}
      </div>
      {view === "lista" ? <CampaignsList rows={rows} />
        : view === "calendario" ? <Card><CardContent className="pt-5"><MonthGrid month={month} events={events} today={today} prevHref={`?view=calendario&mes=${shift(-1)}`} nextHref={`?view=calendario&mes=${shift(1)}`}
            legend={[{ tone: 3, label: "Em preparação" }, { tone: 1, label: "Agendada/no ar" }, { tone: 4, label: "Finalizada" }]} /></CardContent></Card>
        : <CampaignsKanban rows={rows} canEdit={can(s.permissions, "marketing", "edit")} />}
      <p className="mt-3 text-[12px] text-subtle">Agendar ou colocar no ar exige aprovação de quem tem a permissão de aprovação. Vendas atribuídas = vendas marcadas com a campanha no Comercial.</p>
    </div>
  );
}
