"use client";
/**
 * Gráficos da Central. Paleta validada (docs/DESIGN_SYSTEM.md): cores por CSS vars
 * --chart-1..5, eixo único, marcas finas, tooltip em todos os gráficos.
 */
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Line, ResponsiveContainer, Tooltip, XAxis, YAxis, ComposedChart, Legend,
} from "recharts";
import { formatBRL, formatBRLCompact, formatDate, formatMonthLabel, toNumber } from "@/lib/format";

const axis = { stroke: "var(--subtle)", fontSize: 11, tickLine: false, axisLine: false } as const;
const grid = <CartesianGrid vertical={false} stroke="var(--chart-grid)" />;

function TooltipBox({ title, rows }: { title: string; rows: { label: string; value: string; color?: string }[] }) {
  return (
    <div className="rounded-md border border-border bg-surface px-3 py-2 text-[12px] shadow-md">
      <p className="mb-1 font-medium">{title}</p>
      {rows.map((r) => (
        <p key={r.label} className="flex items-center gap-2 text-muted">
          {r.color && <span className="size-2 rounded-full" style={{ background: r.color }} />}
          <span>{r.label}</span><span className="ml-auto pl-3 font-medium tabular text-foreground">{r.value}</span>
        </p>
      ))}
    </div>
  );
}

function buildGoalSeries(daily: { date: string; total: number | string }[], goal: number | null, today: string, workingDays: string[]) {
  const totalWd = workingDays.length || 1;
  const out: { date: string; real: number | null; ideal: number | null }[] = [];
  let acc = 0;
  let worked = 0;
  for (const d of daily) {
    if (workingDays.includes(d.date)) worked++;
    const future = d.date > today;
    if (!future) acc += toNumber(d.total);
    out.push({ date: d.date, real: future ? null : acc, ideal: goal ? (goal * worked) / totalWd : null });
  }
  return out;
}

/** Acompanhamento de meta: acumulado real x ritmo ideal (mesma escala em R$). */
export function GoalTrackingChart({ daily, goal, today, workingDays }: {
  daily: { date: string; total: number | string }[]; goal: number | null; today: string; workingDays: string[];
}) {
  const data = buildGoalSeries(daily, goal, today, workingDays);
  return (
    <ResponsiveContainer width="100%" height={240}>
      <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        {grid}
        <XAxis dataKey="date" {...axis} tickFormatter={(v: string) => v.slice(8)} interval="preserveStartEnd" minTickGap={16} />
        <YAxis {...axis} width={64} tickFormatter={formatBRLCompact} />
        <Tooltip cursor={{ stroke: "var(--border-strong)" }} content={({ active, payload, label }) => active && payload?.length ? (
          <TooltipBox title={formatDate(String(label))} rows={payload.filter((p) => p.value !== null).map((p) => ({
            label: p.dataKey === "real" ? "Realizado (acumulado)" : "Ritmo da meta", value: formatBRL(p.value), color: String(p.color) }))} />
        ) : null} />
        <Legend iconType="plainline" wrapperStyle={{ fontSize: 12, color: "var(--muted)" }}
          formatter={(v) => (v === "real" ? "Realizado (acumulado)" : "Ritmo da meta")} />
        <Area type="monotone" dataKey="real" stroke="var(--chart-1)" strokeWidth={2} fill="var(--chart-1)" fillOpacity={0.08} connectNulls={false} dot={false} activeDot={{ r: 4 }} />
        {goal ? <Line type="linear" dataKey="ideal" stroke="var(--chart-2)" strokeWidth={2} strokeDasharray="5 4" dot={false} activeDot={{ r: 4 }} /> : null}
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export function DailySalesChart({ daily, today }: { daily: { date: string; total: number | string }[]; today: string }) {
  const data = daily.filter((d) => d.date <= today).map((d) => ({ date: d.date, total: toNumber(d.total) }));
  return (
    <ResponsiveContainer width="100%" height={200}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap={2}>
        {grid}
        <XAxis dataKey="date" {...axis} tickFormatter={(v: string) => v.slice(8)} minTickGap={12} />
        <YAxis {...axis} width={64} tickFormatter={formatBRLCompact} />
        <Tooltip cursor={{ fill: "var(--surface-2)" }} content={({ active, payload, label }) => active && payload?.length ? (
          <TooltipBox title={formatDate(String(label))} rows={[{ label: "Faturamento", value: formatBRL(payload[0]!.value) }]} />) : null} />
        <Bar dataKey="total" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={22} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function MonthlySalesChart({ months }: { months: { month: string; total: number | string }[] }) {
  const data = months.map((m) => ({ month: m.month, total: toNumber(m.total) }));
  return (
    <ResponsiveContainer width="100%" height={220}>
      <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        {grid}
        <XAxis dataKey="month" {...axis} tickFormatter={(v: string) => formatMonthLabel(v)} minTickGap={12} />
        <YAxis {...axis} width={64} tickFormatter={formatBRLCompact} />
        <Tooltip cursor={{ stroke: "var(--border-strong)" }} content={({ active, payload, label }) => active && payload?.length ? (
          <TooltipBox title={formatMonthLabel(String(label), "long")} rows={[{ label: "Faturamento", value: formatBRL(payload[0]!.value) }]} />) : null} />
        <Area type="monotone" dataKey="total" stroke="var(--chart-1)" strokeWidth={2} fill="var(--chart-1)" fillOpacity={0.08} dot={{ r: 3, strokeWidth: 0, fill: "var(--chart-1)" }} activeDot={{ r: 5 }} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function CashFlowChart({ months }: { months: { month: string; in: number | string; out: number | string }[] }) {
  const data = months.map((m) => ({ month: m.month, entradas: toNumber(m.in), saidas: toNumber(m.out) }));
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2}>
        {grid}
        <XAxis dataKey="month" {...axis} tickFormatter={(v: string) => formatMonthLabel(v)} />
        <YAxis {...axis} width={64} tickFormatter={formatBRLCompact} />
        <Tooltip cursor={{ fill: "var(--surface-2)" }} content={({ active, payload, label }) => active && payload?.length ? (
          <TooltipBox title={formatMonthLabel(String(label), "long")} rows={payload.map((p) => ({
            label: p.dataKey === "entradas" ? "Entradas" : "Saídas", value: formatBRL(p.value), color: String(p.color) }))} />) : null} />
        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: "var(--muted)" }} formatter={(v) => (v === "entradas" ? "Entradas" : "Saídas")} />
        <Bar dataKey="entradas" fill="var(--chart-2)" radius={[4, 4, 0, 0]} maxBarSize={18} />
        <Bar dataKey="saidas" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={18} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Ranking horizontal (canal / marca). Até 8 itens; o restante vira "Outros". */
export function RankingBars({ items, color = "var(--chart-1)" }: { items: { name: string; total: number | string }[]; color?: string }) {
  const sorted = items.map((i) => ({ name: i.name, total: toNumber(i.total) })).sort((a, b) => b.total - a.total);
  const top = sorted.slice(0, 7);
  const rest = sorted.slice(7).reduce((a, i) => a + i.total, 0);
  const data = rest > 0 ? [...top, { name: "Outros", total: rest }] : top;
  const sum = data.reduce((a, i) => a + i.total, 0) || 1;
  return (
    <ResponsiveContainer width="100%" height={Math.max(120, data.length * 34)}>
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 56, left: 0, bottom: 0 }} barCategoryGap={8}>
        <XAxis type="number" hide />
        <YAxis type="category" dataKey="name" {...axis} width={110} tick={{ fill: "var(--foreground)", fontSize: 12 }} />
        <Tooltip cursor={{ fill: "var(--surface-2)" }} content={({ active, payload }) => active && payload?.length ? (
          <TooltipBox title={String(payload[0]!.payload.name)} rows={[
            { label: "Faturamento", value: formatBRL(payload[0]!.value) },
            { label: "Participação", value: `${((toNumber(payload[0]!.value) / sum) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` }]} />) : null} />
        <Bar dataKey="total" fill={color} radius={[0, 4, 4, 0]} maxBarSize={18}
          label={{ position: "right", fontSize: 11, fill: "var(--muted)", formatter: (v: unknown) => formatBRLCompact(v) }} />
      </BarChart>
    </ResponsiveContainer>
  );
}
