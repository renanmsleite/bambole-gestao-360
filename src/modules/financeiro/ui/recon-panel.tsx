"use client";
import * as React from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Check, FileUp, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { NativeSelect } from "@/components/ui/input";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ignoreLine, reconcile } from "@/modules/financeiro/actions";
import { formatBRL, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ImportDialog } from "./import-dialog";

export interface ReconLine { id: string; line_date: string; description: string; amount: number; status: string }
export interface Suggestion { line_id: string; match_type: "pagamento" | "titulo"; payment_id: string | null; entry_id: string | null; description: string; amount: number; ref_date: string; score: number }

export function ReconPanel({ accounts, accountId, lines, suggestions, canEdit }: { accounts: { id: string; name: string }[]; accountId: string | null; lines: ReconLine[]; suggestions: Suggestion[]; canEdit: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [importing, setImporting] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);
  const run = async (id: string, p: Promise<{ ok: boolean; message?: string; error?: string }>) => {
    setBusy(id); const r = await p; setBusy(null);
    if (r.ok) { toast.success(r.message); router.refresh(); } else toast.error(r.error);
  };
  const autoMatches = lines.map((l) => ({ l, s: suggestions.filter((x) => x.line_id === l.id) })).filter((x) => x.s.length === 1 && x.s[0]!.score >= 80);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-sm">Conta
          <NativeSelect className="w-56" value={accountId ?? ""} onChange={(e) => { const p = new URLSearchParams(sp.toString()); p.set("conta", e.target.value); router.push(`${pathname}?${p}`); }}>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </NativeSelect>
        </label>
        <div className="flex gap-2">
          {canEdit && autoMatches.length > 0 && (
            <Button size="sm" variant="outline" loading={busy === "auto"} onClick={async () => {
              setBusy("auto"); let ok = 0;
              for (const { l, s } of autoMatches) { const r = await reconcile(l.id, s[0]!.payment_id, s[0]!.payment_id ? null : s[0]!.entry_id); if (r.ok) ok++; }
              setBusy(null); toast.success(`${ok} linha(s) conciliada(s) automaticamente.`); router.refresh();
            }}><Check />Conciliar {autoMatches.length} correspondência(s) exata(s)</Button>
          )}
          {canEdit && <Button size="sm" onClick={() => setImporting(true)} disabled={!accounts.length}><FileUp />Importar extrato</Button>}
        </div>
      </div>
      {lines.length === 0 ? (
        <EmptyState title="Nenhuma linha pendente de conciliação" description="Importe o extrato da conta (CSV ou XLSX exportado do internet banking) para conferir com os lançamentos do sistema." />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-surface-2/60 text-left text-[12px] text-muted"><tr><th className="px-3 py-2.5 font-medium">Data</th><th className="px-3 py-2.5 font-medium">Extrato</th><th className="px-3 py-2.5 text-right font-medium">Valor</th><th className="px-3 py-2.5 font-medium">Correspondência no sistema</th><th className="px-3 py-2.5" /></tr></thead>
            <tbody className="divide-y divide-border bg-surface">
              {lines.map((l) => {
                const opts = suggestions.filter((s) => s.line_id === l.id);
                return (
                  <tr key={l.id} className="align-top">
                    <td className="whitespace-nowrap px-3 py-2.5 tabular">{formatDate(l.line_date)}</td>
                    <td className="max-w-72 px-3 py-2.5"><p className="truncate">{l.description}</p></td>
                    <td className={cn("px-3 py-2.5 text-right font-medium tabular", l.amount > 0 ? "text-success" : "")}>{formatBRL(l.amount)}</td>
                    <td className="px-3 py-2.5">
                      {opts.length === 0 ? <span className="text-[12px] text-muted">Sem correspondência. Lance a movimentação no sistema ou ignore (ex.: transferência entre contas próprias).</span> : (
                        <ul className="space-y-1.5">
                          {opts.slice(0, 3).map((o) => (
                            <li key={(o.payment_id ?? o.entry_id)!} className="flex items-center gap-2">
                              <Badge variant={o.match_type === "pagamento" ? "success" : "info"}>{o.match_type === "pagamento" ? "Pagamento registrado" : "Título em aberto"}</Badge>
                              <span className="max-w-56 truncate text-[13px]">{o.description}</span>
                              <span className="text-[12px] text-muted">{formatDate(o.ref_date)}</span>
                              {canEdit && <Button size="sm" variant="outline" loading={busy === l.id + o.score} onClick={() => run(l.id + o.score, reconcile(l.id, o.payment_id, o.payment_id ? null : o.entry_id))}>Conciliar</Button>}
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right">{canEdit && <Button variant="ghost" size="sm" loading={busy === l.id} onClick={() => run(l.id, ignoreLine(l.id))}><X />Ignorar</Button>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-[12px] text-subtle">Conciliar com um título em aberto registra o pagamento na data do extrato. Correspondência exata = mesmo valor e data a até 3 dias (pagamento) ou 5 dias (vencimento).</p>
      <Dialog open={importing} onOpenChange={setImporting}>
        {importing && <DialogContent title="Importar extrato bancário" className="max-w-3xl"><ImportDialog mode="extrato" accounts={accounts} onDone={() => setImporting(false)} /></DialogContent>}
      </Dialog>
    </div>
  );
}
