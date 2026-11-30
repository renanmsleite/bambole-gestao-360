"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { ConfirmAction } from "@/components/ui/confirm";
import { deleteCalendarDay, deleteTraffic, saveCalendarDay, saveSeller, saveTraffic, setWorkingWeekdays, toggleSeller } from "@/modules/comercial/actions";
import { DOW_LONG } from "@/lib/commercial/types";
import { formatDate, todayISO } from "@/lib/format";
import type { ActionResult } from "@/lib/actions";

function useRun() {
  const router = useRouter();
  return async (p: Promise<ActionResult>, after?: () => void) => { const r = await p; if (r.ok) { toast.success(r.message); after?.(); router.refresh(); } else toast.error(r.error); return r; };
}

export interface SellerRow { id: string; name: string; active: boolean; user_id: string | null; commission_pct: number }
export function SellersManager({ rows, members, canEdit }: { rows: SellerRow[]; members: { user_id: string; name: string }[]; canEdit: boolean }) {
  const run = useRun();
  const [editing, setEditing] = React.useState<SellerRow | "new" | null>(null);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const x = editing && editing !== "new" ? editing : null;
  return (
    <div>
      {rows.length === 0 ? <p className="text-[13px] text-muted">Nenhum vendedor cadastrado. Sem cadastro, a venda fica no nome de quem registrou e o desempenho por vendedor não é confiável.</p> : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center gap-2 px-3 py-2 text-sm">
              <span className="flex-1">{r.name}{r.user_id && <span className="ml-2 text-[11px] text-subtle">usuário: {members.find((m) => m.user_id === r.user_id)?.name ?? "—"}</span>}</span>
              {r.commission_pct > 0 && <span className="text-[12px] text-muted">comissão {String(r.commission_pct).replace(".", ",")}%</span>}
              {!r.active && <Badge variant="outline">Inativo</Badge>}
              {canEdit && <Button variant="ghost" size="icon" className="size-8" aria-label={`Editar ${r.name}`} onClick={() => { setErrors({}); setEditing(r); }}><Pencil /></Button>}
              {canEdit && <Switch checked={r.active} onCheckedChange={(v) => run(toggleSeller(r.id, v))} aria-label={`${r.name} ativo`} />}
            </li>
          ))}
        </ul>
      )}
      {canEdit && <Button size="sm" variant="outline" className="mt-2" onClick={() => { setErrors({}); setEditing("new"); }}><Plus />Novo vendedor</Button>}
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        {editing && (
          <DialogContent title={x ? "Editar vendedor" : "Novo vendedor"}>
            <form className="grid gap-4 p-5" onSubmit={async (e) => {
              e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
              setBusy(true); const r = await run(saveSeller({ id: x?.id, name: f.name!, user_id: f.user_id, commission_pct: f.commission_pct }), () => setEditing(null)); setBusy(false);
              if (!r.ok) setErrors(r.fieldErrors ?? {});
            }}>
              <Field label="Nome" htmlFor="sl-name" error={errors.name}><Input id="sl-name" name="name" defaultValue={x?.name ?? ""} autoFocus /></Field>
              <Field label="Usuário da plataforma (opcional)" htmlFor="sl-user" hint="Vincule se a pessoa também acessa o sistema."><NativeSelect id="sl-user" name="user_id" defaultValue={x?.user_id ?? ""}><option value="">Nenhum</option>{members.map((m) => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}</NativeSelect></Field>
              <Field label="Comissão (%)" htmlFor="sl-com" error={errors.commission_pct} hint="Registro para o futuro cálculo de comissões."><Input id="sl-com" name="commission_pct" inputMode="decimal" defaultValue={x ? String(x.commission_pct).replace(".", ",") : "0"} /></Field>
              <div className="flex justify-end"><Button type="submit" loading={busy}>Salvar</Button></div>
            </form>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}

export function CalendarManager({ weekdays, days, units, canEditWeekdays, canEdit }: {
  weekdays: number[]; days: { id: string; day: string; is_open: boolean; description: string; unit_id: string | null }[]; units: { id: string; name: string }[]; canEditWeekdays: boolean; canEdit: boolean;
}) {
  const run = useRun();
  const [wd, setWd] = React.useState<number[]>(weekdays);
  const [busy, setBusy] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [isOpen, setIsOpen] = React.useState(false);
  const today = todayISO();
  return (
    <div className="grid gap-4">
      <div>
        <p className="mb-2 text-[13px] font-medium">Dias da semana em que a loja abre</p>
        <div className="flex flex-wrap gap-1.5">
          {[1, 2, 3, 4, 5, 6, 7].map((d) => (
            <button key={d} type="button" disabled={!canEditWeekdays} aria-pressed={wd.includes(d)} onClick={() => setWd(wd.includes(d) ? wd.filter((x) => x !== d) : [...wd, d])}
              className={`rounded-md border px-3 py-1.5 text-[13px] capitalize ${wd.includes(d) ? "border-primary bg-primary/10 font-medium" : "border-border text-muted"} disabled:opacity-60`}>{DOW_LONG[d]!.replace("-feira", "")}</button>
          ))}
          {canEditWeekdays && wd.slice().sort().join() !== weekdays.slice().sort().join() && <Button size="sm" onClick={() => run(setWorkingWeekdays(wd))}>Salvar dias</Button>}
        </div>
        {!canEditWeekdays && <p className="mt-1 text-[12px] text-subtle">Alterado por quem administra as configurações.</p>}
      </div>
      <div>
        <p className="mb-2 text-[13px] font-medium">Feriados, fechamentos e aberturas especiais</p>
        {days.length === 0 ? <p className="text-[13px] text-muted">Nenhuma exceção cadastrada. Feriados não cadastrados contam como dia de funcionamento nas metas.</p> : (
          <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
            {days.map((d) => (
              <li key={d.id} className={`flex items-center gap-2 px-3 py-2 text-sm ${d.day < today ? "opacity-60" : ""}`}>
                <span className="w-24 tabular">{formatDate(d.day)}</span><span className="flex-1">{d.description}{d.unit_id ? <span className="ml-2 text-[11px] text-subtle">{units.find((u) => u.id === d.unit_id)?.name}</span> : null}</span>
                <Badge variant={d.is_open ? "info" : "outline"}>{d.is_open ? "Aberta" : "Fechada"}</Badge>
                {canEdit && <ConfirmAction title="Remover data?" description="A data volta a seguir o dia da semana padrão." confirmLabel="Remover"
                  trigger={<Button variant="ghost" size="icon" className="size-8" aria-label="Remover data"><Trash2 /></Button>} onConfirm={async () => { await run(deleteCalendarDay(d.id)); }} />}
              </li>
            ))}
          </ul>
        )}
        {canEdit && (
          <form className="mt-2 grid gap-2 sm:grid-cols-[150px_1fr_auto_auto] sm:items-end" onSubmit={async (e) => {
            e.preventDefault(); const form = e.currentTarget; const f = Object.fromEntries(new FormData(form)) as Record<string, string>;
            setBusy(true); const r = await run(saveCalendarDay({ day: f.day!, description: f.description!, is_open: isOpen, unit_id: f.unit_id ?? "" }), () => form.reset()); setBusy(false);
            if (!r.ok) setErrors(r.fieldErrors ?? {});
          }}>
            <Field label="Data" htmlFor="cal-day" error={errors.day}><Input id="cal-day" name="day" type="date" /></Field>
            <Field label="Descrição" htmlFor="cal-desc" error={errors.description}><Input id="cal-desc" name="description" placeholder="Natal, inventário, domingo antes do Natal…" /></Field>
            <label className="flex h-9 items-center gap-2 text-[13px]"><Switch checked={isOpen} onCheckedChange={setIsOpen} aria-label="Loja aberta nessa data" />{isOpen ? "Aberta" : "Fechada"}</label>
            <Button type="submit" size="sm" loading={busy}><Plus />Adicionar</Button>
            {units.length > 1 && <input type="hidden" name="unit_id" value="" />}
          </form>
        )}
      </div>
    </div>
  );
}

export function TrafficManager({ rows, units, channels, currentUnitId, canCreate, canDelete }: {
  rows: { id: string; day: string; attendances: number; visitors: number | null; unit_id: string; channel_id: string | null; notes: string | null }[];
  units: { id: string; name: string }[]; channels: { id: string; name: string }[]; currentUnitId: string | null; canCreate: boolean; canDelete: boolean;
}) {
  const run = useRun();
  const [busy, setBusy] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  return (
    <div className="grid gap-3">
      {canCreate && (
        <form className="grid gap-2 sm:grid-cols-[150px_1fr_1fr_120px_120px_auto] sm:items-end" onSubmit={async (e) => {
          e.preventDefault(); const form = e.currentTarget; const f = Object.fromEntries(new FormData(form)) as Record<string, string>;
          setBusy(true); const r = await run(saveTraffic({ day: f.day!, unit_id: f.unit_id!, channel_id: f.channel_id, attendances: f.attendances!, visitors: f.visitors, notes: f.notes }), () => form.reset()); setBusy(false);
          if (!r.ok) setErrors(r.fieldErrors ?? {});
        }}>
          <Field label="Data" htmlFor="tr-day" error={errors.day}><Input id="tr-day" name="day" type="date" defaultValue={todayISO()} max={todayISO()} /></Field>
          {units.length > 1 ? <Field label="Unidade" htmlFor="tr-unit"><NativeSelect id="tr-unit" name="unit_id" defaultValue={currentUnitId ?? ""}>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</NativeSelect></Field>
            : <input type="hidden" name="unit_id" value={currentUnitId ?? units[0]?.id ?? ""} />}
          <Field label="Canal (opcional)" htmlFor="tr-ch"><NativeSelect id="tr-ch" name="channel_id" defaultValue=""><option value="">Todos / loja</option>{channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</NativeSelect></Field>
          <Field label="Atendimentos" htmlFor="tr-att" error={errors.attendances}><Input id="tr-att" name="attendances" inputMode="numeric" placeholder="35" /></Field>
          <Field label="Visitantes" htmlFor="tr-vis" hint="opcional"><Input id="tr-vis" name="visitors" inputMode="numeric" /></Field>
          <Button type="submit" size="sm" loading={busy}><Plus />Registrar</Button>
        </form>
      )}
      {rows.length === 0 ? <p className="text-[13px] text-muted">Nenhum registro de fluxo. Sem ele, a taxa de conversão fica indisponível.</p> : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center gap-2 px-3 py-2 text-sm">
              <span className="w-24 tabular">{formatDate(r.day)}</span>
              <span className="flex-1">{r.attendances} atendimentos{r.visitors !== null ? ` · ${r.visitors} visitantes` : ""}<span className="ml-2 text-[11px] text-subtle">{[units.length > 1 ? units.find((u) => u.id === r.unit_id)?.name : null, channels.find((c) => c.id === r.channel_id)?.name].filter(Boolean).join(" · ")}</span></span>
              {canDelete && <ConfirmAction title="Remover registro?" description="A conversão desse dia deixa de ser calculada." confirmLabel="Remover"
                trigger={<Button variant="ghost" size="icon" className="size-8" aria-label="Remover registro"><Trash2 /></Button>} onConfirm={async () => { await run(deleteTraffic(r.id)); }} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
