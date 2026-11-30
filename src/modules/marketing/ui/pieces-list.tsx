"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Copy, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import { PIECE_KINDS, PIECE_STATUS, type PieceKind } from "@/lib/marketing/formats";
import { formatDateTime } from "@/lib/format";
import { saveMk, toggleFavorite } from "@/modules/marketing/actions";
import { ApprovalButtons, DeleteButton, useMkRun } from "./status-actions";
import { StructuredView } from "./structured-view";
import { HeadlinePng, type BrandFont } from "./headline-png";

export interface PieceRow { id: string; kind: PieceKind; title: string; content: string; structured: Record<string, unknown> | null; status: string; source: string; favorite: boolean;
  created_at: string; campaign: string | null; approval_notes: string | null; params: Record<string, unknown>; campaign_id: string | null; product_id: string | null; brand_id: string | null; format: string | null }

export function PiecesList({ rows, canEdit, canApprove, openId, colors, fonts, emptyText }: {
  rows: PieceRow[]; canEdit: boolean; canApprove: boolean; openId?: string; colors: { name: string; hex: string }[]; fonts: BrandFont[]; emptyText: string;
}) {
  const router = useRouter();
  const run = useMkRun();
  const initial = rows.find((r) => r.id === openId) ?? null;
  const [openIdState, setOpenId] = React.useState<string | null>(initial?.id ?? null);
  const [filter, setFilter] = React.useState<"todas" | "favoritas" | "aprovadas" | "pendentes">("todas");
  const [draft, setDraft] = React.useState({ title: initial?.title ?? "", content: initial?.content ?? "" });
  const open = openIdState ? rows.find((r) => r.id === openIdState) ?? null : null;
  const setOpen = (r: PieceRow | null) => { setOpenId(r?.id ?? null); if (r) setDraft({ title: r.title, content: r.content }); };
  const list = rows.filter((r) => filter === "todas" ? r.status !== "arquivado" : filter === "favoritas" ? r.favorite : filter === "aprovadas" ? r.status === "aprovado" : r.status === "em_aprovacao");
  const editable = open && canEdit && ["rascunho", "reprovado"].includes(open.status);
  return (
    <div>
      <div className="mb-2 flex gap-1 text-[13px]">
        {([["todas", "Todas"], ["pendentes", "Em aprovação"], ["aprovadas", "Aprovadas"], ["favoritas", "Favoritas"]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setFilter(k)} className={`rounded-md px-3 py-1.5 ${filter === k ? "bg-surface-2 font-medium" : "text-muted hover:bg-surface-2"}`}>{l}</button>))}
      </div>
      {list.length === 0 ? <EmptyState compact title="Nada por aqui" description={emptyText} /> : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
          {list.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 px-3 py-2.5 text-sm">
              <button onClick={() => setOpen(r)} className="min-w-0 flex-1 text-left">
                <p className="truncate font-medium hover:underline">{r.title}</p>
                <p className="text-[12px] text-muted">{PIECE_KINDS[r.kind]?.label} · {r.source === "ia" ? "IA" : "manual"} · {formatDateTime(r.created_at)}{r.campaign ? ` · ${r.campaign}` : ""}</p>
              </button>
              <Badge variant={PIECE_STATUS[r.status]?.v}>{PIECE_STATUS[r.status]?.l}</Badge>
              {canEdit && <Button variant="ghost" size="icon" className="size-8" aria-label={r.favorite ? "Remover das favoritas" : "Favoritar"} onClick={() => run(toggleFavorite(r.id, !r.favorite))}>
                <Star className={r.favorite ? "fill-current text-mustard" : ""} /></Button>}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        {open && (
          <DialogContent title={open.title} className="max-w-3xl">
            <div className="grid gap-3 p-5">
              <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
                <Badge variant={PIECE_STATUS[open.status]?.v}>{PIECE_STATUS[open.status]?.l}</Badge><span>{PIECE_KINDS[open.kind]?.label}</span>{open.campaign && <span>· {open.campaign}</span>}
                <span className="ml-auto flex items-center gap-1">
                  <Button size="sm" variant="ghost" onClick={async () => { await navigator.clipboard.writeText(open.content); toast.success("Copiado."); }}><Copy />Copiar</Button>
                  {canEdit && <DeleteButton entity="creative_pieces" id={open.id} label="peça" />}
                </span>
              </div>
              {open.status === "reprovado" && open.approval_notes && <p className="text-[13px] text-danger">Ajustes pedidos: {open.approval_notes}</p>}
              {open.structured && <StructuredView kind={open.kind} data={open.structured} />}
              {editable ? (<>
                <Input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} aria-label="Título" />
                <Textarea rows={14} value={draft.content} onChange={(e) => setDraft({ ...draft, content: e.target.value })} aria-label="Conteúdo" />
                <div className="flex justify-end"><Button size="sm" variant="outline" onClick={async () => {
                  const r = await saveMk("creative_pieces", { kind: open.kind, title: draft.title, content: draft.content, structured: open.structured, source: open.source, params: open.params,
                    campaign_id: open.campaign_id ?? "", product_id: open.product_id ?? "", brand_id: open.brand_id ?? "", format: open.format ?? "" }, open.id);
                  if (r.ok) { toast.success("Alterações salvas."); router.refresh(); } else toast.error(r.error);
                }}>Salvar alterações</Button></div>
              </>) : <pre className="max-h-[50vh] overflow-auto whitespace-pre-wrap rounded-md bg-surface-2 p-3 font-sans text-sm">{open.content}</pre>}
              {open.kind === "headline" && <HeadlinePng lines={open.content.split("\n").map((l) => l.replace(/^[-•\d.)\s]+/, "").trim()).filter(Boolean)} colors={colors} fonts={fonts} />}
              <div className="flex items-center justify-between border-t border-border pt-3">
                <p className="text-[12px] text-muted">{open.status === "aprovado" ? "Aprovada: pode ser usada no calendário, no Grupo VIP e na campanha." : "Edite, envie para aprovação e aguarde a decisão."}</p>
                <ApprovalButtons entity="creative_pieces" id={open.id} status={open.status} canEdit={canEdit} canApprove={canApprove} />
              </div>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
