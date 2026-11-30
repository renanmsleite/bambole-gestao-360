"use client";
import * as React from "react";
import Link from "next/link";
import { Pencil, Plus, Sparkles, Paperclip } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { AttachmentsDialog, MEDIA_TYPES } from "@/modules/financeiro/ui/attachments-dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { formatBRL, formatDate, formatDateTime } from "@/lib/format";
import { MkFormDialog, type FieldDef } from "./mk-form";
import { ApprovalButtons, DeleteButton } from "./status-actions";

const KIND: Record<string, string> = { oferta: "Oferta", lancamento: "Lançamento exclusivo", relacionamento: "Relacionamento", conteudo: "Conteúdo", aquecimento: "Aquecimento", aquisicao: "Aquisição de membros", enquete: "Enquete", outro: "Outro" };
const ST: Record<string, { l: string; v: "outline" | "warning" | "success" | "danger" | "default" }> = { rascunho: { l: "Rascunho", v: "outline" }, em_aprovacao: { l: "Em aprovação", v: "warning" },
  aprovado: { l: "Aprovada", v: "success" }, reprovado: { l: "Reprovada", v: "danger" }, enviado: { l: "Enviada", v: "default" }, cancelado: { l: "Cancelada", v: "default" } };
const msgFields = (campaigns: [string, string][]): FieldDef[] => [
  { name: "title", label: "Título interno", span: 2 }, { name: "planned_at", label: "Data e hora planejada", type: "datetime" },
  { name: "kind", label: "Tipo", type: "select", options: Object.entries(KIND) }, { name: "campaign_id", label: "Campanha", type: "select", options: campaigns, allowEmpty: true },
  { name: "offer_valid_until", label: "Oferta válida até", type: "date", hint: "Depois dessa data a condição não pode ser comunicada." },
  { name: "content", label: "Mensagem", type: "textarea", rows: 6 }, { name: "notes", label: "Observações", type: "textarea", rows: 2 },
];
export const snapshotFields: FieldDef[] = [
  { name: "day", label: "Data", type: "date" }, { name: "members", label: "Membros no grupo", type: "number" }, { name: "joins", label: "Entraram desde o último registro", type: "number" },
  { name: "leaves", label: "Saíram desde o último registro", type: "number" }, { name: "notes", label: "Observações", type: "textarea", rows: 2 },
];
export interface VipRow { id: string; title: string; planned_at: string; kind: string; content: string; campaign_id: string | null; offer_valid_until: string | null; status: string; sent_at: string | null;
  members_at_send: number | null; clicks: number | null; replies: number | null; orders: number | null; revenue: number | null; notes: string | null }

export function VipMessages({ rows, campaigns, canEdit, canApprove, canCreate, today, orgId }: { rows: VipRow[]; campaigns: [string, string][]; canEdit: boolean; canApprove: boolean; canCreate: boolean; today: string; orgId?: string }) {
  const [editing, setEditing] = React.useState<VipRow | "new" | null>(null);
  const [tab, setTab] = React.useState<"plano" | "historico">("plano");
  const list = tab === "plano" ? rows.filter((r) => !["enviado", "cancelado"].includes(r.status)).sort((a, b) => a.planned_at.localeCompare(b.planned_at)) : rows.filter((r) => r.status === "enviado");
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1 text-[13px]">{([["plano", "Planejamento"], ["historico", "Histórico de envios"]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`rounded-md px-3 py-1.5 ${tab === k ? "bg-surface-2 font-medium" : "text-muted hover:bg-surface-2"}`}>{l}</button>))}</div>
        <div className="flex gap-1">
          {canCreate && <Button asChild size="sm" variant="outline"><Link href="/marketing/copys?tipo=grupo_vip"><Sparkles />Escrever com IA</Link></Button>}
          {canCreate && <Button size="sm" onClick={() => setEditing("new")}><Plus />Planejar mensagem</Button>}
        </div>
      </div>
      {list.length === 0 ? <EmptyState compact title={tab === "plano" ? "Nenhuma mensagem planejada" : "Nenhum envio registrado"} /> : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
          {list.map((m) => {
            const expired = m.offer_valid_until && m.offer_valid_until < today && m.status !== "enviado";
            return (
              <li key={m.id} className="grid gap-1 px-3 py-2.5 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="w-32 text-[12px] tabular text-muted">{formatDateTime(m.status === "enviado" ? m.sent_at : m.planned_at)}</span>
                  <span className="flex-1 font-medium">{m.title}</span><span className="text-[12px] text-muted">{KIND[m.kind]}</span>
                  {expired && <Badge variant="danger">Oferta vencida</Badge>}<Badge variant={ST[m.status]?.v}>{ST[m.status]?.l}</Badge>
                  <ApprovalButtons entity="vip_messages" id={m.id} status={m.status} canEdit={canEdit} canApprove={canApprove} finalStatus="enviado" finalLabel="Marcar como enviada" />
                  {canEdit && m.status !== "enviado" && <Button variant="ghost" size="icon" className="size-8" aria-label="Editar" onClick={() => setEditing(m)}><Pencil /></Button>}
                  {orgId && <VipMaterials orgId={orgId} id={m.id} canEdit={canEdit} />}
                  {canEdit && <DeleteButton entity="vip_messages" id={m.id} label="mensagem" />}
                </div>
                <p className="line-clamp-2 whitespace-pre-wrap text-[13px] text-muted">{m.content}</p>
                {m.status === "enviado" && <p className="text-[12px] text-subtle">{[m.members_at_send !== null && `${m.members_at_send} membros`, m.clicks !== null && `${m.clicks} cliques`, m.replies !== null && `${m.replies} respostas`,
                  m.orders !== null && `${m.orders} pedidos`, m.revenue !== null && formatBRL(m.revenue)].filter(Boolean).join(" · ") || "sem métricas registradas"}{m.offer_valid_until ? ` · oferta até ${formatDate(m.offer_valid_until)}` : ""}</p>}
              </li>);
          })}
        </ul>
      )}
      <MkFormDialog entity="vip_messages" title={editing && editing !== "new" ? "Editar mensagem" : "Planejar mensagem"} fields={msgFields(campaigns)} row={editing && editing !== "new" ? editing : null}
        defaults={{ kind: "oferta" }} open={editing !== null} onOpenChange={(o) => !o && setEditing(null)} />
    </div>
  );
}

export function SnapshotButton() {
  const [open, setOpen] = React.useState(false);
  return (<>
    <Button size="sm" variant="outline" onClick={() => setOpen(true)}><Plus />Registrar tamanho do grupo</Button>
    <MkFormDialog entity="vip_group_snapshots" title="Tamanho do Grupo VIP" fields={snapshotFields} defaults={{ day: new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }) }} open={open} onOpenChange={setOpen} />
  </>);
}

/** Materiais da mensagem do Grupo VIP (artes, vídeos, PDFs) para publicação manual no grupo. */
export function VipMaterials({ orgId, id, canEdit }: { orgId: string; id: string; canEdit: boolean }) {
  const [open, setOpen] = React.useState(false);
  return (<>
    <Button variant="ghost" size="icon" className="size-8" aria-label="Materiais" title="Materiais" onClick={() => setOpen(true)}><Paperclip /></Button>
    <Dialog open={open} onOpenChange={setOpen}>{open && <DialogContent title="Materiais da mensagem"><div className="p-5">
      <AttachmentsDialog orgId={orgId} entryId={id} canEdit={canEdit} entityType="vip_message" extraTypes={MEDIA_TYPES} maxMb={20} categories={[["arte", "Arte"], ["video", "Vídeo"], ["referencia", "Referência"]]} />
    </div></DialogContent>}</Dialog>
  </>);
}
