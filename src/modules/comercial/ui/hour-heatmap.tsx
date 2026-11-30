import { DOW } from "@/lib/commercial/types";
import { formatBRL } from "@/lib/format";

/** Mapa de calor dia da semana × hora (uma cor, do claro ao escuro). */
export function HourHeatmap({ cells }: { cells: { dow: number; hora: number; vendas: number; faturamento: number | string | null }[] }) {
  if (cells.length === 0) return <p className="text-[13px] text-muted">Nenhuma venda com horário registrado no período.</p>;
  const hours = cells.map((c) => c.hora);
  const minH = Math.min(...hours, 9), maxH = Math.max(...hours, 18);
  const range = Array.from({ length: maxH - minH + 1 }, (_, i) => minH + i);
  const max = Math.max(...cells.map((c) => c.vendas));
  const get = (d: number, h: number) => cells.find((c) => c.dow === d && c.hora === h);
  const step = (v: number) => (v === 0 ? 0 : Math.ceil((v / max) * 5));
  const shade = ["transparent", "color-mix(in oklab, var(--chart-1) 18%, transparent)", "color-mix(in oklab, var(--chart-1) 36%, transparent)",
    "color-mix(in oklab, var(--chart-1) 56%, transparent)", "color-mix(in oklab, var(--chart-1) 78%, transparent)", "var(--chart-1)"];
  return (
    <div className="overflow-x-auto">
      <table className="border-separate border-spacing-[2px] text-[11px]">
        <thead><tr><th />{range.map((h) => <th key={h} className="w-8 font-normal text-subtle">{h}h</th>)}</tr></thead>
        <tbody>
          {[1, 2, 3, 4, 5, 6, 7].map((d) => (
            <tr key={d}><th className="pr-2 text-left font-normal text-muted">{DOW[d]}</th>
              {range.map((h) => { const c = get(d, h); const v = c?.vendas ?? 0; return (
                <td key={h} className="h-7 w-8 rounded-[4px] border border-border text-center tabular" style={{ background: shade[step(v)], color: step(v) >= 4 ? "var(--surface)" : undefined }}
                  title={`${DOW[d]} ${h}h: ${v} venda(s)${c ? ` · ${formatBRL(c.faturamento)}` : ""}`}>{v || ""}</td>); })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-[11px] text-subtle">Número de vendas por hora de início. Quanto mais escuro, maior o movimento.</p>
    </div>
  );
}
