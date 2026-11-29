"use client";
import * as React from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { saveBudget } from "@/modules/financeiro/actions";
import { formatBRL, parseBRL } from "@/lib/format";
import { cn } from "@/lib/utils";
import { DRE_GROUP_LABEL } from "./status";

export interface BudgetRow { category_id: string; name: string; dre_group: string; budget: number | null; realized: number; avg3: number }

export function BudgetTable({ month, rows, canEdit }: { month: string; rows: BudgetRow[]; canEdit: boolean }) {
  const [values, setValues] = React.useState<Record<string, string>>(Object.fromEntries(rows.map((r) => [r.category_id, r.budget === null ? "" : String(r.budget).replace(".", ",")])));
  const totalBudget = rows.reduce((a, r) => a + (parseBRL(values[r.category_id] ?? "") ?? 0), 0);
  const totalReal = rows.reduce((a, r) => a + r.realized, 0);
  async function save(id: string) {
    const v = values[id] ?? "";
    const r = await saveBudget(month, id, v === "" ? "0" : v);
    if (!r.ok) toast.error(r.error);
  }
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-sm">
        <thead className="bg-surface-2/60 text-left text-[12px] text-muted"><tr><th className="px-3 py-2.5 font-medium">Categoria</th><th className="px-3 py-2.5 font-medium">Grupo</th><th className="px-3 py-2.5 text-right font-medium">Média 3 meses</th><th className="px-3 py-2.5 text-right font-medium">Orçado</th><th className="px-3 py-2.5 text-right font-medium">Realizado</th><th className="px-3 py-2.5 text-right font-medium">Diferença</th><th className="px-3 py-2.5 font-medium">Uso</th></tr></thead>
        <tbody className="divide-y divide-border bg-surface">
          {rows.map((r) => {
            const b = parseBRL(values[r.category_id] ?? "") ?? 0;
            const diff = b - r.realized;
            const use = b > 0 ? r.realized / b : null;
            return (
              <tr key={r.category_id}>
                <td className="px-3 py-2 font-medium">{r.name}</td>
                <td className="px-3 py-2 text-[12px] text-muted">{DRE_GROUP_LABEL[r.dre_group] ?? r.dre_group}</td>
                <td className="px-3 py-2 text-right tabular text-muted">{formatBRL(r.avg3)}</td>
                <td className="px-3 py-1.5 text-right">
                  <Input className="ml-auto h-8 w-32 text-right" inputMode="decimal" disabled={!canEdit} value={values[r.category_id] ?? ""} placeholder="0,00"
                    aria-label={`Orçamento de ${r.name}`} onChange={(e) => setValues((v) => ({ ...v, [r.category_id]: e.target.value }))} onBlur={() => save(r.category_id)} />
                </td>
                <td className="px-3 py-2 text-right tabular">{formatBRL(r.realized)}</td>
                <td className={cn("px-3 py-2 text-right tabular", b > 0 && diff < 0 && "text-danger")}>{b > 0 ? formatBRL(diff) : "—"}</td>
                <td className="w-40 px-3 py-2">
                  {use !== null && <div className="h-1.5 rounded-full bg-surface-2"><div className={cn("h-full rounded-full", use > 1 ? "bg-danger" : use > 0.85 ? "bg-warning" : "bg-success")} style={{ width: `${Math.min(use, 1) * 100}%` }} /></div>}
                </td>
              </tr>
            );
          })}
          <tr className="bg-surface-2/40 font-semibold"><td className="px-3 py-2.5" colSpan={3}>Total</td><td className="px-3 py-2.5 text-right tabular">{formatBRL(totalBudget)}</td><td className="px-3 py-2.5 text-right tabular">{formatBRL(totalReal)}</td><td className={cn("px-3 py-2.5 text-right tabular", totalBudget - totalReal < 0 && "text-danger")}>{formatBRL(totalBudget - totalReal)}</td><td /></tr>
        </tbody>
      </table>
    </div>
  );
}
