"use client";
import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { saveStockSettings } from "@/modules/estoque/actions";
import { useStockRun } from "@/modules/estoque/ui/form";

export function StockSettingsForm({ values, canEdit, dre, minMargin }: { values: Record<string, unknown>; canEdit: boolean; dre: number | null; minMargin: number | null }) {
  const run = useStockRun();
  const [busy, setBusy] = React.useState(false);
  const v = (k: string, d: string) => (values[k] === null || values[k] === undefined ? d : String(values[k]).replace(".", ","));
  return (
    <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); setBusy(true); await run(saveStockSettings(Object.fromEntries(new FormData(e.currentTarget)))); setBusy(false); }}>
      <fieldset disabled={!canEdit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Cobertura alvo (dias de venda em estoque)" htmlFor="ss-cov" hint="Quanto estoque manter de cada produto que vende"><Input id="ss-cov" name="stock_target_coverage_days" defaultValue={v("stock_target_coverage_days", "45")} inputMode="numeric" /></Field>
        <Field label="Prazo de reposição (dias)" htmlFor="ss-lead" hint="Do pedido à peça na loja"><Input id="ss-lead" name="stock_lead_time_days" defaultValue={v("stock_lead_time_days", "20")} inputMode="numeric" /></Field>
        <Field label="Custos variáveis sobre a venda (%)" htmlFor="ss-var" hint={`Impostos + taxas de cartão + comissões. Vazio = DRE dos últimos 90 dias${dre !== null ? ` (hoje ${String(dre).replace(".", ",")}%)` : " (sem dados no DRE)"}.`}>
          <Input id="ss-var" name="stock_variable_cost_pct" defaultValue={v("stock_variable_cost_pct", "")} inputMode="decimal" placeholder="Ex.: 12" /></Field>
        <Field label="Estoque parado a partir de (dias sem venda)" htmlFor="ss-stale" hint="Compartilhado com o Marketing"><Input id="ss-stale" name="stale_stock_days" defaultValue={v("stale_stock_days", "60")} inputMode="numeric" /></Field>
      </fieldset>
      <p className="text-[12px] text-muted">Margem de contribuição mínima para descontos: {minMargin === null ? "—" : `${String(minMargin).replace(".", ",")}%`}, definida em <Link href="/marketing/identidade" className="underline">Marketing</Link> para que campanhas e liquidações sigam a mesma régua.</p>
      {canEdit ? <div className="flex justify-end"><Button type="submit" loading={busy}>Salvar</Button></div> : <p className="text-[12px] text-muted">Somente proprietários e administradores alteram as regras.</p>}
    </form>
  );
}
