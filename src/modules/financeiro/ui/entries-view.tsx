"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Download, FileUp, MoreHorizontal, Paperclip, Plus, Search, Handshake } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Dropdown, DropdownContent, DropdownItem, DropdownSeparator, DropdownTrigger } from "@/components/ui/dropdown";
import { EmptyState } from "@/components/ui/empty-state";
import { Kpi } from "@/modules/central/kpi";
import { cancelTitle } from "@/modules/financeiro/actions";
import { formatBRL, formatDate } from "@/lib/format";
import { PAYMENT_METHODS } from "@/lib/schemas";
import { cn } from "@/lib/utils";
import type { EntryViewRow } from "@/modules/financeiro/queries";
import { StatusBadge, STATUS_LABEL } from "./status";
import { EntryEditor, type EntryDefaults } from "./entry-editor";
import { PaymentDialog } from "./payment-dialog";
import { AttachmentsDialog } from "./attachments-dialog";
import { ImportDialog } from "./import-dialog";
import { RenegotiateDialog } from "./renegotiate-dialog";

const METHOD = Object.fromEntries(PAYMENT_METHODS);

export interface EntriesViewProps {
  kind: "pagar" | "receber"; orgId: string; rows: EntryViewRow[]; count: number; page: number; pageSize: number;
  totals: { amount: number; open: number; updated: number; paid: number; overdue: number };
  categories: { id: string; name: string }[]; suppliers: { id: string; name: string }[];
  /** Página de um fornecedor: sem a coluna e os totais que já estão no topo; mostra pagos e em aberto. */
  supplierMode?: boolean; cardMode?: boolean; defaults?: EntryDefaults;
  perms: { create: boolean; edit: boolean; delete: boolean; export: boolean; import: boolean; renegotiate: boolean };
}

type DialogState = { type: "new" } | { type: "edit"; row: EntryViewRow } | { type: "pay"; row: EntryViewRow } | { type: "files"; row: EntryViewRow } | { type: "import" } | { type: "reneg" } | { type: "cancel"; row: EntryViewRow } | null;

export function EntriesView(p: EntriesViewProps) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [dialog, setDialog] = React.useState<DialogState>(null);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [q, setQ] = React.useState(sp.get("q") ?? "");
  const pages = Math.max(1, Math.ceil(p.count / p.pageSize));
  const isPay = p.kind === "pagar";
  const close = () => setDialog(null);

  const setParam = (k: string, v: string | null) => {
    const params = new URLSearchParams(sp.toString());
    if (v) params.set(k, v); else params.delete(k);
    if (k !== "pagina") params.delete("pagina");
    router.push(`${pathname}?${params.toString()}`);
  };
  const exportHref = (fmt: "csv" | "xlsx") => {
    const params = new URLSearchParams(sp.toString());
    params.set("tipo", p.kind); params.set("formato", fmt);
    return `/api/financeiro/relatorio?${params.toString()}`;
  };
  const selectable = (r: EntryViewRow) => isPay && ["pendente", "parcial"].includes(r.status) && !r.debt_id && !r.renegotiation_id;
  const selectedRows = p.rows.filter((r) => selected.has(r.id));

  return (
    <div>
      {!p.supplierMode && <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={isPay ? "Em aberto (filtro)" : "A receber (filtro)"} value={formatBRL(p.totals.open)} hint={`${p.count} título(s)`} />
        <Kpi label="Valor atualizado" value={formatBRL(p.totals.updated)} hint="com multa e juros estimados" tone={p.totals.updated > p.totals.open + 0.005 ? "danger" : undefined} />
        <Kpi label="Vencidos" value={formatBRL(p.totals.overdue)} tone={p.totals.overdue > 0 ? "danger" : undefined} />
        <Kpi label={isPay ? "Já pago (filtro)" : "Já recebido (filtro)"} value={formatBRL(p.totals.paid)} />
      </div>}

      <div className="mb-3 flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <form onSubmit={(e) => { e.preventDefault(); setParam("q", q.trim() || null); }} className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-subtle" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Descrição, fornecedor, documento…" className="w-64 pl-8" aria-label="Pesquisar" />
          </form>
          <NativeSelect className="w-44" value={sp.get("status") ?? (p.supplierMode ? "todos" : "em_aberto")} onChange={(e) => setParam("status", e.target.value)} aria-label="Status">
            <option value="em_aberto">Em aberto</option>
            {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{isPay ? v.label : v.label.replace("Paga", "Recebida").replace("Parcialmente paga", "Parcialmente recebida")}</option>)}
            <option value="todos">Todos</option>
          </NativeSelect>
          <Input type="date" className="w-40" value={sp.get("de") ?? ""} onChange={(e) => setParam("de", e.target.value || null)} aria-label="Vencimento de" />
          <Input type="date" className="w-40" value={sp.get("ate") ?? ""} onChange={(e) => setParam("ate", e.target.value || null)} aria-label="Vencimento até" />
          <NativeSelect className="w-48" value={sp.get("categoria") ?? ""} onChange={(e) => setParam("categoria", e.target.value || null)} aria-label="Categoria">
            <option value="">Todas as contas</option>{p.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </NativeSelect>
          {isPay && p.suppliers.length > 0 && (
            <NativeSelect className="w-48" value={sp.get("fornecedor") ?? ""} onChange={(e) => setParam("fornecedor", e.target.value || null)} aria-label="Fornecedor">
              <option value="">Todos os fornecedores</option>{p.suppliers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </NativeSelect>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {p.perms.renegotiate && selectedRows.length > 0 && (
            <Button variant="outline" size="sm" onClick={() => setDialog({ type: "reneg" })}><Handshake />Renegociar {selectedRows.length}</Button>
          )}
          {p.perms.export && (
            <Dropdown>
              <DropdownTrigger asChild><Button variant="outline" size="sm"><Download />Exportar</Button></DropdownTrigger>
              <DropdownContent>
                <DropdownItem asChild><a href={exportHref("xlsx")}>Excel (.xlsx)</a></DropdownItem>
                <DropdownItem asChild><a href={exportHref("csv")}>CSV</a></DropdownItem>
              </DropdownContent>
            </Dropdown>
          )}
          {p.perms.import && <Button variant="outline" size="sm" onClick={() => setDialog({ type: "import" })}><FileUp />Importar</Button>}
          {p.perms.create && !p.cardMode && <Button size="sm" onClick={() => setDialog({ type: "new" })}><Plus />{p.supplierMode ? "Novo boleto" : isPay ? "Nova conta a pagar" : "Nova conta a receber"}</Button>}
        </div>
      </div>

      {p.rows.length === 0 ? (
        <EmptyState title="Nenhum título encontrado" description={sp.toString() ? "Ajuste os filtros." : isPay ? "Cadastre a primeira conta a pagar ou importe uma planilha." : "Vendas a prazo e no cartão aparecem aqui automaticamente."} />
      ) : (
        <div className="relative overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-surface-2/60 text-left text-[12px] text-muted">
              <tr>
                {isPay && p.perms.renegotiate && <th className="w-8 px-3 py-2.5"><span className="sr-only">Selecionar</span></th>}
                <th className="px-3 py-2.5 font-medium">Vencimento</th>
                <th className="px-3 py-2.5 font-medium">Descrição</th>
                {!p.supplierMode && <th className="px-3 py-2.5 font-medium">{isPay ? "Fornecedor" : "Origem"}</th>}
                <th className="px-3 py-2.5 font-medium">{isPay ? "Conta" : "Categoria"}</th>
                {p.cardMode && <th className="px-3 py-2.5 text-right font-medium">Bruto</th>}
                {p.cardMode && <th className="px-3 py-2.5 text-right font-medium">Taxa</th>}
                <th className="px-3 py-2.5 text-right font-medium">{p.cardMode ? "Líquido" : p.supplierMode ? "Valor" : "Original"}</th>
                <th className="px-3 py-2.5 text-right font-medium">Em aberto</th>
                {!p.supplierMode && <th className="px-3 py-2.5 text-right font-medium">Atualizado</th>}
                <th className="px-3 py-2.5 font-medium">{isPay ? "Pagamento" : p.cardMode ? "Recebido" : "Recebimento"}</th>
                <th className="px-3 py-2.5 font-medium">Status</th>
                <th className="px-3 py-2.5"><span className="sr-only">Ações</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border bg-surface">
              {p.rows.map((r) => {
                const open = ["pendente", "parcial"].includes(r.status);
                return (
                  <tr key={r.id} className={cn("hover:bg-surface-2/40", r.display_status === "vencida" && "bg-danger/[0.03]")}>
                    {isPay && p.perms.renegotiate && (
                      <td className="px-3 py-2.5">
                        <input type="checkbox" disabled={!selectable(r)} checked={selected.has(r.id)} aria-label={`Selecionar ${r.description}`}
                          onChange={(e) => setSelected((s) => { const n = new Set(s); if (e.target.checked) n.add(r.id); else n.delete(r.id); return n; })} />
                      </td>
                    )}
                    <td className="whitespace-nowrap px-3 py-2.5 tabular">
                      {formatDate(r.due_date)}
                      {r.days_late > 0 && open && <span className="block text-[11px] text-danger">{r.days_late} dia(s) de atraso</span>}
                    </td>
                    <td className="max-w-72 px-3 py-2.5">
                      <p className="truncate font-medium">{r.description}</p>
                      <p className="truncate text-[11px] text-subtle">
                        {[r.document_number && `Doc. ${r.document_number}`, r.issue_date && `Emissão ${formatDate(r.issue_date)}`,
                          r.debt_id && "Dívida", r.renegotiation_id && "Renegociação", r.attachments_count > 0 && `${r.attachments_count} anexo(s)`].filter(Boolean).join(" · ")}
                      </p>
                    </td>
                    {!p.supplierMode && <td className="max-w-48 truncate px-3 py-2.5 text-muted">
                      {isPay ? (r.supplier_name ?? r.counterparty ?? "—")
                        : r.sale_id ? <>{p.cardMode && r.acquirer_name ? `${r.acquirer_name} · ` : ""}{p.cardMode && r.card_brand ? `${r.card_brand.toUpperCase()} · ` : ""}Venda {r.sale_date ? formatDate(r.sale_date) : ""}<span className="block text-[11px]">{METHOD[r.payment_method ?? ""] ?? ""}{r.installment_total ? ` ${r.installment_number}/${r.installment_total}` : ""}</span></>
                        : (r.counterparty ?? "—")}
                    </td>}
                    <td className="max-w-40 truncate px-3 py-2.5 text-muted">{r.category_name ?? "—"}</td>
                    {p.cardMode && <td className="px-3 py-2.5 text-right tabular">{formatBRL(r.gross_amount)}</td>}
                    {p.cardMode && <td className="px-3 py-2.5 text-right tabular text-muted">{formatBRL(r.fee_amount)}</td>}
                    <td className="px-3 py-2.5 text-right tabular">{formatBRL(r.amount)}</td>
                    <td className="px-3 py-2.5 text-right font-medium tabular">{open ? formatBRL(r.open_amount) : "—"}</td>
                    {!p.supplierMode && <td className={cn("px-3 py-2.5 text-right tabular", r.updated_amount > r.open_amount + 0.005 && "text-danger")}>{open ? formatBRL(r.updated_amount) : "—"}</td>}
                    <td className="whitespace-nowrap px-3 py-2.5 text-[12px] text-muted">
                      {r.paid_at ? <>{formatDate(r.paid_at)}{p.cardMode && <span className={cn("block tabular", Math.abs(Number(r.total_paid) - Number(r.amount)) > 0.005 ? "text-danger" : "")}>{formatBRL(r.total_paid)}{Math.abs(Number(r.total_paid) - Number(r.amount)) > 0.005 ? ` (dif. ${formatBRL(Number(r.total_paid) - Number(r.amount))})` : ""}</span>}</>
                        : r.paid_amount > 0 ? `${formatBRL(r.paid_amount)} pago` : "—"}
                    </td>
                    <td className="px-3 py-2.5"><StatusBadge status={r.display_status} kind={p.kind} /></td>
                    <td className="px-3 py-2.5 text-right">
                      <div className="flex items-center justify-end gap-1">
                        {open && p.perms.create && <Button size="sm" variant="outline" onClick={() => setDialog({ type: "pay", row: r })}>{isPay ? "Pagar" : "Receber"}</Button>}
                        <Dropdown>
                          <DropdownTrigger asChild><Button variant="ghost" size="icon" className="size-8" aria-label="Mais ações"><MoreHorizontal /></Button></DropdownTrigger>
                          <DropdownContent>
                            <DropdownItem onSelect={() => setDialog({ type: "pay", row: r })}>Histórico de {isPay ? "pagamentos" : "recebimentos"}</DropdownItem>
                            <DropdownItem onSelect={() => setDialog({ type: "files", row: r })}><Paperclip />Anexos</DropdownItem>
                            {p.perms.edit && open && !r.sale_id && !r.debt_id && !r.renegotiation_id && <DropdownItem onSelect={() => setDialog({ type: "edit", row: r })}>Editar</DropdownItem>}
                            {p.perms.edit && r.status === "pendente" && r.paid_amount === 0 && (<>
                              <DropdownSeparator />
                              <DropdownItem className="text-danger" onSelect={() => setDialog({ type: "cancel", row: r })}>Cancelar título</DropdownItem>
                            </>)}
                          </DropdownContent>
                        </Dropdown>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {pages > 1 && (
        <div className="mt-3 flex items-center justify-between text-[13px] text-muted">
          <span>{p.count} títulos · página {p.page} de {pages}</span>
          <div className="flex gap-1">
            <Button variant="outline" size="icon" className="size-8" disabled={p.page <= 1} onClick={() => setParam("pagina", String(p.page - 1))} aria-label="Página anterior"><ChevronLeft /></Button>
            <Button variant="outline" size="icon" className="size-8" disabled={p.page >= pages} onClick={() => setParam("pagina", String(p.page + 1))} aria-label="Próxima página"><ChevronRight /></Button>
          </div>
        </div>
      )}
      {isPay && pathname.startsWith("/financeiro") && <p className="mt-3 text-[12px] text-subtle">Valor atualizado = saldo em aberto + multa e juros de mora estimados pelos percentuais do título. Parcelas de dívidas e renegociações são geridas em <Link href="/financeiro/endividamento" className="underline">Endividamento</Link>.</p>}

      <Dialog open={dialog !== null} onOpenChange={(o) => !o && close()}>
        {dialog?.type === "new" && <DialogContent title={isPay ? "Nova conta a pagar" : "Nova conta a receber"} className="max-w-2xl"><EntryEditor kind={p.kind} defaults={p.defaults} onDone={close} /></DialogContent>}
        {dialog?.type === "edit" && (
          <DialogContent title="Editar lançamento" className="max-w-2xl">
            <EntryEditor kind={p.kind} onDone={close} entry={{ ...dialog.row, amount: Number(dialog.row.amount), fine_pct: Number(dialog.row.fine_pct), interest_month_pct: Number(dialog.row.interest_month_pct) }} />
          </DialogContent>
        )}
        {dialog?.type === "pay" && (
          <DialogContent title={dialog.row.description} description={`Vencimento ${formatDate(dialog.row.due_date)}`} className="max-w-2xl">
            <PaymentDialog row={{ ...dialog.row, amount: Number(dialog.row.amount), paid_amount: Number(dialog.row.paid_amount), open_amount: Number(dialog.row.open_amount),
              updated_amount: Number(dialog.row.updated_amount), est_fine: Number(dialog.row.est_fine), est_interest: Number(dialog.row.est_interest) }}
              canPay={p.perms.create} canReverse={p.perms.delete} onDone={close} />
          </DialogContent>
        )}
        {dialog?.type === "files" && <DialogContent title="Anexos" description={dialog.row.description}><AttachmentsDialog orgId={p.orgId} entryId={dialog.row.id} canEdit={p.perms.edit} /></DialogContent>}
        {dialog?.type === "import" && <DialogContent title={isPay ? "Importar contas a pagar" : "Importar contas a receber"} className="max-w-3xl"><ImportDialog mode={p.kind} onDone={close} /></DialogContent>}
        {dialog?.type === "cancel" && (
          <DialogContent title="Cancelar título" description={dialog.row.description}>
            <CancelForm onConfirm={async (reason) => {
              const res = await cancelTitle(dialog.row.id, reason);
              if (res.ok) { toast.success(res.message); router.refresh(); close(); } else toast.error(res.error);
            }} />
          </DialogContent>
        )}
        {dialog?.type === "reneg" && (
          <DialogContent title="Renegociar contas selecionadas" className="max-w-xl">
            <RenegotiateDialog rows={selectedRows} onDone={() => { setSelected(new Set()); close(); }} />
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}

function CancelForm({ onConfirm }: { onConfirm: (reason: string) => Promise<void> }) {
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  return (
    <form className="grid gap-3 p-5" onSubmit={async (e) => { e.preventDefault(); setBusy(true); await onConfirm(reason); setBusy(false); }}>
      <p className="text-sm text-muted">O título deixa de contar no caixa e nos relatórios. O cancelamento e o motivo ficam registrados na auditoria.</p>
      <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motivo (obrigatório)" autoFocus aria-label="Motivo" />
      <div className="flex justify-end"><Button type="submit" variant="danger" loading={busy} disabled={reason.trim().length < 3}>Cancelar título</Button></div>
    </form>
  );
}
