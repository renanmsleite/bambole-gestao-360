"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { savePurchaseBudget, setOtbParams } from "@/modules/compras/actions";
import { formatBRL, formatMonthLabel, parseBRL } from "@/lib/format";
import { cn } from "@/lib/utils";

export function BudgetGrid({ months, brands, budgets, committed, canEdit }: {
  months: string[]; brands: { id: string; name: string }[]; budgets: Record<string, number>; committed: Record<string, number>; canEdit: boolean;
}) {
  const key = (m: string, b: string | null) => `${m}|${b ?? "geral"}`;
  const [vals, setVals] = React.useState<Record<string, string>>(Object.fromEntries(Object.entries(budgets).map(([k, v]) => [k, String(v).replace(".", ",")])));
  const save = async (m: string, b: string | null) => { const r = await savePurchaseBudget(m, b, vals[key(m, b)] || "0"); if (!r.ok) toast.error(r.error); };
  const rowsDef: { id: string | null; name: string }[] = [{ id: null, name: "Orçamento geral do mês" }, ...brands];
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full min-w-[720px] text-sm">
        <thead className="bg-surface-2/60 text-left text-[12px] text-muted"><tr><th className="px-3 py-2.5 font-medium">Marca</th>
          {months.map((m) => <th key={m} className="px-3 py-2.5 text-right font-medium">{formatMonthLabel(m)} <span className="block font-normal">orçado · comprometido</span></th>)}</tr></thead>
        <tbody className="divide-y divide-border bg-surface">
          {rowsDef.map((b) => (
            <tr key={b.id ?? "geral"} className={b.id === null ? "bg-surface-2/30 font-medium" : ""}>
              <td className="px-3 py-2">{b.name}</td>
              {months.map((m) => {
                const bud = parseBRL(vals[key(m, b.id)] ?? "") ?? 0, com = committed[key(m, b.id)] ?? 0;
                return (
                  <td key={m} className="px-3 py-1.5">
                    <div className="flex items-center justify-end gap-2">
                      <Input className="h-8 w-28 text-right" inputMode="decimal" placeholder="0,00" disabled={!canEdit} value={vals[key(m, b.id)] ?? ""} aria-label={`Orçamento ${b.name} ${formatMonthLabel(m)}`}
                        onChange={(e) => setVals({ ...vals, [key(m, b.id)]: e.target.value })} onBlur={() => save(m, b.id)} />
                      <span className={cn("w-24 text-right text-[12px] tabular", bud > 0 && com > bud ? "text-danger" : "text-muted")}>{formatBRL(com)}</span>
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function OtbParams({ coverage, cmvPct, canEdit }: { coverage: number; cmvPct: number; canEdit: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  return (
    <Card>
      <CardHeader><div><CardTitle>Parâmetros do Open to Buy</CardTitle><CardDescription>Ajuste conforme a política de estoque da Bambolê.</CardDescription></div></CardHeader>
      <CardContent>
        <form className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end" onSubmit={async (e) => {
          e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
          setBusy(true); const r = await setOtbParams(f.coverage!, f.cmv!); setBusy(false);
          if (r.ok) { toast.success(r.message); router.refresh(); } else toast.error(r.error);
        }}>
          <Field label="Cobertura de estoque desejada (meses)" htmlFor="otb-cov" hint="Moda infantil costuma trabalhar entre 2 e 4 meses."><Input id="otb-cov" name="coverage" inputMode="decimal" defaultValue={String(coverage).replace(".", ",")} disabled={!canEdit} /></Field>
          <Field label="CMV padrão (% do preço de venda)" htmlFor="otb-cmv" hint="Usado só enquanto o custo das vendas estiver incompleto."><Input id="otb-cmv" name="cmv" inputMode="decimal" defaultValue={String(cmvPct).replace(".", ",")} disabled={!canEdit} /></Field>
          {canEdit && <Button type="submit" loading={busy}>Salvar</Button>}
        </form>
      </CardContent>
    </Card>
  );
}
