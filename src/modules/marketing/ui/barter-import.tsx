"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Download, FileUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { confirmBarterImport, previewBarterImport, type BarterImportPreview } from "@/modules/marketing/actions";
import { BARTER_TEMPLATE } from "@/lib/marketing/barter-template";
import { downloadCSV, toCSV } from "@/lib/csv";
import { formatBRL, formatDate } from "@/lib/format";

const TIPO: Record<string, string> = { pacote: "Pacote", divulgacao: "Divulgação", retirada: "Retirada", credito: "Crédito" };

/** Importação do histórico de permutas: arquivo → prévia validada → confirmação. */
export function BarterImport({ onDone }: { onDone: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [preview, setPreview] = React.useState<BarterImportPreview | null>(null);
  const [errors, setErrors] = React.useState<{ linha: number; erro: string }[]>([]);
  const fileRef = React.useRef<HTMLInputElement>(null);

  async function onFile(file: File) {
    const fd = new FormData(); fd.set("file", file);
    setBusy(true); const r = await previewBarterImport(fd); setBusy(false);
    if (!r.ok) return toast.error(r.error);
    setErrors([]); setPreview(r.data!);
  }
  async function confirm() {
    if (!preview) return;
    setBusy(true);
    const r = await confirmBarterImport(preview.rows.filter((x) => x.status === "ok").map((x) => x.data!));
    setBusy(false);
    if (!r.ok) return toast.error(r.error);
    toast.success(r.message);
    router.refresh();
    if (r.data?.erros.length) { setErrors(r.data.erros); setPreview(null); } else onDone();
  }

  return (
    <div className="grid gap-4 p-5">
      {!preview ? (
        <>
          <p className="text-sm text-muted">Uma linha por <strong>pacote</strong>, <strong>divulgação</strong>, <strong>retirada</strong> ou <strong>crédito</strong>. Aceita .xlsx e .csv (separador ; ou ,), datas DD/MM/AAAA e valores 1.234,56. Nada é gravado antes da sua confirmação, e reimportar o mesmo arquivo não duplica.</p>
          <div className="flex flex-wrap gap-2">
            <input ref={fileRef} type="file" accept=".csv,.xlsx,.txt" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); e.target.value = ""; }} />
            <Button loading={busy} onClick={() => fileRef.current?.click()}><FileUp />Escolher arquivo</Button>
            <Button variant="outline" onClick={() => downloadCSV("modelo-permutas-influencers.csv", toCSV(BARTER_TEMPLATE.headers, BARTER_TEMPLATE.examples))}><Download />Baixar modelo</Button>
          </div>
          <div className="grid gap-1 rounded-md bg-surface-2 p-3 text-[12px] text-muted">
            <p><strong className="text-foreground">pacote:</strong> data = início, fim = fim do pacote, valor = permuta do mês, descricao = o combinado.</p>
            <p><strong className="text-foreground">divulgacao:</strong> data em que divulgou, descricao = o que divulgou (formato e link opcionais). Precisa de um pacote dela cobrindo a data, na planilha ou já cadastrado.</p>
            <p><strong className="text-foreground">retirada:</strong> data, valor e produtos. <strong className="text-foreground">credito:</strong> data, valor e motivo. São ligados ao pacote que cobre a data.</p>
            <p>Influencer que ainda não existe é cadastrada pelo nome. Use o nome igual em todas as linhas.</p>
          </div>
          {errors.length > 0 && (
            <div className="rounded-md border border-danger/30 bg-danger/5 p-3 text-[12px] text-danger">
              <p className="font-medium">Linhas não importadas:</p>
              <ul className="mt-1 list-disc pl-4">{errors.map((e) => <li key={e.linha}>Linha {e.linha}: {e.erro}</li>)}</ul>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="flex flex-wrap gap-2 text-sm">
            <Badge variant="success">{preview.summary.ok} válida(s)</Badge>
            <Badge variant="danger">{preview.summary.erro} com erro</Badge>
            <Badge variant="warning">{preview.summary.duplicado} duplicada(s)</Badge>
          </div>
          <div className="max-h-[50vh] overflow-auto rounded-md border border-border">
            <table className="w-full text-[13px]">
              <thead className="sticky top-0 bg-surface-2 text-left text-[12px] text-muted">
                <tr><th className="px-2 py-2">Linha</th><th className="px-2 py-2">Influencer</th><th className="px-2 py-2">Tipo</th><th className="px-2 py-2">Data</th><th className="px-2 py-2 text-right">Valor</th><th className="px-2 py-2">Descrição</th><th className="px-2 py-2">Situação</th></tr>
              </thead>
              <tbody className="divide-y divide-border">{preview.rows.map((r) => { const d = r.data; return (
                <tr key={r.line} className={r.status === "erro" ? "bg-danger/5" : r.status === "duplicado" ? "bg-warning/5" : ""}>
                  <td className="px-2 py-1.5 tabular text-muted">{r.line}</td>
                  <td className="px-2 py-1.5">{d?.influencer ?? r.raw.influencer ?? "—"}</td>
                  <td className="px-2 py-1.5">{d ? TIPO[d.tipo] : r.raw.tipo ?? "—"}</td>
                  <td className="px-2 py-1.5 tabular">{d ? `${formatDate(d.data)}${d.fim ? ` a ${formatDate(d.fim)}` : ""}` : "—"}</td>
                  <td className="px-2 py-1.5 text-right tabular">{d?.valor != null ? formatBRL(d.valor) : ""}</td>
                  <td className="max-w-64 truncate px-2 py-1.5">{d?.descricao ?? ""}</td>
                  <td className="px-2 py-1.5">{r.status === "ok" ? <span className="text-success">OK</span> : <span className={r.status === "erro" ? "text-danger" : "text-warning"}>{r.errors.join("; ")}</span>}</td>
                </tr>); })}</tbody>
            </table>
          </div>
          <div className="flex justify-between gap-2 border-t border-border pt-4">
            <Button variant="outline" onClick={() => setPreview(null)}>Escolher outro arquivo</Button>
            <Button loading={busy} disabled={preview.summary.ok === 0} onClick={confirm}>Importar {preview.summary.ok} linha(s)</Button>
          </div>
        </>
      )}
    </div>
  );
}
