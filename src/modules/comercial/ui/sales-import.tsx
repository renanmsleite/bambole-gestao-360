"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Download, FileUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Field, NativeSelect } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { confirmSalesImport, previewSalesImport, type SalesImportPreview } from "@/modules/comercial/actions";
import { SALE_TEMPLATE_HEADERS } from "@/lib/commercial/import";
import { downloadCSV, toCSV } from "@/lib/csv";
import { formatBRL, formatDate } from "@/lib/format";

type Result = { created: number; skipped: number; errors: { index: number; external_id: string | null; level: string; message: string }[] };

export function SalesImport({ units, currentUnitId }: { units: { id: string; name: string }[]; currentUnitId: string | null }) {
  const router = useRouter();
  const [preview, setPreview] = React.useState<SalesImportPreview | null>(null);
  const [fileName, setFileName] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [unit, setUnit] = React.useState(currentUnitId ?? units[0]?.id ?? "");
  const [fin, setFin] = React.useState(false);
  const [stock, setStock] = React.useState(false);
  const [result, setResult] = React.useState<Result | null>(null);
  const ok = preview?.sales.filter((s) => s.status === "ok") ?? [];

  const template = () => downloadCSV("modelo-importacao-vendas.csv", toCSV(SALE_TEMPLATE_HEADERS, [
    ["1001", "28/11/2026", "15:42", "Maria Souza", "(16) 99999-0000", "Ana", "Loja física", "", "Cartão de crédito", "3", "10,00", "Conjunto moletom", "KY-001-4", "Kyly", "Conjuntos", "4", "Rosa", "1", "129,90", "129,90", "52,00"],
    ["1001", "28/11/2026", "15:42", "Maria Souza", "(16) 99999-0000", "Ana", "Loja física", "", "Cartão de crédito", "3", "10,00", "Meia kit 3", "LP-77", "Lupo", "Meias", "P", "", "2", "29,90", "29,90", "11,00"],
  ]));

  return (
    <div className="grid gap-3">
      <Card>
        <CardHeader><div><CardTitle>1. Envie a planilha exportada do ERP</CardTitle>
          <CardDescription>Uma linha por item; linhas com o mesmo número de documento viram uma venda. Aceita .csv (; ou ,) e .xlsx até 5 MB. Os nomes das colunas mais comuns de ERPs são reconhecidos automaticamente.</CardDescription></div>
          <Button size="sm" variant="outline" onClick={template}><Download />Modelo</Button></CardHeader>
        <CardContent>
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border-strong p-6 text-sm hover:bg-surface-2">
            <FileUp className="size-5 text-muted" />
            <span>{busy && !preview ? "Lendo arquivo…" : fileName || "Clique para escolher o arquivo"}</span>
            <input type="file" accept=".csv,.xlsx,.txt" className="sr-only" onChange={async (e) => {
              const file = e.target.files?.[0]; if (!file) return;
              setFileName(file.name); setPreview(null); setResult(null); setBusy(true);
              const fd = new FormData(); fd.append("file", file);
              const r = await previewSalesImport(fd); setBusy(false);
              if (r.ok && r.data) setPreview(r.data); else if (!r.ok) toast.error(r.error);
              e.target.value = "";
            }} />
          </label>
        </CardContent>
      </Card>

      {preview && (
        <Card>
          <CardHeader><div><CardTitle>2. Confira a prévia</CardTitle><CardDescription>{preview.summary.linhas} linhas · {preview.sales.length} vendas. Nada foi gravado ainda.</CardDescription></div>
            <div className="flex gap-1"><Badge variant="success">{preview.summary.ok} prontas</Badge>{preview.summary.duplicado > 0 && <Badge variant="outline">{preview.summary.duplicado} já importadas</Badge>}{preview.summary.erro > 0 && <Badge variant="danger">{preview.summary.erro} com erro</Badge>}</div></CardHeader>
          <CardContent className="grid gap-3">
            {preview.warnings.map((w) => <p key={w} className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-[13px]">{w}</p>)}
            <div className="max-h-96 overflow-auto rounded-lg border border-border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-surface-2 text-left text-[12px] text-muted"><tr><th className="px-3 py-2 font-medium">Documento</th><th className="px-3 py-2 font-medium">Data</th><th className="px-3 py-2 font-medium">Vendedor</th><th className="px-3 py-2 text-right font-medium">Itens</th><th className="px-3 py-2 text-right font-medium">Total</th><th className="px-3 py-2 font-medium">Situação</th></tr></thead>
                <tbody className="divide-y divide-border bg-surface">
                  {preview.sales.slice(0, 300).map((s) => (
                    <tr key={s.key}><td className="px-3 py-2">{s.sale?.external_id ?? (s.key.startsWith("__") ? `linha ${s.lines[0]}` : s.key)}</td>
                      <td className="px-3 py-2 tabular">{s.sale ? `${formatDate(s.sale.date)}${s.sale.time ? ` ${s.sale.time}` : ""}` : "—"}</td>
                      <td className="px-3 py-2">{s.sale?.seller_name ?? "—"}</td>
                      <td className="px-3 py-2 text-right tabular">{s.sale?.items.length ?? s.lines.length}</td>
                      <td className="px-3 py-2 text-right tabular">{formatBRL(s.total)}</td>
                      <td className="px-3 py-2">{s.status === "ok" ? <Badge variant="success">OK</Badge> : s.status === "duplicado" ? <Badge variant="outline">Já importada</Badge>
                        : <span className="text-[12px] text-danger">{s.errors.join(" ")}</span>}
                        {s.warnings.length > 0 && s.status === "ok" && <span className="block text-[11px] text-subtle">{s.warnings.join(" ")}</span>}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            {preview.sales.length > 300 && <p className="text-[12px] text-subtle">Mostrando 300 de {preview.sales.length} vendas.</p>}
          </CardContent>
        </Card>
      )}

      {preview && ok.length > 0 && !result && (
        <Card>
          <CardHeader><div><CardTitle>3. Escolha como integrar</CardTitle><CardDescription>Para histórico, o normal é importar só para análise comercial: o financeiro e o estoque provavelmente já foram registrados de outra forma.</CardDescription></div></CardHeader>
          <CardContent className="grid gap-4">
            {units.length > 1 && <Field label="Unidade das vendas" htmlFor="imp-unit"><NativeSelect id="imp-unit" value={unit} onChange={(e) => setUnit(e.target.value)}>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</NativeSelect></Field>}
            <label className="flex items-start gap-3 text-sm"><Switch checked={fin} onCheckedChange={setFin} aria-label="Gerar financeiro" />
              <span>Gerar recebíveis no financeiro<span className="block text-[12px] text-muted">Use só se essas vendas ainda não estão no financeiro (nem por importação de títulos). Ligado em vendas antigas duplica o caixa.</span></span></label>
            <label className="flex items-start gap-3 text-sm"><Switch checked={stock} onCheckedChange={setStock} aria-label="Baixar estoque" />
              <span>Baixar estoque dos produtos encontrados pelo SKU<span className="block text-[12px] text-muted">Só para vendas posteriores à última contagem de estoque.</span></span></label>
            <div className="flex justify-end">
              <Button loading={busy} onClick={async () => {
                setBusy(true);
                const r = await confirmSalesImport({ sales: ok.map((s) => s.sale!), unitId: unit, generateFinance: fin, applyStock: stock, fileName });
                setBusy(false);
                if (r.ok && r.data) { setResult(r.data); toast.success(r.message); router.refresh(); } else if (!r.ok) toast.error(r.error);
              }}>Importar {ok.length} venda(s)</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {result && (
        <Card>
          <CardHeader><CardTitle>Importação concluída</CardTitle></CardHeader>
          <CardContent className="grid gap-2 text-sm">
            <p><strong>{result.created}</strong> venda(s) criada(s) · {result.skipped} ignorada(s) por já existirem · {result.errors.filter((e) => e.level === "erro").length} erro(s).</p>
            {result.errors.length > 0 && (
              <ul className="max-h-64 space-y-1 overflow-auto text-[13px]">{result.errors.map((e, k) => (
                <li key={k} className={e.level === "erro" ? "text-danger" : "text-warning"}>{e.external_id ? `Documento ${e.external_id}` : `Venda ${e.index}`}: {e.message}</li>
              ))}</ul>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
