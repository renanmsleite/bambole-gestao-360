"use client";
import * as React from "react";
import Link from "next/link";
import { ExternalLink, FileUp, Megaphone, Minus, Pencil, Plus, ShoppingBag } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { BarterImport } from "./barter-import";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatBRL, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { barterBalance } from "@/lib/marketing/barter";
import { MkFormDialog, type FieldDef } from "./mk-form";
import { DeleteButton } from "./status-actions";

// ---------------------------------------------------------------------------
// Controle de permutas: pacote mensal (início, fim, valor da permuta), divulgações
// do mês (data + o que divulgou) e retiradas de produtos que vão descontando o saldo.
// Saldo positivo = crédito da influencer com a loja; negativo = está devendo à loja.
// ---------------------------------------------------------------------------

export interface BarterPackage {
  id: string; influencer_id: string; kind: string; status: string; start_date: string | null; end_date: string | null; fee: number; barter_value: number;
  barter_description: string | null; notes: string | null; campaign_id: string | null; coupon_code: string | null; contract_signed: boolean;
  reach: number | null; impressions: number | null; engagements: number | null; link_clicks: number | null; coupon_orders: number | null;
  attributed_revenue: number | null; results_notes: string | null;
  posts: { id: string; description: string; format: string | null; due_date: string | null; delivered_at: string | null; url: string | null; status: string }[];
}
export interface BarterMove { id: string; influencer_id: string; partnership_id: string | null; move_date: string; kind: "retirada" | "credito"; amount: number; description: string }
export interface BarterInfluencer { id: string; name: string; instagram: string | null; phone: string | null; active: boolean; packages: BarterPackage[]; moves: BarterMove[] }

const pkgUsed = (i: BarterInfluencer, p: BarterPackage) => i.moves.filter((m) => m.partnership_id === p.id).reduce((a, m) => a + (m.kind === "retirada" ? m.amount : -m.amount), 0);
const currentPackage = (i: BarterInfluencer, today: string) =>
  i.packages.find((p) => (!p.start_date || p.start_date <= today) && (!p.end_date || p.end_date >= today)) ?? i.packages[0] ?? null;
const period = (p: BarterPackage) => (p.start_date ? `${formatDate(p.start_date)}${p.end_date ? ` a ${formatDate(p.end_date)}` : ""}` : "sem datas");

function BalanceTag({ value, big }: { value: number; big?: boolean }) {
  const tone = value > 0 ? "text-success" : value < 0 ? "text-danger" : "text-muted";
  return (
    <span className={cn("tabular font-semibold", tone, big && "text-2xl")}>
      {formatBRL(value)}
      <span className={cn("ml-1.5 font-normal", big ? "text-sm" : "text-[11px]")}>{value > 0 ? "crédito dela" : value < 0 ? "devendo à loja" : "zerado"}</span>
    </span>
  );
}

const influencerFields: FieldDef[] = [
  { name: "name", label: "Nome" }, { name: "instagram", label: "Instagram", placeholder: "@perfil" }, { name: "phone", label: "WhatsApp" },
  { name: "accepts_barter", label: "", type: "hidden" }, { name: "notes", label: "Observações", type: "textarea", rows: 2, span: 2 },
];
// Campos do pacote que não aparecem aqui seguem preservados (vão escondidos no formulário)
const KEEP = ["campaign_id", "fee", "coupon_code", "contract_signed", "reach", "impressions", "engagements", "link_clicks", "coupon_orders", "attributed_revenue", "results_notes"];
const packageFields: FieldDef[] = [
  { name: "influencer_id", label: "", type: "hidden" }, { name: "kind", label: "", type: "hidden" }, { name: "status", label: "", type: "hidden" },
  ...KEEP.map((name) => ({ name, label: "", type: "hidden" as const })),
  { name: "start_date", label: "Início do pacote", type: "date" }, { name: "end_date", label: "Fim do pacote", type: "date" },
  { name: "barter_value", label: "Valor da permuta no mês (R$)", type: "money", hint: "Quanto ela pode retirar em produtos neste pacote." },
  { name: "barter_description", label: "Combinado do mês", type: "textarea", rows: 2, span: 2, placeholder: "Ex.: 4 stories por semana + 1 reels; produtos à escolha" },
  { name: "notes", label: "Observações", type: "textarea", rows: 2, span: 2 },
];
const postFields = (pkgs: [string, string][]): FieldDef[] => [
  { name: "partnership_id", label: "Pacote", type: "select", options: pkgs }, { name: "delivered_at", label: "Data da divulgação", type: "date" },
  { name: "status", label: "", type: "hidden" },
  { name: "description", label: "O que ela divulgou", span: 2, placeholder: "Ex.: 3 stories do conjunto Kyly com link + 1 reels da vitrine de Natal" },
  { name: "format", label: "Formato", placeholder: "Stories, Reels, Feed" }, { name: "url", label: "Link da publicação (opcional)" },
];
const moveFields = (pkgs: [string, string][]): FieldDef[] => [
  { name: "influencer_id", label: "", type: "hidden" }, { name: "kind", label: "", type: "hidden" },
  { name: "move_date", label: "Data", type: "date" }, { name: "amount", label: "Valor (R$)", type: "money" },
  { name: "partnership_id", label: "Pacote", type: "select", options: pkgs, allowEmpty: true },
  { name: "description", label: "Produtos / motivo", span: 2, placeholder: "Ex.: 2 conjuntos Milon 4 anos + 1 tênis" },
];

type FormState =
  | { k: "inf"; row?: object | null; defaults?: Record<string, unknown> }
  | { k: "pkg"; row?: object | null; defaults?: Record<string, unknown> }
  | { k: "post"; inf: BarterInfluencer; defaults: Record<string, unknown> }
  | { k: "move"; inf: BarterInfluencer; defaults: Record<string, unknown> };

export function BarterControl({ rows, selectedId, today, canCreate, canEdit, canDelete }: {
  rows: BarterInfluencer[]; selectedId?: string; today: string; canCreate: boolean; canEdit: boolean; canDelete: boolean;
}) {
  const [form, setForm] = React.useState<FormState | null>(null);
  const [importing, setImporting] = React.useState(false);
  const sel = rows.find((r) => r.id === selectedId) ?? null;
  const opts = (i: BarterInfluencer): [string, string][] => i.packages.map((p) => [p.id, `${period(p)} · ${formatBRL(p.barter_value)}`]);
  const newPost = (i: BarterInfluencer, pkg?: BarterPackage | null) => setForm({ k: "post", inf: i, defaults: { status: "entregue", delivered_at: today, partnership_id: (pkg ?? currentPackage(i, today))?.id ?? "" } });
  const newMove = (i: BarterInfluencer, kind: "retirada" | "credito", pkg?: BarterPackage | null) =>
    setForm({ k: "move", inf: i, defaults: { influencer_id: i.id, kind, move_date: today, partnership_id: (pkg ?? currentPackage(i, today))?.id ?? "" } });
  const newPkg = (i: BarterInfluencer) => {
    const last = i.packages[0];
    // Sugere o mês seguinte ao último pacote, com o mesmo valor
    const start = last?.end_date && last.end_date >= today ? addDays(last.end_date, 1) : today.slice(0, 8) + "01";
    setForm({ k: "pkg", row: null, defaults: { influencer_id: i.id, kind: "permuta", status: "fechada", fee: 0, start_date: start, end_date: endOfMonth(start), barter_value: last?.barter_value ?? "" } });
  };

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-2xl text-[13px] text-muted">Cada influencer tem um pacote por mês com o valor da permuta. As retiradas de produtos vão descontando; o saldo mostra se ela ainda tem crédito ou se está devendo à loja.</p>
        {canCreate && <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => setImporting(true)}><FileUp />Importar dados antigos</Button>
          <Button size="sm" onClick={() => setForm({ k: "inf", row: null, defaults: { accepts_barter: "true" } })}><Plus />Nova influencer</Button>
        </div>}
      </div>

      {rows.length === 0 ? <p className="text-[13px] text-muted">Nenhuma influencer cadastrada.</p> : (
        <div className="overflow-x-auto rounded-lg border border-border bg-surface">
          <table className="w-full text-[13px]">
            <thead><tr className="border-b border-border text-left text-[12px] text-muted">
              <th className="px-3 py-2 font-medium">Influencer</th><th className="px-3 py-2 font-medium">Pacote atual</th><th className="px-3 py-2 text-right font-medium">Permuta do mês</th>
              <th className="px-3 py-2 text-right font-medium">Retirado no mês</th><th className="px-3 py-2 font-medium">Última divulgação</th><th className="px-3 py-2 text-right font-medium">Saldo geral</th><th className="px-3 py-2" />
            </tr></thead>
            <tbody className="divide-y divide-border">{rows.map((i) => {
              const cur = currentPackage(i, today);
              const lastPost = i.packages.flatMap((p) => p.posts).filter((d) => d.delivered_at).sort((a, b) => (b.delivered_at! > a.delivered_at! ? 1 : -1))[0];
              const b = barterBalance(i);
              const expired = cur?.end_date && cur.end_date < today;
              return (
                <tr key={i.id} className={cn(sel?.id === i.id && "bg-surface-2", !i.active && "opacity-60")}>
                  <td className="px-3 py-2"><Link href={`?id=${i.id}`} className="font-medium hover:underline">{i.name}</Link><span className="block text-[12px] text-muted">{i.instagram ?? ""}</span></td>
                  <td className="px-3 py-2">{cur ? <>{period(cur)}{expired && <Badge variant="warning" className="ml-1.5">encerrado</Badge>}</> : <span className="text-muted">sem pacote</span>}</td>
                  <td className="px-3 py-2 text-right tabular">{cur ? formatBRL(cur.barter_value) : "—"}</td>
                  <td className="px-3 py-2 text-right tabular">{cur ? formatBRL(pkgUsed(i, cur)) : "—"}</td>
                  <td className="px-3 py-2">{lastPost ? <>{formatDate(lastPost.delivered_at!)}<span className="block max-w-56 truncate text-[12px] text-muted">{lastPost.description}</span></> : <span className="text-muted">nenhuma</span>}</td>
                  <td className="px-3 py-2 text-right"><BalanceTag value={b.balance} /></td>
                  <td className="px-3 py-2 text-right"><Link href={`?id=${i.id}`} className="text-[12px] font-medium hover:underline">Abrir</Link></td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      )}

      {sel && <Detail i={sel} today={today} canCreate={canCreate} canEdit={canEdit} canDelete={canDelete}
        onPkg={() => newPkg(sel)} onEditPkg={(p) => setForm({ k: "pkg", row: p })} onPost={(p) => newPost(sel, p)} onMove={(k, p) => newMove(sel, k, p)} />}

      <MkFormDialog
        entity={form?.k === "inf" ? "influencers" : form?.k === "pkg" ? "influencer_partnerships" : form?.k === "post" ? "influencer_deliverables" : "influencer_barter_moves"}
        title={form?.k === "inf" ? "Nova influencer" : form?.k === "pkg" ? "Pacote mensal" : form?.k === "post" ? "Registrar divulgação" : form?.k === "move" && form.defaults.kind === "credito" ? "Crédito extra na permuta" : "Retirada de produtos (desconta da permuta)"}
        fields={form?.k === "inf" ? influencerFields : form?.k === "pkg" ? packageFields : form?.k === "post" ? postFields(opts(form.inf)) : form?.k === "move" ? moveFields(opts(form.inf)) : []}
        row={form && "row" in form ? (form.row as never) : null} defaults={form?.defaults} open={form !== null} onOpenChange={(o) => !o && setForm(null)} />
      <Dialog open={importing} onOpenChange={setImporting}>
        {importing && <DialogContent title="Importar histórico de permutas" className="max-w-4xl"><BarterImport onDone={() => setImporting(false)} /></DialogContent>}
      </Dialog>
    </div>
  );
}

function Detail({ i, today, canCreate, canEdit, canDelete, onPkg, onEditPkg, onPost, onMove }: {
  i: BarterInfluencer; today: string; canCreate: boolean; canEdit: boolean; canDelete: boolean;
  onPkg: () => void; onEditPkg: (p: BarterPackage) => void; onPost: (p?: BarterPackage) => void; onMove: (k: "retirada" | "credito", p?: BarterPackage) => void;
}) {
  const b = barterBalance(i);
  const loose = i.moves.filter((m) => !m.partnership_id);
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-lg border border-border bg-surface p-4">
        <div>
          <p className="text-base font-semibold">{i.name}</p>
          <p className="text-[13px] text-muted">{[i.instagram, i.phone].filter(Boolean).join(" · ") || "—"} · <Link href={`/marketing/influenciadoras?id=${i.id}`} className="underline">cadastro completo</Link></p>
          <p className="mt-2 text-[12px] text-muted">Total de permuta {formatBRL(b.credit)} · retirado {formatBRL(b.used)}</p>
        </div>
        <div className="text-right"><p className="text-[12px] text-muted">Saldo geral</p><BalanceTag value={b.balance} big /></div>
      </div>

      {canCreate && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={onPkg}><Plus />Novo pacote mensal</Button>
          <Button size="sm" variant="outline" disabled={i.packages.length === 0} onClick={() => onPost()}><Megaphone />Registrar divulgação</Button>
          <Button size="sm" variant="outline" onClick={() => onMove("retirada")}><ShoppingBag />Registrar retirada</Button>
          <Button size="sm" variant="ghost" onClick={() => onMove("credito")}><Plus />Crédito extra</Button>
        </div>
      )}

      {i.packages.length === 0 ? <p className="text-[13px] text-muted">Nenhum pacote ainda. Crie o pacote do mês com o valor da permuta.</p> : i.packages.map((p) => {
        const used = pkgUsed(i, p);
        const left = p.barter_value - used;
        const moves = i.moves.filter((m) => m.partnership_id === p.id);
        const live = (!p.start_date || p.start_date <= today) && (!p.end_date || p.end_date >= today);
        return (
          <div key={p.id} className="rounded-lg border border-border bg-surface p-4 text-[13px]">
            <div className="flex flex-wrap items-center gap-2">
              <p className="flex-1 font-medium">Pacote {period(p)} {live && <Badge variant="info" className="ml-1">atual</Badge>}</p>
              <span className="text-muted">Permuta {formatBRL(p.barter_value)} · retirado {formatBRL(used)} · </span><BalanceTag value={left} />
              {canEdit && <Button size="sm" variant="ghost" onClick={() => onEditPkg(p)}><Pencil />Editar</Button>}
            </div>
            {p.barter_description && <p className="mt-1 whitespace-pre-wrap text-muted">{p.barter_description}</p>}
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <div>
                <div className="mb-1 flex items-center justify-between"><p className="text-[12px] font-medium text-muted">Divulgações</p>
                  {canCreate && <Button size="sm" variant="ghost" onClick={() => onPost(p)}><Plus />Divulgação</Button>}</div>
                {p.posts.length === 0 ? <p className="text-[12px] text-subtle">Nenhuma divulgação registrada.</p> : (
                  <ul className="space-y-1.5">{p.posts.map((d) => (
                    <li key={d.id} className="flex items-start gap-2">
                      <span className="w-20 shrink-0 tabular text-muted">{d.delivered_at ? formatDate(d.delivered_at) : d.due_date ? `prazo ${formatDate(d.due_date)}` : "—"}</span>
                      <span className="flex-1">{d.description}{d.format ? <span className="text-muted"> · {d.format}</span> : null}{d.status === "pendente" && <Badge variant="warning" className="ml-1">pendente</Badge>}</span>
                      {d.url && <a href={d.url} target="_blank" rel="noopener noreferrer" aria-label="Abrir publicação" className="text-muted hover:text-foreground"><ExternalLink className="size-3.5" /></a>}
                      {canDelete && <DeleteButton entity="influencer_deliverables" id={d.id} label="divulgação" />}
                    </li>))}</ul>
                )}
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between"><p className="text-[12px] font-medium text-muted">Retiradas e créditos</p>
                  {canCreate && <Button size="sm" variant="ghost" onClick={() => onMove("retirada", p)}><Minus />Retirada</Button>}</div>
                <MovesList moves={moves} canDelete={canDelete} />
              </div>
            </div>
          </div>
        );
      })}
      {loose.length > 0 && (
        <div className="rounded-lg border border-border bg-surface p-4 text-[13px]">
          <p className="mb-1 text-[12px] font-medium text-muted">Retiradas e créditos sem pacote</p>
          <MovesList moves={loose} canDelete={canDelete} />
        </div>
      )}
    </div>
  );
}

function MovesList({ moves, canDelete }: { moves: BarterMove[]; canDelete: boolean }) {
  if (moves.length === 0) return <p className="text-[12px] text-subtle">Nada retirado ainda.</p>;
  return (
    <ul className="space-y-1.5">{moves.map((m) => (
      <li key={m.id} className="flex items-start gap-2">
        <span className="w-20 shrink-0 tabular text-muted">{formatDate(m.move_date)}</span>
        <span className="flex-1">{m.description}</span>
        <span className={cn("tabular", m.kind === "retirada" ? "text-danger" : "text-success")}>{m.kind === "retirada" ? "−" : "+"}{formatBRL(m.amount)}</span>
        {canDelete && <DeleteButton entity="influencer_barter_moves" id={m.id} label="lançamento" />}
      </li>))}</ul>
  );
}

function addDays(iso: string, d: number) { const t = new Date(`${iso}T12:00:00`); t.setDate(t.getDate() + d); return t.toISOString().slice(0, 10); }
function endOfMonth(iso: string) { const [y, m] = iso.split("-").map(Number); return new Date(Date.UTC(y!, m!, 0)).toISOString().slice(0, 10); }
