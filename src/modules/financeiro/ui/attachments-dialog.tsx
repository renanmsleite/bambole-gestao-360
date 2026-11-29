"use client";
import * as React from "react";
import { toast } from "sonner";
import { FileText, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/input";
import { ConfirmAction } from "@/components/ui/confirm";
import { createClient } from "@/lib/supabase/client";
import { attachmentSignedUrl, listAttachmentsFor, registerAttachmentFor, removeAttachment, type EntityType } from "@/modules/shared/attachments";
import { formatDateTime } from "@/lib/format";

const MAX = 10 * 1024 * 1024;
const ALLOWED = ["application/pdf", "image/png", "image/jpeg", "image/webp", "text/xml", "application/xml", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "text/csv"];

export function AttachmentsDialog({ orgId, entryId, canEdit, entityType = "financial_entry", categories }: {
  orgId: string; entryId: string; canEdit: boolean; entityType?: EntityType; categories?: [string, string][];
}) {
  const cats: [string, string][] = categories ?? [["documento", "Documento (boleto, NF)"], ["comprovante", "Comprovante"]];
  const [items, setItems] = React.useState<Awaited<ReturnType<typeof listAttachmentsFor>> | null>(null);
  const [category, setCategory] = React.useState<string>(cats[0]![0]);
  const [busy, setBusy] = React.useState(false);
  const input = React.useRef<HTMLInputElement>(null);
  const load = React.useCallback(() => { listAttachmentsFor(entityType, entryId).then(setItems, () => setItems([])); }, [entityType, entryId]);
  React.useEffect(load, [load]);

  async function upload(file: File) {
    if (file.size > MAX) return toast.error("Arquivo maior que 10 MB.");
    if (!ALLOWED.includes(file.type)) return toast.error("Envie PDF, imagem ou XML de nota fiscal.");
    setBusy(true);
    const safe = file.name.normalize("NFD").replace(/[^\w.-]+/g, "_").slice(-80);
    const path = `${orgId}/${entityType}/${entryId}/${crypto.randomUUID()}-${safe}`;
    const { error } = await createClient().storage.from("attachments").upload(path, file, { contentType: file.type });
    if (error) { setBusy(false); return toast.error("Falha no envio do arquivo."); }
    const r = await registerAttachmentFor({ entity_type: entityType, entity_id: entryId, storage_path: path, file_name: file.name, mime_type: file.type, size_bytes: file.size, category });
    setBusy(false);
    if (r.ok) { toast.success(r.message); load(); } else toast.error(r.error);
  }

  return (
    <div className="grid gap-4 p-5">
      {canEdit && (
        <div className="flex flex-wrap items-center gap-2">
          <NativeSelect value={category} onChange={(e) => setCategory(e.target.value)} className="w-52" aria-label="Tipo de anexo">
            {cats.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </NativeSelect>
          <input ref={input} type="file" className="hidden" accept=".pdf,.png,.jpg,.jpeg,.webp,.xml,.xlsx,.csv"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ""; }} />
          <Button loading={busy} onClick={() => input.current?.click()}><Upload />Enviar arquivo</Button>
          <span className="text-[12px] text-muted">PDF, imagem, XML ou planilha · até 10 MB · armazenamento privado</span>
        </div>
      )}
      {items === null ? <p className="text-sm text-muted">Carregando…</p> : items.length === 0 ? <p className="text-sm text-muted">Nenhum anexo.</p> : (
        <ul className="divide-y divide-border rounded-md border border-border">
          {items.map((a) => (
            <li key={a.id} className="flex items-center gap-3 px-3 py-2 text-sm">
              <FileText className="size-4 text-muted" />
              <button className="flex-1 truncate text-left hover:underline"
                onClick={async () => { const url = await attachmentSignedUrl(a.storage_path); if (url) window.open(url, "_blank", "noopener"); else toast.error("Não foi possível abrir."); }}>
                {a.file_name}
              </button>
              <span className="text-[12px] text-muted">{cats.find(([v]) => v === a.category)?.[1] ?? a.category} · {formatDateTime(a.created_at)}</span>
              {canEdit && (
                <ConfirmAction danger title="Remover anexo?" description={`"${a.file_name}" será excluído definitivamente.`} confirmLabel="Remover"
                  onConfirm={async () => { const r = await removeAttachment(a.id, a.storage_path); if (r.ok) { toast.success(r.message); load(); } else toast.error(r.error); }}
                  trigger={<Button variant="ghost" size="icon" className="size-7" aria-label="Remover"><Trash2 /></Button>} />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
