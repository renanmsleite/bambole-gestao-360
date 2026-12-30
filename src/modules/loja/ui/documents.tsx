"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FileText, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, NativeSelect } from "@/components/ui/input";
import { ConfirmAction } from "@/components/ui/confirm";
import { uploadAttachment } from "@/modules/shared/upload";
import { attachmentSignedUrl, removeAttachment } from "@/modules/shared/attachments";
import { formatDateTime } from "@/lib/format";
import type { SupplierDocument } from "../queries";

const KINDS: [string, string][] = [["nota_fiscal", "Nota fiscal"], ["boleto", "Boleto"], ["comprovante", "Comprovante"], ["documento", "Outro documento"]];
const MAX_MB = 10, OK = /\.(pdf|png|jpe?g|webp|xml)$/i;

/** Envia notas fiscais, boletos e comprovantes do fornecedor, ligados ou não a um lançamento. */
export function SendDocumentButton({ orgId, supplierId, bills, kind = "nota_fiscal", label = "Enviar nota fiscal", variant = "outline" }: {
  orgId: string; supplierId: string; bills: { id: string; label: string }[]; kind?: string; label?: string; variant?: "outline" | "default";
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget), files = (f.getAll("files") as File[]).filter((x) => x.size > 0), bill = String(f.get("bill") ?? "");
    if (!files.length) return void toast.error("Escolha o arquivo.");
    const bad = files.find((x) => x.size > MAX_MB * 1024 * 1024 || !OK.test(x.name));
    if (bad) return void toast.error(OK.test(bad.name) ? `"${bad.name}" passa de ${MAX_MB} MB.` : "Envie PDF, foto ou XML.");
    setBusy(true);
    const sent = await Promise.all(files.map((x) => uploadAttachment(orgId, bill ? "financial_entry" : "supplier", bill || supplierId, x, String(f.get("kind"))).catch(() => ({ ok: false as const, error: "Falha no envio do arquivo." }))));
    setBusy(false);
    const failed = files.filter((_, i) => !sent[i]!.ok);
    router.refresh();
    if (failed.length) return void toast.error(`Não foi enviado: ${failed.map((x) => x.name).join(", ")}. Tente de novo só com ${failed.length > 1 ? "esses arquivos" : "esse arquivo"}.`);
    toast.success(files.length > 1 ? `${files.length} arquivos enviados.` : "Arquivo enviado.");
    setOpen(false);
  }
  return (
    <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
      <Button size="sm" variant={variant} onClick={() => setOpen(true)}><Upload />{label}</Button>
      {open && (
        <DialogContent title="Enviar documento" description="PDF, foto ou XML da nota, até 10 MB cada.">
          <form className="grid gap-4 p-5" onSubmit={submit}>
            <Field label="Tipo" htmlFor="doc-kind"><NativeSelect id="doc-kind" name="kind" defaultValue={kind}>{KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</NativeSelect></Field>
            <Field label="Arquivos" htmlFor="doc-files">
              <input id="doc-files" name="files" type="file" multiple required accept=".pdf,.png,.jpg,.jpeg,.webp,.xml"
                className="w-full rounded-md border border-border-strong bg-surface p-1.5 text-[13px] file:mr-3 file:rounded-md file:border-0 file:bg-surface-2 file:px-3 file:py-1.5 file:text-[13px] file:font-semibold file:text-foreground" />
            </Field>
            {bills.length > 0 && (
              <Field label="De qual lançamento? (opcional)" htmlFor="doc-bill">
                <NativeSelect id="doc-bill" name="bill" defaultValue=""><option value="">Do fornecedor, sem lançamento</option>{bills.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}</NativeSelect>
              </Field>
            )}
            <div className="flex justify-end"><Button type="submit" loading={busy}>Enviar</Button></div>
          </form>
        </DialogContent>
      )}
    </Dialog>
  );
}

export function DocumentList({ docs, canEdit }: { docs: SupplierDocument[]; canEdit: boolean }) {
  const router = useRouter();
  const [kind, setKind] = React.useState("");
  const kinds = KINDS.filter(([k]) => docs.some((d) => d.category === k)), shown = docs.filter((d) => !kind || d.category === kind);
  async function view(path: string) {
    // A aba abre no toque (senão o iPhone bloqueia) e recebe o endereço em seguida
    const tab = window.open("", "_blank");
    const url = await attachmentSignedUrl(path).catch(() => null);
    if (!url) { tab?.close(); return void toast.error("Não foi possível abrir o arquivo."); }
    if (tab) { tab.opener = null; tab.location.href = url; } else window.location.assign(url);
  }
  if (!docs.length) return <p className="py-3 text-[13px] text-muted">Nenhuma nota fiscal ou boleto enviado ainda.</p>;
  return (
    <>
      {kinds.length > 1 && (
        <NativeSelect className="mb-2 w-52" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Tipo de documento">
          <option value="">Todos os documentos</option>{kinds.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </NativeSelect>
      )}
      <ul className="divide-y divide-border">
        {shown.map((d) => (
          <li key={d.id} className="flex items-center gap-3 py-2.5">
            <FileText className="size-[18px] shrink-0 text-muted" strokeWidth={1.75} aria-hidden />
            <button type="button" className="min-w-0 flex-1 text-left hover:underline" onClick={() => view(d.storage_path)}>
              <span className="block truncate text-[13px] font-medium">{d.file_name}</span>
              <span className="block truncate text-[12px] text-muted">{[KINDS.find(([k]) => k === d.category)?.[1] ?? "Documento", d.entry, formatDateTime(d.created_at)].filter(Boolean).join(" · ")}</span>
            </button>
            {canEdit && (
              <ConfirmAction danger title="Remover documento?" description={`"${d.file_name}" será excluído definitivamente.`} confirmLabel="Remover"
                onConfirm={async () => { const r = await removeAttachment(d.id, d.storage_path); if (r.ok) { toast.success("Documento removido."); router.refresh(); } else toast.error(r.error); }}
                trigger={<Button variant="ghost" size="icon" className="size-8 text-subtle" aria-label={`Remover ${d.file_name}`}><Trash2 /></Button>} />
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
