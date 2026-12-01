"use client";
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatBRL, formatBRLCompact, formatMonthLabel, toNumber } from "@/lib/format";

const SERIES = [
  { key: "faturamento", label: "Faturamento", color: "var(--chart-1)" },
  { key: "resultado_operacional", label: "Resultado operacional", color: "var(--chart-2)" },
  { key: "saidas_socios", label: "Retiradas, pró-labore e distribuições", color: "var(--chart-3)" },
] as const;
const label = (k: string) => SERIES.find((s) => s.key === k)?.label ?? k;

/** Últimos 12 meses: faturamento (barras) x resultado operacional e saídas para os sócios (linhas), mesmo eixo em R$. */
export function PanelSeriesChart({ data }: { data: { mes: string; faturamento: number | string; resultado_operacional: number | string; saidas_socios: number | string }[] }) {
  const d = data.map((x) => ({ month: `${x.mes}-01`, faturamento: toNumber(x.faturamento), resultado_operacional: toNumber(x.resultado_operacional), saidas_socios: toNumber(x.saidas_socios) }));
  return (
    <ResponsiveContainer width="100%" height={260}>
      <ComposedChart data={d} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
        <XAxis dataKey="month" stroke="var(--subtle)" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(v: string) => formatMonthLabel(v)} />
        <YAxis stroke="var(--subtle)" fontSize={11} tickLine={false} axisLine={false} width={70} tickFormatter={formatBRLCompact} />
        <ReferenceLine y={0} stroke="var(--border-strong)" />
        <Tooltip cursor={{ fill: "var(--surface-2)" }} content={({ active, payload, label: l }) => active && payload?.length ? (
          <div className="rounded-md border border-border bg-surface px-3 py-2 text-[12px] shadow-md"><p className="mb-1 font-medium">{formatMonthLabel(String(l), "long")}</p>
            {payload.map((p) => <p key={String(p.dataKey)} className="flex items-center gap-2 text-muted"><span className="size-2 rounded-full" style={{ background: String(p.color) }} />
              <span>{label(String(p.dataKey))}</span><span className="ml-auto pl-3 font-medium tabular text-foreground">{formatBRL(p.value)}</span></p>)}</div>) : null} />
        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} formatter={(v) => label(String(v))} />
        <Bar dataKey="faturamento" fill={SERIES[0].color} radius={[4, 4, 0, 0]} maxBarSize={18} />
        <Line type="monotone" dataKey="resultado_operacional" stroke={SERIES[1].color} strokeWidth={2} dot={{ r: 3, strokeWidth: 0, fill: SERIES[1].color }} />
        <Line type="monotone" dataKey="saidas_socios" stroke={SERIES[2].color} strokeWidth={2} dot={{ r: 3, strokeWidth: 0, fill: SERIES[2].color }} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
