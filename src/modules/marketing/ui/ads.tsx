"use client";
import * as React from "react";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { adMetrics, sumResults } from "@/lib/marketing/ads";
import { formatBRL, formatDate, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { MkFormDialog, type FieldDef } from "./mk-form";
import { DeleteButton } from "./status-actions";

const PLAT: Record<string, string> = { meta: "Meta (Instagram/Facebook)", google: "Google", tiktok: "TikTok", pinterest: "Pinterest", outro: "Outra" };
const adFields = (campaigns: [string, string][]): FieldDef[] => [
  { name: "name", label: "Nome", span: 2 }, { name: "platform", label: "Plataforma", type: "select", options: Object.entries(PLAT) },
  { name: "objective", label: "Objetivo", type: "select", options: [["vendas", "Vendas"], ["mensagens", "Mensagens (WhatsApp)"], ["trafego", "Tráfego"], ["alcance", "Alcance"], ["engajamento", "Engajamento"], ["leads", "Leads"]] },
  { name: "status", label: "Situação", type: "select", options: [["planejada", "Planejada"], ["ativa", "Ativa"], ["pausada", "Pausada"], ["encerrada", "Encerrada"]] },
  { name: "campaign_id", label: "Campanha", type: "select", options: campaigns, allowEmpty: true }, { name: "start_date", label: "Início", type: "date" }, { name: "end_date", label: "Fim", type: "date" },
  { name: "daily_budget", label: "Orçamento diário (R$)", type: "money" }, { name: "audience", label: "Público", type: "textarea", rows: 2 }, { name: "creative", label: "Criativo", type: "textarea", rows: 2 },
  { name: "notes", label: "Observações", type: "textarea", rows: 2 },
];
const resultFields: FieldDef[] = [
  { name: "ad_campaign_id", label: "", type: "hidden" }, { name: "period_start", label: "De", type: "date" }, { name: "period_end", label: "Até", type: "date" },
  { name: "spend", label: "Investimento (R$)", type: "money" }, { name: "reach", label: "Alcance", type: "number" }, { name: "impressions", label: "Impressões", type: "number" },
  { name: "clicks", label: "Cliques", type: "number" }, { name: "leads", label: "Leads/conversas", type: "number" }, { name: "conversions", label: "Conversões (vendas)", type: "number" },
  { name: "revenue", label: "Receita atribuída (R$)", type: "money" }, { name: "notes", label: "Observações", type: "textarea", rows: 2 },
];
export interface AdRow { id: string; name: string; platform: string; objective: string; status: string; campaign_id: string | null; campaign: string | null; start_date: string | null; end_date: string | null;
  daily_budget: number | null; audience: string | null; creative: string | null; notes: string | null;
  results: { id: string; period_start: string; period_end: string; spend: number; reach: number | null; impressions: number | null; clicks: number | null; leads: number | null; conversions: number | null; revenue: number | null; notes: string | null }[] }

const fmt = (v: number | null, f: (n: number) => string) => (v === null || !isFinite(v) ? "—" : f(v));
const dec = (n: number) => n.toFixed(2).replace(".", ",");

export function AdsView({ rows, campaigns, mcPct, canCreate, canEdit }: { rows: AdRow[]; campaigns: [string, string][]; mcPct: number | null; canCreate: boolean; canEdit: boolean }) {
  const [form, setForm] = React.useState<{ kind: "ad" | "res"; row?: object | null; defaults?: Record<string, unknown> } | null>(null);
  return (
    <div>
      <div className="mb-2 flex justify-end">{canCreate && <Button size="sm" onClick={() => setForm({ kind: "ad", row: null, defaults: { platform: "meta", objective: "vendas", status: "planejada" } })}><Plus />Nova campanha de anúncios</Button>}</div>
      {rows.length === 0 ? <EmptyState compact title="Nenhuma campanha de tráfego registrada" description="Registre as campanhas e lance os resultados por período a partir do gerenciador de anúncios." /> : (
        <div className="grid gap-3">
          {rows.map((a) => {
            const t = sumResults(a.results), m = adMetrics(t, mcPct);
            return (
              <div key={a.id} className="rounded-lg border border-border bg-surface p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="flex-1 font-medium">{a.name} <span className="text-[12px] font-normal text-muted">· {PLAT[a.platform]} · {a.objective}{a.campaign ? ` · ${a.campaign}` : ""}{a.start_date ? ` · ${formatDate(a.start_date)}${a.end_date ? ` a ${formatDate(a.end_date)}` : ""}` : ""}</span></p>
                  <Badge variant={a.status === "ativa" ? "info" : "outline"}>{a.status}</Badge>
                  {m.verdict !== "sem_dados" && <Badge variant={m.verdict === "lucro" ? "success" : "danger"}>{m.verdict === "lucro" ? "Paga a si mesma" : "Abaixo do equilíbrio"}</Badge>}
                  {canCreate && <Button size="sm" variant="outline" onClick={() => setForm({ kind: "res", row: null, defaults: { ad_campaign_id: a.id } })}><Plus />Lançar resultado</Button>}
                  {canEdit && <Button size="sm" variant="ghost" onClick={() => setForm({ kind: "ad", row: a })}><Pencil />Editar</Button>}
                  {canEdit && <DeleteButton entity="ad_campaigns" id={a.id} label="campanha de anúncios" />}
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-[12px] sm:grid-cols-6 lg:grid-cols-11">
                  {[["Investimento", formatBRL(t.spend)], ["Alcance", fmt(t.reach, formatNumber)], ["Impressões", fmt(t.impressions, formatNumber)], ["Cliques", fmt(t.clicks, formatNumber)],
                    ["CTR", fmt(m.ctr, (v) => `${dec(v)}%`)], ["CPC", fmt(m.cpc, formatBRL)], ["CPM", fmt(m.cpm, formatBRL)], ["Leads", fmt(t.leads, formatNumber)], ["Conversões", fmt(t.conversions, formatNumber)],
                    ["CAC", fmt(m.cac, formatBRL)], ["Receita", fmt(t.revenue, formatBRL)]].map(([l, v]) => (
                    <div key={l} className="rounded-md bg-surface-2/60 p-2"><p className="text-muted">{l}</p><p className="font-medium tabular">{v}</p></div>))}
                </div>
                <div className={cn("mt-2 rounded-md p-2 text-[13px]", m.verdict === "prejuizo" ? "bg-danger/8" : m.verdict === "lucro" ? "bg-success/8" : "bg-surface-2/60")}>
                  ROAS <strong className="tabular">{fmt(m.roas, dec)}</strong>
                  {m.breakEvenRoas !== null ? <> · equilíbrio <strong className="tabular">{dec(m.breakEvenRoas)}</strong> · margem gerada {fmt(m.contribution, formatBRL)} · resultado após anúncios <strong className="tabular">{fmt(m.resultAfterAds, formatBRL)}</strong></>
                    : " · sem margem de contribuição conhecida, não dá para dizer se a campanha se paga"}
                </div>
                {a.results.length > 0 && (
                  <details className="mt-2 text-[12px]"><summary className="cursor-pointer text-muted">{a.results.length} lançamento(s)</summary>
                    <ul className="mt-1 divide-y divide-border">{a.results.map((r) => (
                      <li key={r.id} className="flex items-center gap-2 py-1.5"><span className="flex-1 tabular">{formatDate(r.period_start)} a {formatDate(r.period_end)}</span>
                        <span className="tabular">{formatBRL(r.spend)}{r.revenue !== null ? ` → ${formatBRL(r.revenue)}` : ""}</span>
                        {canEdit && <Button size="icon" variant="ghost" className="size-7" aria-label="Editar lançamento" onClick={() => setForm({ kind: "res", row: { ...r, ad_campaign_id: a.id } })}><Pencil /></Button>}
                        {canEdit && <DeleteButton entity="ad_results" id={r.id} label="lançamento" />}</li>))}</ul></details>
                )}
              </div>
            );
          })}
        </div>
      )}
      <MkFormDialog entity={form?.kind === "res" ? "ad_results" : "ad_campaigns"} title={form?.kind === "res" ? "Resultado do período" : "Campanha de anúncios"}
        fields={form?.kind === "res" ? resultFields : adFields(campaigns)} columns={form?.kind === "res" ? 3 : 2} row={form?.row as never} defaults={form?.defaults}
        open={form !== null} onOpenChange={(o) => !o && setForm(null)} />
    </div>
  );
}
