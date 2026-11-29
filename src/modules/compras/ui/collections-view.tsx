"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import { saveCollection } from "@/modules/compras/actions";
import { formatBRL, formatDate, parseBRL } from "@/lib/format";
import { cn } from "@/lib/utils";

const SEASON: Record<string, string> = { verao: "Verão", inverno: "Inverno", alto_verao: "Alto verão", meia_estacao: "Meia-estação", festas: "Festas", volta_as_aulas: "Volta às aulas", outra: "Outra" };
const STATUS: Record<string, { l: string; v: "outline" | "warning" | "info" | "success" | "default" }> = {
  planejada: { l: "Planejada", v: "outline" }, comprando: { l: "Comprando", v: "warning" }, lancada: { l: "Lançada", v: "info" }, encerrada: { l: "Encerrada", v: "success" }, cancelada: { l: "Cancelada", v: "default" } };
export interface CollectionRow { id: string; name: string; season: string | null; year: number | null; buy_start: string | null; buy_end: string | null; launch_date: string | null; end_date: string | null;
  budget: number | null; status: string; notes: string | null; committed: number; brandBudgets: { brand_id: string; amount: number; committed: number }[] }

export function CollectionsView({ rows, brands, canEdit }: { rows: CollectionRow[]; brands: { id: string; name: string }[]; canEdit: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = React.useState<CollectionRow | "new" | null>(null);
  const [alloc, setAlloc] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const c = editing && editing !== "new" ? editing : null;
  const brandName = new Map(brands.map((b) => [b.id, b.name]));
  const open = (x: CollectionRow | "new") => { setAlloc(x === "new" ? {} : Object.fromEntries(x.brandBudgets.map((b) => [b.brand_id, String(b.amount).replace(".", ",")]))); setErrors({}); setEditing(x); };
  const allocTotal = Object.values(alloc).reduce((a, v) => a + (parseBRL(v) ?? 0), 0);

  return (
    <>
      <div className="mb-3 flex justify-end">{canEdit && <Button size="sm" onClick={() => open("new")}><Plus />Nova coleção</Button>}</div>
      {rows.length === 0 ? <EmptyState title="Nenhuma coleção planejada" description="Planeje cada coleção com janela de compra, data de lançamento e orçamento por marca." /> : (
        <div className="grid gap-3 lg:grid-cols-2">
          {rows.map((r) => {
            const use = r.budget ? r.committed / r.budget : null;
            return (
              <div key={r.id} className="rounded-lg border border-border bg-surface p-4">
                <div className="flex items-start justify-between gap-2">
                  <div><p className="font-semibold">{r.name}</p><p className="text-[12px] text-muted">{[r.season && SEASON[r.season], r.year].filter(Boolean).join(" · ") || "—"}</p></div>
                  <div className="flex items-center gap-1"><Badge variant={STATUS[r.status]?.v}>{STATUS[r.status]?.l}</Badge>{canEdit && <Button variant="ghost" size="icon" className="size-8" aria-label="Editar coleção" onClick={() => open(r)}><Pencil /></Button>}</div>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-[12px]">
                  <div><p className="text-muted">Compras</p><p>{r.buy_start ? `${formatDate(r.buy_start)} a ${formatDate(r.buy_end)}` : "—"}</p></div>
                  <div><p className="text-muted">Lançamento</p><p>{formatDate(r.launch_date)}</p></div>
                  <div><p className="text-muted">Fim</p><p>{formatDate(r.end_date)}</p></div>
                </div>
                <div className="mt-3">
                  <div className="flex justify-between text-[13px]"><span className="text-muted">Comprometido em pedidos</span><span className="tabular">{formatBRL(r.committed)}{r.budget ? ` de ${formatBRL(r.budget)}` : ""}</span></div>
                  {use !== null && <div className="mt-1 h-1.5 rounded-full bg-surface-2"><div className={cn("h-full rounded-full", use > 1 ? "bg-danger" : use > 0.85 ? "bg-warning" : "bg-success")} style={{ width: `${Math.min(use, 1) * 100}%` }} /></div>}
                </div>
                {r.brandBudgets.length > 0 && (
                  <ul className="mt-3 space-y-1 border-t border-border pt-2 text-[12px]">{r.brandBudgets.map((b) => (
                    <li key={b.brand_id} className="flex justify-between"><span>{brandName.get(b.brand_id) ?? "—"}</span><span className={cn("tabular", b.committed > b.amount && "text-danger")}>{formatBRL(b.committed)} / {formatBRL(b.amount)}</span></li>
                  ))}</ul>
                )}
              </div>
            );
          })}
        </div>
      )}
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        {editing && (
          <DialogContent title={c ? "Editar coleção" : "Nova coleção"} className="max-w-2xl">
            <form className="grid gap-4 p-5" onSubmit={async (e) => {
              e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
              setBusy(true);
              const r = await saveCollection({ ...f, id: c?.id, brand_budgets: Object.entries(alloc).filter(([, v]) => (parseBRL(v) ?? 0) > 0).map(([brand_id, amount]) => ({ brand_id, amount })) } as never);
              setBusy(false);
              if (r.ok) { toast.success(r.message); setEditing(null); router.refresh(); } else { setErrors(r.fieldErrors ?? {}); toast.error(r.error); }
            }}>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Nome" htmlFor="c-name" error={errors.name} className="sm:col-span-2"><Input id="c-name" name="name" defaultValue={c?.name ?? ""} placeholder="Verão 2027" autoFocus /></Field>
                <Field label="Status" htmlFor="c-st"><NativeSelect id="c-st" name="status" defaultValue={c?.status ?? "planejada"}>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.l}</option>)}</NativeSelect></Field>
                <Field label="Estação" htmlFor="c-season"><NativeSelect id="c-season" name="season" defaultValue={c?.season ?? ""}><option value="">—</option>{Object.entries(SEASON).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect></Field>
                <Field label="Ano" htmlFor="c-year"><Input id="c-year" name="year" type="number" defaultValue={c?.year ?? ""} /></Field>
                <Field label="Orçamento total (R$)" htmlFor="c-budget"><Input id="c-budget" name="budget" inputMode="decimal" defaultValue={c?.budget ? String(c.budget).replace(".", ",") : ""} /></Field>
                <Field label="Início das compras" htmlFor="c-bs"><Input id="c-bs" name="buy_start" type="date" defaultValue={c?.buy_start ?? ""} /></Field>
                <Field label="Fim das compras" htmlFor="c-be"><Input id="c-be" name="buy_end" type="date" defaultValue={c?.buy_end ?? ""} /></Field>
                <Field label="Lançamento" htmlFor="c-launch"><Input id="c-launch" name="launch_date" type="date" defaultValue={c?.launch_date ?? ""} /></Field>
                <Field label="Fim da coleção" htmlFor="c-end"><Input id="c-end" name="end_date" type="date" defaultValue={c?.end_date ?? ""} /></Field>
              </div>
              <div>
                <p className="mb-2 text-[13px] font-medium">Orçamento por marca <span className="font-normal text-muted">· distribuído {formatBRL(allocTotal)}</span></p>
                <div className="grid max-h-56 gap-2 overflow-y-auto sm:grid-cols-2">
                  {brands.map((b) => <label key={b.id} className="flex items-center justify-between gap-2 text-[13px]"><span>{b.name}</span>
                    <Input className="h-8 w-32 text-right" inputMode="decimal" placeholder="0,00" value={alloc[b.id] ?? ""} onChange={(e) => setAlloc({ ...alloc, [b.id]: e.target.value })} aria-label={`Orçamento da marca ${b.name}`} /></label>)}
                </div>
              </div>
              <Field label="Observações" htmlFor="c-notes"><Textarea id="c-notes" name="notes" rows={2} defaultValue={c?.notes ?? ""} placeholder="Tema, ações de lançamento, influenciadoras…" /></Field>
              <div className="flex justify-end"><Button type="submit" loading={busy}>Salvar</Button></div>
            </form>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
