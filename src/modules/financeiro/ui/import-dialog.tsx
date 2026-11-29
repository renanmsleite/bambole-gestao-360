"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Download, FileUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { NativeSelect } from "@/components/ui/input";
import { confirmStatementImport, confirmTitlesImport, previewStatementImport, previewTitlesImport, type ImportPreview } from "@/modules/financeiro/actions";
import type { StatementRow, TitleRow } from "@/lib/finance/import";
import { toCSV, downloadCSV } from "@/lib/csv";
import { formatBRL, formatDate } from "@/lib/format";

const TEMPLATES = {
  pagar: { headers: ["descricao", "valor", "vencimento", "fornecedor", "categoria", "emissao", "competencia", "documento", "codigo_de_barras", "observacoes"],
    example: ["Boleto coleção verão", "1.250,00", "10/01/2027", "Kyly", "Compra de mercadorias", "05/12/2026", "", "NF 4521", "", ""] },
  receber: { headers: ["descricao", "valor", "vencimento", "cliente", "categoria", "emissao", "competencia", "documento", "observacoes"],
    example: ["Crediário Maria", "300,00", "15/01/2027", "Maria Souza", "Outras receitas", "", "", "", ""] },
  extrato: { headers: ["data", "descricao", "valor", "documento"], example: ["03/11/2026", "PIX RECEBIDO MARIA", "250,00", ""] },
};

/** Importação com 3 etapas: arquivo → prévia validada (erros e duplicadas) → confirmação. */
export function ImportDialog({ mode, accounts, onDone }: { mode: "pagar" | "receber" | "extrato"; accounts?: { id: string; name: string }[]; onDone: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [account, setAccount] = React.useState(accounts?.[0]?.id ?? "");
  const [preview, setPreview] = React.useState<ImportPreview<TitleRow> | ImportPreview<StatementRow> | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);

  async function onFile(file: File) {
    const fd = new FormData();
    fd.set("file", file);
    setBusy(true);
    let res;
    if (mode === "extrato") { fd.set("account_id", account); res = await previewStatementImport(fd); }
    else { fd.set("kind", mode); res = await previewTitlesImport(fd); }
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    setPreview(res.data!);
  }

  async function confirm() {
    if (!preview) return;
    const ok = preview.rows.filter((r) => r.status === "ok").map((r) => r.data!);
    setBusy(true);
    const res = mode === "extrato" ? await confirmStatementImport(account, ok as StatementRow[]) : await confirmTitlesImport(mode, ok as TitleRow[]);
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(res.message);
    router.refresh();
    onDone();
  }

  const t = TEMPLATES[mode];
  return (
    <div className="grid gap-4 p-5">
      {!preview ? (
        <>
          <p className="text-sm text-muted">Aceita <strong>.csv</strong> (separador ; ou ,) e <strong>.xlsx</strong>, até 5 MB e 2.000 linhas. Datas em DD/MM/AAAA, valores no padrão brasileiro. Nada é gravado antes da sua confirmação, e linhas já importadas são detectadas e ignoradas.</p>
          {mode === "extrato" && (
            <label className="grid gap-1.5 text-[13px] font-medium">Conta do extrato
              <NativeSelect value={account} onChange={(e) => setAccount(e.target.value)}>{accounts?.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</NativeSelect>
            </label>
          )}
          <div className="flex flex-wrap gap-2">
            <input ref={fileRef} type="file" accept=".csv,.xlsx,.txt" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); e.target.value = ""; }} />
            <Button loading={busy} disabled={mode === "extrato" && !account} onClick={() => fileRef.current?.click()}><FileUp />Escolher arquivo</Button>
            <Button variant="outline" onClick={() => downloadCSV(`modelo-${mode}.csv`, toCSV(t.headers, [t.example]))}><Download />Baixar modelo</Button>
          </div>
          <div className="rounded-md bg-surface-2 p-3 text-[12px] text-muted">
            Colunas reconhecidas: {t.headers.join(", ")}. {mode === "extrato" ? "Também aceita colunas separadas de crédito e débito." : "Categoria e fornecedor são associados pelo nome quando já cadastrados."}
          </div>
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
                <tr><th className="px-2 py-2">Linha</th><th className="px-2 py-2">Data</th><th className="px-2 py-2">Descrição</th><th className="px-2 py-2 text-right">Valor</th><th className="px-2 py-2">Situação</th></tr>
              </thead>
              <tbody className="divide-y divide-border">
                {preview.rows.map((r) => {
                  const d = r.data as (TitleRow & StatementRow) | null;
                  return (
                    <tr key={r.line} className={r.status === "erro" ? "bg-danger/5" : r.status === "duplicado" ? "bg-warning/5" : ""}>
                      <td className="px-2 py-1.5 tabular text-muted">{r.line}</td>
                      <td className="px-2 py-1.5 tabular">{d ? formatDate(d.due_date ?? d.line_date) : "—"}</td>
                      <td className="max-w-64 truncate px-2 py-1.5">{d?.description ?? Object.values(r.raw).join(" · ")}</td>
                      <td className="px-2 py-1.5 text-right tabular">{d ? formatBRL(d.amount) : "—"}</td>
                      <td className="px-2 py-1.5">{r.status === "ok" ? <span className="text-success">OK</span> : <span className={r.status === "erro" ? "text-danger" : "text-warning"}>{r.errors.join("; ")}</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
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
