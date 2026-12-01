import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, todayISO } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePartner } from "@/modules/socios/access";
import { balancePosition, goalEnd, loadObjectiveOptions, periodMetrics } from "@/modules/socios/queries";
import { GOAL_STATUS, KPI_SOURCE, PERSPECTIVE } from "@/modules/socios/fields";
import { DeleteButton, SocForm } from "@/modules/socios/ui/controls";

export const metadata: Metadata = { title: "Planejamento estratégico" };
const fmt = (v: number | null | undefined, unit: string) => v === null || v === undefined ? "—" : unit === "moeda" ? formatBRL(v) : unit === "percentual" ? `${Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : Number(v).toLocaleString("pt-BR");
const PERIOD_LABEL: Record<string, string> = { anual: "Anual", trimestral: "Trimestral", mensal: "Mensal" };
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const periodName = (t: string, start: string) => { const [y, m] = start.split("-").map(Number) as [number, number]; return t === "anual" ? String(y) : t === "trimestral" ? `${Math.floor((m - 1) / 3) + 1}º tri/${y}` : `${MONTHS[m - 1]}/${y}`; };

export default async function PlanningPage({ searchParams }: { searchParams: Promise<{ ano?: string }> }) {
  const s = await requirePartner();
  const supabase = await createClient();
  const today = todayISO();
  const year = Number((await searchParams).ano) || Number(today.slice(0, 4));
  const [objs, goals, kpis, vals, objOpts] = await Promise.all([
    supabase.from("strategic_objectives").select("id, title, perspective, description, year, status").eq("org_id", s.org.id).eq("year", year).order("perspective").order("position"),
    supabase.from("strategic_goals").select("id, objective_id, period_type, period_start, title, metric, unit, target_value, manual_value, status").eq("org_id", s.org.id)
      .gte("period_start", `${year}-01-01`).lte("period_start", `${year}-12-31`).order("period_start"),
    supabase.from("kpis").select("id, objective_id, name, description, source, unit, target, direction, active").eq("org_id", s.org.id).order("active", { ascending: false }).order("name"),
    supabase.from("kpi_values").select("kpi_id, month, value, note").eq("org_id", s.org.id).order("month", { ascending: false }).limit(500),
    loadObjectiveOptions(s.org.id),
  ]);
  // Realizado das metas (dados da empresa), uma consulta por período distinto
  const cache = new Map<string, Promise<Record<string, number | null> | null>>();
  const metrics = (from: string, to: string) => { const k = `${from}|${to}`; if (!cache.has(k)) cache.set(k, periodMetrics(s.org.id, from, to)); return cache.get(k)!; };
  const goalRows = await Promise.all((goals.data ?? []).map(async (g) => {
    const end = goalEnd(g.period_type, g.period_start), future = g.period_start > today;
    const actual = g.metric === "manual" ? (g.manual_value === null ? null : Number(g.manual_value)) : future ? null : Number((await metrics(g.period_start, end < today ? end : today))?.[g.metric] ?? 0);
    return { ...g, end, future, actual, pct: actual !== null && Number(g.target_value) > 0 ? Math.round((100 * actual) / Number(g.target_value)) : null, open: end >= today };
  }));
  // Indicadores automáticos: últimos 3 meses fechados + mês atual
  const kpiRows = kpis.data ?? [];
  const months = [3, 2, 1, 0].map((i) => { const d = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 - i, 1)); return d.toISOString().slice(0, 10); });
  const needAuto = kpiRows.some((k) => k.active && !["manual", "capital_de_giro", "endividamento"].includes(k.source));
  const monthMetrics = needAuto ? await Promise.all(months.map((m, i) => { const [y, mm] = m.split("-").map(Number) as [number, number]; const end = new Date(Date.UTC(y, mm, 0)).toISOString().slice(0, 10); return metrics(m, i === 3 ? today : end); })) : [];
  const pos = kpiRows.some((k) => ["capital_de_giro", "endividamento"].includes(k.source)) ? await balancePosition(s.org.id) : null;
  const valsBy = new Map<string, { month: string; value: number }[]>();
  for (const v of vals.data ?? []) { const l = valsBy.get(v.kpi_id) ?? []; l.push({ month: v.month, value: Number(v.value) }); valsBy.set(v.kpi_id, l); }
  const kpiSeries = (k: (typeof kpiRows)[number]): (number | null)[] => {
    if (k.source === "manual") { const l = valsBy.get(k.id) ?? []; return months.map((m) => l.find((x) => x.month === m)?.value ?? null); }
    if (k.source === "capital_de_giro") return [null, null, null, Number(pos?.capital_de_giro ?? 0)];
    if (k.source === "endividamento") return [null, null, null, pos?.endividamento_pct === null || pos?.endividamento_pct === undefined ? null : Number(pos.endividamento_pct)];
    return monthMetrics.map((mm) => (mm?.[k.source] === null || mm?.[k.source] === undefined ? null : Number(mm[k.source])));
  };
  const ok = (v: number | null, t: number | null, dir: string) => v === null || t === null ? null : dir === "menor" ? v <= t : v >= t;
  const objList = objs.data ?? [];
  const goalsOf = (id: string | null) => goalRows.filter((g) => g.objective_id === id);
  const goalTable = (rows: typeof goalRows) => rows.length === 0 ? null : (
    <table className="w-full text-[13px]"><thead><tr className="text-left text-[12px] text-muted"><th className="py-1 font-normal">Meta</th><th className="font-normal">Período</th><th className="text-right font-normal">Meta</th><th className="text-right font-normal">Realizado</th><th className="font-normal">%</th><th className="font-normal">Situação</th><th /></tr></thead>
      <tbody>{rows.map((g) => <tr key={g.id} className="border-t border-border"><td className="py-1.5">{g.title}</td><td>{PERIOD_LABEL[g.period_type]} · {periodName(g.period_type, g.period_start)}</td>
        <td className="text-right tabular">{fmt(Number(g.target_value), g.unit)}</td><td className="text-right tabular">{g.future ? "—" : fmt(g.actual, g.unit)}{g.open && !g.future && g.metric !== "manual" && <span className="block text-[10px] text-muted">parcial</span>}</td>
        <td className="w-28">{g.pct !== null && <div className="flex items-center gap-1.5"><div className="h-1.5 flex-1 rounded-full bg-surface-2"><div className={`h-1.5 rounded-full ${g.pct >= 100 ? "bg-success" : "bg-primary"}`} style={{ width: `${Math.min(100, Math.max(0, g.pct))}%` }} /></div><span className="tabular text-[11px]">{g.pct}%</span></div>}</td>
        <td><Badge variant={g.status === "atingida" ? "success" : g.status === "nao_atingida" ? "danger" : "outline"}>{GOAL_STATUS[g.status]}</Badge></td>
        <td className="whitespace-nowrap text-right"><SocForm kind="goal" edit row={{ ...g, period: g.period_start.slice(0, 7) }} opts={{ objectives: objOpts }} /><DeleteButton kind="goal" id={g.id} what="a meta" /></td></tr>)}</tbody></table>);
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[13px]"><Link href={`?ano=${year - 1}`} className="underline">← {year - 1}</Link><span className="font-medium">{year}</span><Link href={`?ano=${year + 1}`} className="underline">{year + 1} →</Link></div>
        <div className="flex gap-2"><SocForm kind="objective" defaults={{ year, perspective: "financeira", status: "ativo" }} />
          <SocForm kind="goal" variant="default" opts={{ objectives: objOpts }} defaults={{ period_type: "anual", period: `${year}-01`, metric: "faturamento", unit: "moeda", status: "ativa" }} /></div>
      </div>
      {objList.length === 0 && goalRows.length === 0 && <Card><CardContent className="py-4 text-[13px] text-muted">Nada planejado para {year}. Comece pelos objetivos estratégicos (o que a empresa quer alcançar, em cada perspectiva) e desdobre em metas anuais, trimestrais e mensais. O realizado de faturamento, resultado, margem, ticket e pedidos online é calculado automaticamente.</CardContent></Card>}
      {objList.map((o) => <Card key={o.id}><CardHeader><CardTitle>{o.title} <span className="ml-1 text-[12px] font-normal text-muted">· {PERSPECTIVE[o.perspective]}{o.status !== "ativo" ? ` · ${o.status === "concluido" ? "concluído" : "cancelado"}` : ""}</span></CardTitle>
        <div className="flex"><SocForm kind="objective" edit row={o} /><DeleteButton kind="objective" id={o.id} what="o objetivo" /></div></CardHeader>
        <CardContent className="pt-1">{o.description && <p className="mb-2 text-[13px] text-muted">{o.description}</p>}{goalTable(goalsOf(o.id)) ?? <p className="text-[13px] text-muted">Sem metas vinculadas.</p>}</CardContent></Card>)}
      {goalsOf(null).length > 0 && <Card><CardHeader><CardTitle>Metas sem objetivo</CardTitle></CardHeader><CardContent className="pt-1">{goalTable(goalsOf(null))}</CardContent></Card>}

      <Card><CardHeader><CardTitle>Indicadores-chave</CardTitle><SocForm kind="kpi" opts={{ objectives: objOpts }} defaults={{ source: "faturamento", unit: "moeda", direction: "maior", active: true }} /></CardHeader>
        <CardContent className="pt-2 text-[13px]">
          {kpiRows.length === 0 ? <p className="text-muted">Escolha poucos indicadores que mostram se a estratégia está funcionando. Os automáticos usam os dados da empresa; os manuais você lança mês a mês.</p> : (
            <table className="w-full"><thead><tr className="text-left text-[12px] text-muted"><th className="py-1 font-normal">Indicador</th><th className="font-normal">Fonte</th>
              {months.map((m, i) => <th key={m} className="text-right font-normal">{MONTHS[Number(m.slice(5, 7)) - 1]}{i === 3 ? " (atual)" : ""}</th>)}<th className="text-right font-normal">Meta</th><th /></tr></thead>
              <tbody>{kpiRows.map((k) => { const ser = kpiSeries(k); const t = k.target === null ? null : Number(k.target); return (
                <tr key={k.id} className={`border-t border-border ${k.active ? "" : "text-muted"}`}><td className="py-1.5">{k.name}{k.description && <span className="block text-[11px] text-muted">{k.description}</span>}</td>
                  <td className="text-[12px] text-muted">{KPI_SOURCE[k.source]}</td>
                  {ser.map((v, i) => { const st = ok(v, t, k.direction); return <td key={i} className={`text-right tabular ${st === false ? "text-danger" : st ? "text-success" : ""}`}>{fmt(v, k.unit)}</td>; })}
                  <td className="text-right tabular">{fmt(t, k.unit)}</td>
                  <td className="whitespace-nowrap text-right">{k.source === "manual" && <SocForm kind="kpiValue" targetId={k.id} label="Lançar" defaults={{ month: today.slice(0, 7) }} />}<SocForm kind="kpi" edit row={k} opts={{ objectives: objOpts }} /><DeleteButton kind="kpi" id={k.id} what="o indicador" /></td></tr>); })}</tbody></table>)}
        </CardContent></Card>
    </div>
  );
}
