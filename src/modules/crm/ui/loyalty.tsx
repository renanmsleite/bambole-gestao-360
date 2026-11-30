"use client";
import * as React from "react";
import { Check, Pause, Plus, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/ui/confirm";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { todayISO } from "@/lib/format";
import { removeCoupon, saveLoyaltyProgram, setCouponStatus, setLoyaltyStatus } from "@/modules/crm/actions";
import { CrmFormButton, useCrmRun } from "@/modules/crm/ui/form";

type Program = Record<string, unknown> | null;
const v = (p: Program, k: string, d: string) => (p?.[k] === null || p?.[k] === undefined ? d : String(p[k]).replace(".", ","));

export function ProgramForm({ program, canEdit }: { program: Program; canEdit: boolean }) {
  const run = useCrmRun();
  const [pts, setPts] = React.useState(Boolean(program?.points_enabled));
  const [cb, setCb] = React.useState(Boolean(program?.cashback_enabled));
  const [busy, setBusy] = React.useState(false);
  return (
    <form className="grid gap-4" onSubmit={async (e) => {
      e.preventDefault(); const f: Record<string, unknown> = Object.fromEntries(new FormData(e.currentTarget)); f.points_enabled = pts; f.cashback_enabled = cb;
      setBusy(true); await run(saveLoyaltyProgram(f)); setBusy(false);
    }}>
      <fieldset disabled={!canEdit} className="grid gap-4 lg:grid-cols-2">
        <div className="grid gap-3 rounded-lg border border-border p-3">
          <label className="flex items-center gap-2 text-sm font-medium"><Switch checked={pts} onCheckedChange={setPts} aria-label="Pontos" />Pontos</label>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Pontos por R$ 1" htmlFor="lp-ppr"><Input id="lp-ppr" name="points_per_real" defaultValue={v(program, "points_per_real", "1")} inputMode="decimal" /></Field>
            <Field label="Valor de 1 ponto (R$)" htmlFor="lp-pv" hint="0,05 = 100 pontos valem R$ 5"><Input id="lp-pv" name="point_value" defaultValue={v(program, "point_value", "0,05")} inputMode="decimal" /></Field>
            <Field label="Validade (dias)" htmlFor="lp-pvd"><Input id="lp-pvd" name="points_validity_days" defaultValue={v(program, "points_validity_days", "365")} inputMode="numeric" /></Field>
            <Field label="Resgate mínimo (pontos)" htmlFor="lp-min"><Input id="lp-min" name="min_points_redeem" defaultValue={v(program, "min_points_redeem", "100")} inputMode="numeric" /></Field>
          </div>
        </div>
        <div className="grid gap-3 rounded-lg border border-border p-3">
          <label className="flex items-center gap-2 text-sm font-medium"><Switch checked={cb} onCheckedChange={setCb} aria-label="Cashback" />Cashback</label>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Cashback (%)" htmlFor="lp-cbp"><Input id="lp-cbp" name="cashback_pct" defaultValue={v(program, "cashback_pct", "5")} inputMode="decimal" /></Field>
            <Field label="Validade (dias)" htmlFor="lp-cbv"><Input id="lp-cbv" name="cashback_validity_days" defaultValue={v(program, "cashback_validity_days", "90")} inputMode="numeric" /></Field>
            <Field label="Compra mínima (R$)" htmlFor="lp-cbm"><Input id="lp-cbm" name="cashback_min_purchase" defaultValue={v(program, "cashback_min_purchase", "0")} inputMode="decimal" /></Field>
            <Field label="Uso máximo por compra (%)" htmlFor="lp-mr" hint="Limite do total pago com benefícios"><Input id="lp-mr" name="max_redeem_pct" defaultValue={v(program, "max_redeem_pct", "30")} inputMode="decimal" /></Field>
          </div>
        </div>
        <Field label="Benefícios VIP (não financeiros)" htmlFor="lp-vip" hint="Ex.: pré-venda de coleção, reserva de peças, embrulho especial" className="lg:col-span-1"><Textarea id="lp-vip" name="vip_benefits" rows={3} defaultValue={v(program, "vip_benefits", "")} /></Field>
        <Field label="Regulamento" htmlFor="lp-rules" className="lg:col-span-1"><Textarea id="lp-rules" name="rules_text" rows={3} defaultValue={v(program, "rules_text", "")} /></Field>
      </fieldset>
      {canEdit && <div className="flex justify-end"><Button type="submit" loading={busy}>Salvar regras</Button></div>}
    </form>
  );
}

export function ProgramStatusButtons({ status, isOwner, canEdit }: { status: string; isOwner: boolean; canEdit: boolean }) {
  const run = useCrmRun();
  return (
    <div className="flex flex-wrap gap-2">
      {canEdit && ["rascunho", "pausado"].includes(status) && !isOwner && <Button size="sm" variant="outline" onClick={() => run(setLoyaltyStatus("aguardando_aprovacao"))}><Send />Enviar para aprovação</Button>}
      {isOwner && status !== "ativo" && <ConfirmAction title="Ativar programa de fidelidade?" confirmLabel="Ativar"
        description="A partir de agora, vendas com cliente identificado acumulam pontos e/ou cashback conforme as regras salvas. Isso gera um passivo com clientes."
        onConfirm={() => run(setLoyaltyStatus("ativo")).then(() => undefined)} trigger={<Button size="sm"><Check />Aprovar e ativar</Button>} />}
      {canEdit && status === "ativo" && <Button size="sm" variant="outline" onClick={() => run(setLoyaltyStatus("pausado"))}><Pause />Pausar</Button>}
    </div>
  );
}

export function NewCouponButton({ segments }: { segments: { id: string; name: string }[] }) {
  return <CrmFormButton action="coupon" title="Novo cupom (rascunho)" defaults={{ kind: "percentual", valid_from: todayISO() }} trigger={<Button size="sm"><Plus />Novo cupom</Button>} fields={[
    { name: "code", label: "Código", placeholder: "VOLTA10" }, { name: "kind", label: "Tipo", type: "select", options: [["percentual", "Percentual"], ["valor", "Valor fixo"], ["brinde", "Brinde"]] },
    { name: "value", label: "Valor (% ou R$)", type: "money" }, { name: "min_purchase", label: "Compra mínima (R$)", type: "money" },
    { name: "valid_from", label: "Início", type: "date" }, { name: "valid_until", label: "Fim", type: "date" },
    { name: "max_uses", label: "Limite de usos", type: "number", hint: "Vazio = sem limite" }, { name: "segment_id", label: "Público (segmento)", type: "select", allowEmpty: true, options: segments.map((s) => [s.id, s.name]) },
    { name: "description", label: "Descrição / regras", type: "textarea", rows: 2 },
  ]} />;
}

export function CouponActions({ id, status, isOwner }: { id: string; status: string; isOwner: boolean }) {
  const run = useCrmRun();
  return (
    <div className="flex gap-1">
      {isOwner && status === "rascunho" && <Button size="sm" onClick={() => run(setCouponStatus(id, "ativo"))}><Check />Ativar</Button>}
      {status === "ativo" && <Button size="sm" variant="outline" onClick={() => run(setCouponStatus(id, "encerrado"))}>Encerrar</Button>}
      {status === "rascunho" && <ConfirmAction danger title="Excluir cupom?" description="Só rascunhos podem ser excluídos." confirmLabel="Excluir" onConfirm={() => run(removeCoupon(id)).then(() => undefined)}
        trigger={<Button size="sm" variant="ghost" aria-label="Excluir"><Trash2 /></Button>} />}
    </div>
  );
}
