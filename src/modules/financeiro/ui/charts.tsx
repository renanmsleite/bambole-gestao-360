"use client";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatBRL, formatBRLCompact, formatDate, formatMonthLabel, toNumber } from "@/lib/format";

const axis = { stroke: "var(--subtle)", fontSize: 11, tickLine: false, axisLine: false } as const;
const grid = <CartesianGrid vertical={false} stroke="var(--chart-grid)" />;

function Box({ title, rows }: { title: string; rows: { label: string; value: string; color?: string }[] }) {
  return (
    <div className="rounded-md border border-border bg-surface px-3 py-2 text-[12px] shadow-md">
      <p className="mb-1 font-medium">{title}</p>
      {rows.map((r) => (
        <p key={r.label} className="flex items-center gap-2 text-muted">
          {r.color && <span className="size-2 rounded-full" style={{ background: r.color }} />}{r.label}
          <span className="ml-auto pl-3 font-medium tabular text-foreground">{r.value}</span>
        </p>
      ))}
    </div>
  );
}

/** Saldo realizado (até hoje) + saldo projetado (próximos dias), mesma escala. */
export function BalanceChart({ realized, projected, height = 260 }: { realized: { date: string; saldo: number | string }[]; projected: { date: string; saldo: number | string }[]; height?: number }) {
  const map = new Map<string, { date: string; real: number | null; proj: number | null }>();
  for (const r of realized) map.set(r.date, { date: r.date, real: toNumber(r.saldo), proj: null });
  for (const p of projected) {
    const cur = map.get(p.date);
    if (cur) cur.proj = toNumber(p.saldo); else map.set(p.date, { date: p.date, real: null, proj: toNumber(p.saldo) });
  }
  const data = [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
  const min = Math.min(0, ...data.map((d) => Math.min(d.real ?? Infinity, d.proj ?? Infinity)));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        {grid}
        <XAxis dataKey="date" {...axis} tickFormatter={(v: string) => `${v.slice(8)}/${v.slice(5, 7)}`} minTickGap={24} />
        <YAxis {...axis} width={70} tickFormatter={formatBRLCompact} domain={[min < 0 ? "auto" : 0, "auto"]} />
        {min < 0 && <ReferenceLine y={0} stroke="var(--danger)" strokeDasharray="3 3" />}
        <Tooltip cursor={{ stroke: "var(--border-strong)" }} content={({ active, payload, label }) => active && payload?.length ? (
          <Box title={formatDate(String(label))} rows={payload.filter((p) => p.value !== null).map((p) => ({
            label: p.dataKey === "real" ? "Saldo realizado" : "Saldo projetado", value: formatBRL(p.value), color: String(p.color) }))} />) : null} />
        <Legend iconType="plainline" wrapperStyle={{ fontSize: 12 }} formatter={(v) => (v === "real" ? "Saldo realizado" : "Saldo projetado")} />
        <Line type="stepAfter" dataKey="real" stroke="var(--chart-1)" strokeWidth={2} dot={false} connectNulls={false} activeDot={{ r: 4 }} />
        <Line type="stepAfter" dataKey="proj" stroke="var(--chart-2)" strokeWidth={2} strokeDasharray="5 4" dot={false} connectNulls={false} activeDot={{ r: 4 }} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export function DebtEvolutionChart({ data }: { data: { month: string; saldo: number | string }[] }) {
  const d = data.map((x) => ({ month: x.month, saldo: toNumber(x.saldo) }));
  return (
    <ResponsiveContainer width="100%" height={220}>
      <AreaChart data={d} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        {grid}
        <XAxis dataKey="month" {...axis} tickFormatter={(v: string) => formatMonthLabel(v)} minTickGap={12} />
        <YAxis {...axis} width={70} tickFormatter={formatBRLCompact} />
        <Tooltip content={({ active, payload, label }) => active && payload?.length ? (
          <Box title={formatMonthLabel(String(label), "long")} rows={[{ label: "Saldo devedor", value: formatBRL(payload[0]!.value) }]} />) : null} />
        <Area type="monotone" dataKey="saldo" stroke="var(--chart-5)" strokeWidth={2} fill="var(--chart-5)" fillOpacity={0.08} dot={{ r: 3, strokeWidth: 0, fill: "var(--chart-5)" }} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function TwoSeriesBars({ data, a, b, height = 220 }: {
  data: { month: string; [k: string]: number | string }[]; a: { key: string; label: string; color: string }; b: { key: string; label: string; color: string }; height?: number;
}) {
  const d = data.map((x) => ({ month: x.month, [a.key]: toNumber(x[a.key]), [b.key]: toNumber(x[b.key]) }));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={d} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2}>
        {grid}
        <XAxis dataKey="month" {...axis} tickFormatter={(v: string) => formatMonthLabel(v)} />
        <YAxis {...axis} width={70} tickFormatter={formatBRLCompact} />
        <ReferenceLine y={0} stroke="var(--border-strong)" />
        <Tooltip cursor={{ fill: "var(--surface-2)" }} content={({ active, payload, label }) => active && payload?.length ? (
          <Box title={formatMonthLabel(String(label), "long")} rows={payload.map((p) => ({ label: p.dataKey === a.key ? a.label : b.label, value: formatBRL(p.value), color: String(p.color) }))} />) : null} />
        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} formatter={(v) => (v === a.key ? a.label : b.label)} />
        <Bar dataKey={a.key} fill={a.color} radius={[4, 4, 0, 0]} maxBarSize={18} />
        <Bar dataKey={b.key} fill={b.color} radius={[4, 4, 0, 0]} maxBarSize={18} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Vendas do período em aqua, com o mesmo mês do ano anterior tracejado. Sem lançamento a linha é interrompida. */
export function SalesEvolutionChart({ data, height = 230 }: { data: { month: string; atual: number | null; anterior: number | null }[]; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
        <defs><linearGradient id="vendas" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.35} /><stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0.02} /></linearGradient></defs>
        {grid}
        <XAxis dataKey="month" {...axis} tickFormatter={(v: string) => formatMonthLabel(v)} minTickGap={14} />
        <YAxis {...axis} width={74} tickFormatter={formatBRLCompact} />
        <Tooltip cursor={{ stroke: "var(--border-strong)" }} content={({ active, payload, label }) => active && payload?.length ? (
          <Box title={formatMonthLabel(String(label), "long")} rows={payload.filter((p) => p.value !== null).map((p) => ({ label: p.dataKey === "atual" ? "Vendas" : "Um ano antes", value: formatBRL(p.value), color: p.dataKey === "atual" ? "var(--chart-1)" : "var(--chart-2)" }))} />) : null} />
        <Area type="monotone" dataKey="atual" stroke="var(--chart-1)" strokeWidth={3} fill="url(#vendas)" connectNulls={false} dot={{ r: 3, strokeWidth: 0, fill: "var(--chart-1)" }} activeDot={{ r: 5 }} />
        <Line type="monotone" dataKey="anterior" stroke="var(--chart-2)" strokeWidth={2} strokeDasharray="6 5" connectNulls={false} dot={{ r: 2, strokeWidth: 0, fill: "var(--chart-2)" }} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
