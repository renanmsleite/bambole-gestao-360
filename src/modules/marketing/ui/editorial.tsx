"use client";
import * as React from "react";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { CHANNELS, POST_FORMATS, POST_STATUS } from "@/lib/marketing/formats";
import { formatDateTime } from "@/lib/format";
import { MkFormDialog } from "./mk-form";
import { postFields } from "./fields";
import { ApprovalButtons, DeleteButton } from "./status-actions";

export interface PostRow { id: string; title: string; scheduled_at: string; channel: string; format: string; status: string; caption: string | null; responsible_name: string | null;
  campaign_id: string | null; piece_id: string | null; notes: string | null; published_url: string | null; campaign: string | null }

export function EditorialList({ rows, campaigns, pieces, canEdit, canApprove, canCreate, presetDate }: {
  rows: PostRow[]; campaigns: [string, string][]; pieces: [string, string][]; canEdit: boolean; canApprove: boolean; canCreate: boolean; presetDate?: string;
}) {
  const [editing, setEditing] = React.useState<PostRow | "new" | null>(presetDate && canCreate ? "new" : null);
  const fields = postFields({ campaigns, pieces });
  return (
    <div>
      <div className="mb-2 flex justify-end">{canCreate && <Button size="sm" onClick={() => setEditing("new")}><Plus />Novo conteúdo</Button>}</div>
      {rows.length === 0 ? <EmptyState compact title="Nenhum conteúdo no mês" description="Planeje posts, stories, reels e mensagens com antecedência." /> : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
          {rows.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2 px-3 py-2.5 text-sm">
              <span className="w-32 shrink-0 text-[12px] tabular text-muted">{formatDateTime(p.scheduled_at)}</span>
              <div className="min-w-0 flex-1"><p className="truncate font-medium">{p.title}</p>
                <p className="text-[12px] text-muted">{CHANNELS[p.channel as keyof typeof CHANNELS]} · {POST_FORMATS[p.format as keyof typeof POST_FORMATS]}{p.responsible_name ? ` · ${p.responsible_name}` : ""}{p.campaign ? ` · ${p.campaign}` : ""}
                  {p.published_url && <> · <a href={p.published_url} target="_blank" rel="noopener noreferrer" className="underline">ver publicação</a></>}</p></div>
              <Badge variant={POST_STATUS[p.status]?.v}>{POST_STATUS[p.status]?.l}</Badge>
              <ApprovalButtons entity="editorial_posts" id={p.id} status={p.status} canEdit={canEdit} canApprove={canApprove} review="aprovacao" draft="ideia" finalStatus="publicado" />
              {canEdit && !["publicado"].includes(p.status) && <Button variant="ghost" size="icon" className="size-8" aria-label="Editar" onClick={() => setEditing(p)}><Pencil /></Button>}
              {canEdit && <DeleteButton entity="editorial_posts" id={p.id} label="conteúdo" />}
            </li>
          ))}
        </ul>
      )}
      <MkFormDialog entity="editorial_posts" title={editing && editing !== "new" ? "Editar conteúdo" : "Novo conteúdo"} fields={fields}
        row={editing && editing !== "new" ? editing : null} defaults={{ scheduled_at: presetDate ? `${presetDate}T10:00` : undefined, channel: "instagram", format: "reels" }}
        open={editing !== null} onOpenChange={(o) => !o && setEditing(null)} />
    </div>
  );
}
