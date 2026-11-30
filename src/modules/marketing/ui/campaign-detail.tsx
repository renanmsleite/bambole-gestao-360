"use client";
import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Check, Pencil, Plus, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { CAMPAIGN_STAGES, CREATIVE_FORMATS } from "@/lib/marketing/formats";
import { formatDate } from "@/lib/format";
import { decideCampaign, saveCampaignResults, setCampaignLinks, setCampaignStage, setMkStatus } from "@/modules/marketing/actions";
import { MkFormDialog, type FieldDef } from "./mk-form";
import { campaignFields } from "./fields";
import { DeleteButton, useMkRun } from "./status-actions";

type Opt = [string, string];

export function CampaignHeaderActions({ c, canEdit, canApprove, plans, channels }: {
  c: Record<string, unknown> & { id: string; stage: string; approval_status: string }; canEdit: boolean; canApprove: boolean; plans: Opt[]; channels: Opt[];
}) {
  const run = useMkRun();
  const [edit, setEdit] = React.useState(false);
  const [rejecting, setRejecting] = React.useState(false);
  const [note, setNote] = React.useState("");
  return (
    <div className="flex flex-wrap items-center gap-2">
      {canEdit && (
        <NativeSelect className="h-8 w-44" value={c.stage} aria-label="Status da campanha" onChange={(e) => run(setCampaignStage(c.id, e.target.value))}>
          {CAMPAIGN_STAGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}<option value="cancelada">Cancelada</option>
        </NativeSelect>
      )}
      {canApprove && c.approval_status !== "aprovada" && <Button size="sm" onClick={() => run(decideCampaign(c.id, "aprovada"))}><Check />Aprovar campanha</Button>}
      {canApprove && c.approval_status === "pendente" && <Button size="sm" variant="outline" onClick={() => setRejecting(true)}><X />Reprovar</Button>}
      {canApprove && c.approval_status === "aprovada" && <Button size="sm" variant="ghost" onClick={() => run(decideCampaign(c.id, "pendente"))}>Reabrir aprovação</Button>}
      {canEdit && <Button size="sm" variant="outline" onClick={() => setEdit(true)}><Pencil />Editar</Button>}
      <MkFormDialog entity="campaigns" title="Editar campanha" fields={campaignFields({ plans, channels })} row={c} open={edit} onOpenChange={setEdit} />
      <Dialog open={rejecting} onOpenChange={setRejecting}>
        <DialogContent title="Reprovar campanha">
          <div className="grid gap-3 p-5">
            <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="O que precisa mudar?" aria-label="Motivo" />
            <div className="flex justify-end"><Button onClick={async () => { const r = await run(decideCampaign(c.id, "reprovada", note)); if (r.ok) setRejecting(false); }}>Reprovar e devolver</Button></div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function CampaignLinks({ id, brands, products, selectedBrands, selectedProducts, canEdit }: {
  id: string; brands: Opt[]; products: { id: string; name: string; sku: string | null }[]; selectedBrands: string[]; selectedProducts: { product_id: string; promo_price: number | null }[]; canEdit: boolean;
}) {
  const run = useMkRun();
  const [open, setOpen] = React.useState(false);
  const [b, setB] = React.useState<string[]>(selectedBrands);
  const [p, setP] = React.useState<{ product_id: string; promo_price: string }[]>(selectedProducts.map((x) => ({ product_id: x.product_id, promo_price: x.promo_price === null ? "" : String(x.promo_price).replace(".", ",") })));
  const [q, setQ] = React.useState("");
  const pName = new Map(products.map((x) => [x.id, `${x.name}${x.sku ? ` · ${x.sku}` : ""}`]));
  return (
    <div>
      <p className="text-[13px]"><span className="text-muted">Marcas: </span>{selectedBrands.length ? selectedBrands.map((x) => brands.find(([i]) => i === x)?.[1]).join(", ") : "nenhuma"}</p>
      <p className="mt-1 text-[13px]"><span className="text-muted">Produtos: </span>{selectedProducts.length ? selectedProducts.map((x) => `${pName.get(x.product_id) ?? "?"}${x.promo_price !== null ? ` (R$ ${String(x.promo_price).replace(".", ",")})` : ""}`).join("; ") : "nenhum"}</p>
      {canEdit && <Button size="sm" variant="outline" className="mt-2" onClick={() => setOpen(true)}><Pencil />Marcas e produtos</Button>}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Marcas e produtos participantes" className="max-w-2xl">
          <div className="grid gap-4 p-5">
            <div><p className="mb-2 text-[13px] font-medium">Marcas</p>
              <div className="flex flex-wrap gap-1.5">{brands.map(([v, l]) => (
                <button key={v} type="button" aria-pressed={b.includes(v)} onClick={() => setB(b.includes(v) ? b.filter((x) => x !== v) : [...b, v])}
                  className={`rounded-md border px-2.5 py-1 text-[13px] ${b.includes(v) ? "border-primary bg-primary/10 font-medium" : "border-border text-muted"}`}>{l}</button>))}</div></div>
            <div><p className="mb-2 text-[13px] font-medium">Produtos {products.length === 0 && <span className="font-normal text-muted">· nenhum produto cadastrado ainda</span>}</p>
              {products.length > 0 && <Input placeholder="Buscar produto por nome ou SKU" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar produto" />}
              {q && <ul className="mt-1 max-h-40 overflow-auto rounded-md border border-border text-[13px]">{products.filter((x) => `${x.name} ${x.sku}`.toLowerCase().includes(q.toLowerCase()) && !p.some((y) => y.product_id === x.id)).slice(0, 20).map((x) => (
                <li key={x.id}><button type="button" className="w-full px-3 py-1.5 text-left hover:bg-surface-2" onClick={() => { setP([...p, { product_id: x.id, promo_price: "" }]); setQ(""); }}>{pName.get(x.id)}</button></li>))}</ul>}
              <ul className="mt-2 space-y-1">{p.map((x) => (
                <li key={x.product_id} className="flex items-center gap-2 text-[13px]"><span className="flex-1">{pName.get(x.product_id)}</span>
                  <Input className="h-8 w-32" inputMode="decimal" placeholder="Preço promo" value={x.promo_price} aria-label="Preço promocional"
                    onChange={(e) => setP(p.map((y) => (y.product_id === x.product_id ? { ...y, promo_price: e.target.value } : y)))} />
                  <Button variant="ghost" size="icon" className="size-8" aria-label="Remover" onClick={() => setP(p.filter((y) => y.product_id !== x.product_id))}><X /></Button></li>))}</ul>
            </div>
            <div className="flex justify-end"><Button onClick={async () => { const r = await run(setCampaignLinks(id, b, p)); if (r.ok) setOpen(false); }}>Salvar</Button></div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export interface TaskRow { id: string; kind: string; title: string; format: string | null; due_date: string | null; assignee_name: string | null; status: string; notes: string | null }
const taskFields: FieldDef[] = [
  { name: "kind", label: "Tipo", type: "select", options: [["etapa", "Etapa do cronograma"], ["material", "Material necessário"]] },
  { name: "title", label: "Descrição", span: 2 },
  { name: "format", label: "Formato", type: "select", options: Object.entries(CREATIVE_FORMATS).map(([k, v]) => [k, `${v.label} · ${v.size}`] as Opt).concat([["video", "Vídeo"], ["whatsapp", "WhatsApp"], ["outro", "Outro"]]), allowEmpty: true },
  { name: "due_date", label: "Prazo", type: "date" }, { name: "assignee_name", label: "Responsável" },
  { name: "status", label: "Situação", type: "select", options: [["pendente", "Pendente"], ["em_andamento", "Em andamento"], ["concluida", "Concluída"]] },
  { name: "notes", label: "Observações", type: "textarea", rows: 2 },
];
export function CampaignTasks({ campaignId, rows, canEdit, today }: { campaignId: string; rows: TaskRow[]; canEdit: boolean; today: string }) {
  const run = useMkRun();
  const [editing, setEditing] = React.useState<TaskRow | "new" | null>(null);
  const block = (kind: string, title: string) => {
    const list = rows.filter((r) => r.kind === kind);
    return (
      <div>
        <p className="mb-2 text-[13px] font-medium">{title}</p>
        {list.length === 0 ? <p className="text-[13px] text-muted">Nada cadastrado.</p> : (
          <ul className="divide-y divide-border rounded-md border border-border">{list.map((t) => (
            <li key={t.id} className="flex items-center gap-2 px-3 py-2 text-[13px]">
              <input type="checkbox" checked={t.status === "concluida"} disabled={!canEdit} aria-label={`Concluir ${t.title}`}
                onChange={(e) => run(setMkStatus("campaign_tasks", t.id, e.target.checked ? "concluida" : "pendente"))} />
              <span className={`flex-1 ${t.status === "concluida" ? "text-subtle line-through" : ""}`}>{t.title}{t.format && <span className="ml-1 text-[11px] text-muted">· {CREATIVE_FORMATS[t.format as keyof typeof CREATIVE_FORMATS]?.label ?? t.format}</span>}</span>
              {t.assignee_name && <span className="text-[12px] text-muted">{t.assignee_name}</span>}
              {t.due_date && <span className={`tabular text-[12px] ${t.status !== "concluida" && t.due_date < today ? "text-danger" : "text-muted"}`}>{formatDate(t.due_date)}</span>}
              {canEdit && <Button variant="ghost" size="icon" className="size-7" aria-label="Editar" onClick={() => setEditing(t)}><Pencil /></Button>}
              {canEdit && <DeleteButton entity="campaign_tasks" id={t.id} label="item" />}
            </li>))}</ul>
        )}
      </div>
    );
  };
  return (
    <div className="grid gap-4">
      {block("etapa", "Cronograma")}{block("material", "Materiais necessários")}
      {canEdit && <Button size="sm" variant="outline" className="w-fit" onClick={() => setEditing("new")}><Plus />Adicionar etapa ou material</Button>}
      <MkFormDialog entity="campaign_tasks" title={editing && editing !== "new" ? "Editar item" : "Novo item"} fields={[{ name: "campaign_id", label: "", type: "hidden" }, ...taskFields]}
        row={editing && editing !== "new" ? { ...editing, campaign_id: campaignId } : null} defaults={{ campaign_id: campaignId, kind: "etapa" }} open={editing !== null} onOpenChange={(o) => !o && setEditing(null)} />
    </div>
  );
}

export function CampaignResultsForm({ id, notes, canEdit, stage }: { id: string; notes: string | null; canEdit: boolean; stage: string }) {
  const [v, setV] = React.useState(notes ?? "");
  const [busy, setBusy] = React.useState(false);
  const run = useMkRun();
  if (!canEdit) return notes ? <p className="whitespace-pre-wrap text-sm">{notes}</p> : <p className="text-[13px] text-muted">Sem análise registrada.</p>;
  return (
    <div className="grid gap-2">
      <Textarea rows={4} value={v} onChange={(e) => setV(e.target.value)} placeholder="O que funcionou, o que não funcionou, o que repetir. Ex.: Reels com mãe e filha teve 3x o alcance; cupom do Grupo VIP gerou 18 pedidos." aria-label="Análise da campanha" />
      <div className="flex gap-2">
        <Button size="sm" variant="outline" loading={busy} onClick={async () => { setBusy(true); await run(saveCampaignResults(id, v, false)); setBusy(false); }}>Salvar análise</Button>
        {["finalizada"].includes(stage) && <Button size="sm" loading={busy} onClick={async () => { if (!v.trim()) { toast.error("Escreva a análise antes."); return; } setBusy(true); await run(saveCampaignResults(id, v, true)); setBusy(false); }}>Concluir análise</Button>}
      </div>
    </div>
  );
}

export function StudioLink({ campaignId }: { campaignId: string }) {
  return <Button asChild size="sm" variant="outline"><Link href={`/marketing/estudio?campanha=${campaignId}`}><Sparkles />Criar peças no estúdio</Link></Button>;
}
