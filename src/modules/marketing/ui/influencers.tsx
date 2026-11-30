"use client";
import * as React from "react";
import Link from "next/link";
import { FileText, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { formatBRL, formatDate, formatNumber } from "@/lib/format";
import { AttachmentsDialog } from "@/modules/financeiro/ui/attachments-dialog";
import { setMkStatus } from "@/modules/marketing/actions";
import { MkFormDialog, type FieldDef } from "./mk-form";
import { DeleteButton, useMkRun } from "./status-actions";

type Opt = [string, string];
export const influencerFields: FieldDef[] = [
  { name: "name", label: "Nome" }, { name: "instagram", label: "Instagram", placeholder: "@perfil" }, { name: "phone", label: "Telefone/WhatsApp" }, { name: "email", label: "E-mail" },
  { name: "city", label: "Cidade" }, { name: "followers", label: "Seguidores", type: "number" }, { name: "avg_reach", label: "Alcance médio por story/post", type: "number" },
  { name: "niche", label: "Nicho", placeholder: "Maternidade, moda infantil, família" }, { name: "fee_reference", label: "Valor de referência (R$)", type: "money" },
  { name: "accepts_barter", label: "Aceita permuta", type: "checkbox" },
  { name: "audience", label: "Público", type: "textarea", rows: 2, placeholder: "Perfil do público, faixa etária, cidade, % mães" },
  { name: "fee_notes", label: "Valores e condições", type: "textarea", rows: 2 }, { name: "notes", label: "Observações", type: "textarea", rows: 2 },
];
const partnershipFields = (campaigns: Opt[]): FieldDef[] => [
  { name: "influencer_id", label: "", type: "hidden" }, { name: "campaign_id", label: "Campanha", type: "select", options: campaigns, allowEmpty: true },
  { name: "kind", label: "Tipo", type: "select", options: [["permuta", "Permuta"], ["paga", "Paga"], ["mista", "Paga + permuta"]] },
  { name: "status", label: "Situação", type: "select", options: [["negociacao", "Em negociação"], ["fechada", "Fechada"], ["em_entrega", "Em entrega"], ["concluida", "Concluída"], ["cancelada", "Cancelada"]] },
  { name: "start_date", label: "Início", type: "date" }, { name: "end_date", label: "Fim", type: "date" },
  { name: "fee", label: "Cachê (R$)", type: "money" }, { name: "barter_value", label: "Valor das peças em permuta (R$)", type: "money" },
  { name: "barter_description", label: "Peças da permuta", type: "textarea", rows: 2 }, { name: "coupon_code", label: "Cupom" }, { name: "contract_signed", label: "Contrato assinado", type: "checkbox" },
  { name: "reach", label: "Alcance", type: "number" }, { name: "impressions", label: "Impressões", type: "number" }, { name: "engagements", label: "Interações", type: "number" },
  { name: "link_clicks", label: "Cliques no link", type: "number" }, { name: "coupon_orders", label: "Pedidos com cupom", type: "number" }, { name: "attributed_revenue", label: "Receita atribuída (R$)", type: "money" },
  { name: "results_notes", label: "Resultados e aprendizados", type: "textarea", rows: 2 }, { name: "notes", label: "Observações", type: "textarea", rows: 2 },
];
const deliverableFields: FieldDef[] = [
  { name: "partnership_id", label: "", type: "hidden" }, { name: "description", label: "Entrega", span: 2, placeholder: "3 stories com link + 1 reels" },
  { name: "format", label: "Formato", placeholder: "Stories, Reels, Feed" }, { name: "due_date", label: "Prazo", type: "date" }, { name: "url", label: "Link (quando entregue)" },
];
const PST: Record<string, string> = { negociacao: "Em negociação", fechada: "Fechada", em_entrega: "Em entrega", concluida: "Concluída", cancelada: "Cancelada" };

export interface InfluencerRow { id: string; name: string; instagram: string | null; phone: string | null; email: string | null; city: string | null; followers: number | null; avg_reach: number | null;
  niche: string | null; audience: string | null; fee_reference: number | null; fee_notes: string | null; accepts_barter: boolean; notes: string | null; active: boolean }
export interface PartnershipRow { id: string; influencer_id: string; campaign_id: string | null; campaign: string | null; kind: string; status: string; start_date: string | null; end_date: string | null;
  fee: number; barter_value: number; barter_description: string | null; coupon_code: string | null; contract_signed: boolean; reach: number | null; impressions: number | null; engagements: number | null;
  link_clicks: number | null; coupon_orders: number | null; attributed_revenue: number | null; results_notes: string | null; notes: string | null;
  deliverables: { id: string; description: string; format: string | null; due_date: string | null; delivered_at: string | null; url: string | null; status: string }[] }

export function InfluencersView({ rows, partnerships, campaigns, selectedId, orgId, today, canCreate, canEdit }: {
  rows: InfluencerRow[]; partnerships: PartnershipRow[]; campaigns: Opt[]; selectedId?: string; orgId: string; today: string; canCreate: boolean; canEdit: boolean;
}) {
  const run = useMkRun();
  const sel = rows.find((r) => r.id === selectedId) ?? rows[0];
  const [form, setForm] = React.useState<{ kind: "inf" | "par" | "del"; row?: object | null; defaults?: Record<string, unknown> } | null>(null);
  const [files, setFiles] = React.useState<string | null>(null);
  const mine = partnerships.filter((p) => p.influencer_id === sel?.id);
  const totalInvest = mine.filter((p) => p.status !== "cancelada").reduce((a, p) => a + p.fee + p.barter_value, 0);
  const totalRev = mine.reduce((a, p) => a + (p.attributed_revenue ?? 0), 0);
  return (
    <div className="grid gap-3 lg:grid-cols-[300px_1fr]">
      <div>
        {canCreate && <Button size="sm" className="mb-2 w-full" onClick={() => setForm({ kind: "inf", row: null, defaults: { accepts_barter: true } })}><Plus />Nova influenciadora</Button>}
        {rows.length === 0 ? <p className="text-[13px] text-muted">Nenhuma influenciadora cadastrada.</p> : (
          <ul className="divide-y divide-border rounded-lg border border-border bg-surface">{rows.map((r) => {
            const late = partnerships.filter((p) => p.influencer_id === r.id).flatMap((p) => p.deliverables).filter((d) => d.status === "pendente" && d.due_date && d.due_date < today).length;
            return (<li key={r.id}><Link href={`?id=${r.id}`} className={`block px-3 py-2 text-sm hover:bg-surface-2 ${sel?.id === r.id ? "bg-surface-2" : ""}`}>
              <p className="font-medium">{r.name}{!r.active && <span className="ml-1 text-[11px] text-subtle">inativa</span>}</p>
              <p className="text-[12px] text-muted">{r.instagram ?? "—"}{r.followers ? ` · ${formatNumber(r.followers)} seguidores` : ""}{late ? <span className="text-danger"> · {late} atrasada(s)</span> : null}</p></Link></li>);
          })}</ul>
        )}
      </div>
      {sel ? (
        <div className="grid content-start gap-3">
          <div className="rounded-lg border border-border bg-surface p-4">
            <div className="flex items-start justify-between gap-2">
              <div><p className="text-base font-semibold">{sel.name}</p>
                <p className="text-[13px] text-muted">{[sel.instagram, sel.city, sel.niche].filter(Boolean).join(" · ") || "—"}</p></div>
              <div className="flex gap-1">{canEdit && <Button size="sm" variant="outline" onClick={() => setForm({ kind: "inf", row: sel })}><Pencil />Editar</Button>}{canEdit && <DeleteButton entity="influencers" id={sel.id} label="influenciadora" />}</div>
            </div>
            <div className="mt-3 grid gap-3 text-[13px] sm:grid-cols-4">
              <div><p className="text-[12px] text-muted">Seguidores</p><p>{sel.followers ? formatNumber(sel.followers) : "—"}</p></div>
              <div><p className="text-[12px] text-muted">Alcance médio</p><p>{sel.avg_reach ? formatNumber(sel.avg_reach) : "—"}</p></div>
              <div><p className="text-[12px] text-muted">Valor de referência</p><p>{sel.fee_reference !== null ? formatBRL(sel.fee_reference) : "—"}{sel.accepts_barter ? " · aceita permuta" : ""}</p></div>
              <div><p className="text-[12px] text-muted">Contato</p><p>{[sel.phone, sel.email].filter(Boolean).join(" · ") || "—"}</p></div>
              {sel.audience && <div className="sm:col-span-4"><p className="text-[12px] text-muted">Público</p><p className="whitespace-pre-wrap">{sel.audience}</p></div>}
              {sel.fee_notes && <div className="sm:col-span-4"><p className="text-[12px] text-muted">Valores e condições</p><p className="whitespace-pre-wrap">{sel.fee_notes}</p></div>}
            </div>
            <p className="mt-3 text-[12px] text-subtle">Histórico: {mine.length} parceria(s) · investimento {formatBRL(totalInvest)} · receita atribuída {formatBRL(totalRev)}{totalInvest > 0 && totalRev > 0 ? ` · ${(totalRev / totalInvest).toFixed(1).replace(".", ",")}x` : ""}</p>
          </div>
          <div className="flex items-center justify-between"><p className="text-sm font-medium">Parcerias</p>{canCreate && <Button size="sm" variant="outline" onClick={() => setForm({ kind: "par", row: null, defaults: { influencer_id: sel.id, kind: "permuta", status: "negociacao" } })}><Plus />Nova parceria</Button>}</div>
          {mine.length === 0 ? <p className="text-[13px] text-muted">Nenhuma parceria registrada.</p> : mine.map((p) => (
            <div key={p.id} className="rounded-lg border border-border bg-surface p-4 text-[13px]">
              <div className="flex flex-wrap items-center gap-2">
                <p className="flex-1 font-medium">{p.campaign ?? "Sem campanha"} <span className="font-normal text-muted">· {p.kind} · {p.start_date ? formatDate(p.start_date) : "sem data"}{p.end_date ? ` a ${formatDate(p.end_date)}` : ""}</span></p>
                <Badge variant={p.status === "concluida" ? "success" : p.status === "cancelada" ? "default" : "info"}>{PST[p.status]}</Badge>
                {p.contract_signed ? <Badge variant="success">Contrato assinado</Badge> : p.kind !== "permuta" && <Badge variant="warning">Sem contrato</Badge>}
                <Button size="sm" variant="ghost" onClick={() => setFiles(p.id)}><FileText />Contrato e arquivos</Button>
                {canEdit && <Button size="sm" variant="ghost" onClick={() => setForm({ kind: "par", row: p })}><Pencil />Editar</Button>}
              </div>
              <p className="mt-1 text-muted">Investimento {formatBRL(p.fee + p.barter_value)}{p.barter_description ? ` · permuta: ${p.barter_description}` : ""}{p.coupon_code ? ` · cupom ${p.coupon_code}` : ""}</p>
              <p className="mt-1 text-muted">Resultados: {[p.reach && `alcance ${formatNumber(p.reach)}`, p.engagements && `${formatNumber(p.engagements)} interações`, p.link_clicks && `${formatNumber(p.link_clicks)} cliques`,
                p.coupon_orders && `${p.coupon_orders} pedidos`, p.attributed_revenue !== null && `receita ${formatBRL(p.attributed_revenue)}`].filter(Boolean).join(" · ") || "não registrados"}</p>
              <div className="mt-2 border-t border-border pt-2">
                <div className="mb-1 flex items-center justify-between"><p className="text-[12px] font-medium text-muted">Entregas</p>
                  {canCreate && <Button size="sm" variant="ghost" onClick={() => setForm({ kind: "del", row: null, defaults: { partnership_id: p.id } })}><Plus />Entrega</Button>}</div>
                {p.deliverables.length === 0 ? <p className="text-[12px] text-subtle">Nenhuma entrega combinada.</p> : (
                  <ul className="space-y-1">{p.deliverables.map((d) => {
                    const late = d.status === "pendente" && d.due_date && d.due_date < today;
                    return (<li key={d.id} className="flex items-center gap-2">
                      <input type="checkbox" checked={d.status === "entregue"} disabled={!canEdit || d.status === "cancelada"} aria-label={`Entregue: ${d.description}`}
                        onChange={(e) => run(setMkStatus("influencer_deliverables", d.id, e.target.checked ? "entregue" : "pendente"))} />
                      <span className={`flex-1 ${d.status === "entregue" ? "text-subtle line-through" : ""}`}>{d.description}{d.format ? ` · ${d.format}` : ""}</span>
                      {d.url && <a href={d.url} target="_blank" rel="noopener noreferrer" className="underline">link</a>}
                      {d.due_date && <span className={`tabular ${late ? "text-danger" : "text-muted"}`}>{formatDate(d.due_date)}{late ? " · atrasada" : ""}</span>}
                      {canEdit && <DeleteButton entity="influencer_deliverables" id={d.id} label="entrega" />}</li>);
                  })}</ul>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : <p className="text-[13px] text-muted">Cadastre influenciadoras para acompanhar parcerias, permutas, entregas e resultados.</p>}
      <MkFormDialog entity={form?.kind === "inf" ? "influencers" : form?.kind === "par" ? "influencer_partnerships" : "influencer_deliverables"}
        title={form?.kind === "inf" ? "Influenciadora" : form?.kind === "par" ? "Parceria" : "Entrega"}
        fields={form?.kind === "inf" ? influencerFields : form?.kind === "par" ? partnershipFields(campaigns) : deliverableFields} columns={form?.kind === "par" ? 3 : 2}
        row={form?.row as never} defaults={form?.defaults} open={form !== null} onOpenChange={(o) => !o && setForm(null)} />
      <Dialog open={files !== null} onOpenChange={(o) => !o && setFiles(null)}>
        {files && <DialogContent title="Contrato e arquivos da parceria" className="max-w-2xl">
          <AttachmentsDialog orgId={orgId} entryId={files} entityType="influencer_partnership" canEdit={canCreate} categories={[["contrato", "Contrato"], ["briefing", "Briefing"], ["print", "Prints de resultado"], ["outro", "Outro"]]} />
        </DialogContent>}
      </Dialog>
    </div>
  );
}
