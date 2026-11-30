"use client";
import * as React from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { NativeSelect } from "@/components/ui/input";
import { DataTable } from "@/components/ui/data-table";
import { CAMPAIGN_STAGES, STAGE_LABEL } from "@/lib/marketing/formats";
import { formatBRL, formatDate } from "@/lib/format";
import { setCampaignStage } from "@/modules/marketing/actions";
import { MkFormDialog } from "./mk-form";
import { campaignFields } from "./fields";
import { useMkRun } from "./status-actions";
import { useRouter } from "next/navigation";

export interface CampaignRow { id: string; name: string; stage: string; approval_status: string; starts_on: string; ends_on: string | null; budget: number | null; revenue_goal: number | null;
  owner_names: string | null; objective: string | null; revenue: number | null }
const APPROVAL: Record<string, { l: string; v: "outline" | "success" | "danger" }> = { pendente: { l: "Aguardando aprovação", v: "outline" }, aprovada: { l: "Aprovada", v: "success" }, reprovada: { l: "Reprovada", v: "danger" } };

export function NewCampaignButton({ plans, channels }: { plans: [string, string][]; channels: [string, string][] }) {
  const [open, setOpen] = React.useState(false);
  const router = useRouter();
  return (<>
    <Button size="sm" onClick={() => setOpen(true)}><Plus />Nova campanha</Button>
    <MkFormDialog entity="campaigns" title="Nova campanha" fields={campaignFields({ plans, channels })} open={open} onOpenChange={setOpen} onSaved={(id) => router.push(`/marketing/campanhas/${id}`)} />
  </>);
}

export function CampaignsList({ rows }: { rows: CampaignRow[] }) {
  return (
    <DataTable rows={rows} rowKey={(r) => r.id} exportName="campanhas" searchPlaceholder="Nome, responsável…" emptyTitle="Nenhuma campanha" emptyDescription="Crie a primeira campanha a partir de uma ideia."
      columns={[
        { key: "n", header: "Campanha", sortable: true, value: (r) => r.name, cell: (r) => <Link href={`/marketing/campanhas/${r.id}`} className="font-medium hover:underline">{r.name}</Link> },
        { key: "p", header: "Período", sortable: true, value: (r) => r.starts_on, cell: (r) => <span className="tabular">{formatDate(r.starts_on)}{r.ends_on ? ` a ${formatDate(r.ends_on)}` : ""}</span> },
        { key: "s", header: "Status", value: (r) => STAGE_LABEL[r.stage], cell: (r) => <Badge variant="outline">{STAGE_LABEL[r.stage]}</Badge> },
        { key: "a", header: "Aprovação", value: (r) => APPROVAL[r.approval_status]?.l, cell: (r) => <Badge variant={APPROVAL[r.approval_status]?.v}>{APPROVAL[r.approval_status]?.l}</Badge> },
        { key: "o", header: "Responsáveis", value: (r) => r.owner_names, cell: (r) => r.owner_names ?? "—" },
        { key: "b", header: "Investimento", align: "right", sortable: true, value: (r) => r.budget ?? 0, cell: (r) => (r.budget !== null ? formatBRL(r.budget) : "—") },
        { key: "g", header: "Meta", align: "right", value: (r) => r.revenue_goal ?? 0, cell: (r) => (r.revenue_goal !== null ? formatBRL(r.revenue_goal) : "—") },
        { key: "r", header: "Vendas atribuídas", align: "right", sortable: true, value: (r) => r.revenue ?? 0, cell: (r) => (r.revenue === null ? <span className="text-subtle">sem acesso</span> : formatBRL(r.revenue)) },
      ]} />
  );
}

export function CampaignsKanban({ rows, canEdit }: { rows: CampaignRow[]; canEdit: boolean }) {
  const run = useMkRun();
  return (
    <div className="flex gap-3 overflow-x-auto pb-2">
      {CAMPAIGN_STAGES.map(([k, l]) => {
        const col = rows.filter((r) => r.stage === k);
        return (
          <div key={k} className="w-64 shrink-0 rounded-lg border border-border bg-surface-2/40 p-2">
            <p className="mb-2 flex items-center justify-between px-1 text-[13px] font-medium">{l}<span className="text-[12px] text-subtle">{col.length}</span></p>
            <div className="space-y-2">
              {col.map((r) => (
                <div key={r.id} className="rounded-md border border-border bg-surface p-2.5 text-[13px]">
                  <Link href={`/marketing/campanhas/${r.id}`} className="font-medium hover:underline">{r.name}</Link>
                  <p className="text-[11px] text-muted">{formatDate(r.starts_on)}{r.ends_on ? ` a ${formatDate(r.ends_on)}` : ""}</p>
                  {r.approval_status !== "pendente" && <Badge variant={APPROVAL[r.approval_status]?.v} className="mt-1">{APPROVAL[r.approval_status]?.l}</Badge>}
                  {canEdit && (
                    <NativeSelect className="mt-2 h-7 text-[12px]" value={r.stage} aria-label={`Mover ${r.name}`} onChange={(e) => run(setCampaignStage(r.id, e.target.value))}>
                      {CAMPAIGN_STAGES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}<option value="cancelada">Cancelada</option>
                    </NativeSelect>
                  )}
                </div>
              ))}
              {col.length === 0 && <p className="px-1 text-[12px] text-subtle">Vazio</p>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
