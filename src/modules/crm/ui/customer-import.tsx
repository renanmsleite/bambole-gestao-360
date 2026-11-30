"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Download, FileUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Field, NativeSelect } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { confirmCustomerImport, previewCustomerImport } from "@/modules/crm/actions";
import { CUSTOMER_TEMPLATE_HEADERS, type CustomerPreview } from "@/lib/crm";
import { downloadCSV, toCSV } from "@/lib/csv";

type Preview = { rows: CustomerPreview[]; summary: { ok: number; erro: number; duplicado: number } };

export function CustomerImport() {
  const router = useRouter();
  const [preview, setPreview] = React.useState<Preview | null>(null);
  const [file, setFile] = React.useState("");
  const [mode, setMode] = React.useState<"mesclar" | "ignorar">("mesclar");
  const [busy, setBusy] = React.useState(false);
  const [result, setResult] = React.useState<{ criados: number; mesclados: number; ignorados: number; erros: { linha: number; erro: string }[] } | null>(null);
  const template = () => downloadCSV("modelo-clientes.csv", toCSV(CUSTOMER_TEMPLATE_HEADERS, [
    ["Maria Souza", "(16) 99999-0000", "maria@email.com", "Jaboticabal", "@mariasouza", "Instagram", "15/03/2025", "sim", "Kyly; Brandili", "4; 6", "Conjuntos; Pijamas", ""],
    ["Joana Lima", "16 98888-0000", "", "Taquaritinga", "", "Loja física", "", "", "Tip Top", "P", "", "Prefere contato à tarde"],
  ]));
  return (
    <div className="grid gap-3">
      <Card><CardHeader><div><CardTitle>1. Envie a planilha de clientes</CardTitle>
        <CardDescription>.csv ou .xlsx até 5 MB e 10.000 linhas. Deduplicação por telefone (com ou sem 55) e por e-mail, dentro do arquivo e contra a base. Consentimento só entra quando a coluna diz claramente “sim” ou “não”: vazio nunca vira autorização.</CardDescription></div>
        <Button size="sm" variant="outline" onClick={template}><Download />Modelo</Button></CardHeader>
        <CardContent>
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border-strong p-6 text-sm hover:bg-surface-2">
            <FileUp className="size-5 text-muted" /><span>{busy && !preview ? "Lendo arquivo…" : file || "Clique para escolher o arquivo"}</span>
            <input type="file" accept=".csv,.xlsx,.txt" className="sr-only" onChange={async (e) => {
              const f = e.target.files?.[0]; if (!f) return;
              setFile(f.name); setPreview(null); setResult(null); setBusy(true);
              const fd = new FormData(); fd.append("file", f);
              const r = await previewCustomerImport(fd); setBusy(false);
              if (r.ok && r.data) setPreview(r.data); else if (!r.ok) toast.error(r.error);
              e.target.value = "";
            }} />
          </label>
        </CardContent></Card>
      {preview && <Card><CardHeader><div><CardTitle>2. Confira a prévia</CardTitle><CardDescription>{preview.rows.length} linhas. Nada foi gravado ainda.</CardDescription></div>
        <div className="flex gap-1"><Badge variant="success">{preview.summary.ok} válidas</Badge>{preview.summary.duplicado > 0 && <Badge variant="outline">{preview.summary.duplicado} repetidas no arquivo</Badge>}{preview.summary.erro > 0 && <Badge variant="danger">{preview.summary.erro} com erro</Badge>}</div></CardHeader>
        <CardContent className="grid gap-3">
          <div className="max-h-96 overflow-auto rounded-lg border border-border"><table className="w-full text-sm">
            <thead className="sticky top-0 bg-surface-2 text-left text-[12px] text-muted"><tr><th className="px-3 py-2 font-medium">Linha</th><th className="px-3 py-2 font-medium">Nome</th><th className="px-3 py-2 font-medium">Contato</th><th className="px-3 py-2 font-medium">Preferências</th><th className="px-3 py-2 font-medium">Consentimento</th><th className="px-3 py-2 font-medium">Situação</th></tr></thead>
            <tbody className="divide-y divide-border bg-surface">{preview.rows.slice(0, 400).map((r) => <tr key={r.line}>
              <td className="px-3 py-2 tabular text-muted">{r.line}</td><td className="px-3 py-2">{r.data?.name ?? "—"}</td>
              <td className="px-3 py-2 text-[12px]">{[r.data?.phone, r.data?.email].filter(Boolean).join(" · ") || "—"}</td>
              <td className="px-3 py-2 text-[12px]">{r.data ? [...r.data.brands, ...r.data.sizes.map((s) => `tam. ${s}`)].join(", ") || "—" : "—"}</td>
              <td className="px-3 py-2 text-[12px]">{r.data?.consent === "true" ? "sim" : r.data?.consent === "false" ? "não" : "não informado"}</td>
              <td className="px-3 py-2 text-[12px]">{r.status === "ok" ? <span className="text-success">ok</span> : <span className="text-danger">{r.errors.join(" ")}</span>}{r.warnings.length > 0 && <span className="block text-warning">{r.warnings.join(" ")}</span>}</td></tr>)}</tbody></table></div>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Quando o cliente já existir" htmlFor="ci-mode"><NativeSelect id="ci-mode" value={mode} onChange={(e) => setMode(e.target.value as "mesclar" | "ignorar")}>
              <option value="mesclar">Completar só os campos vazios</option><option value="ignorar">Não alterar</option></NativeSelect></Field>
            <Button loading={busy} disabled={!preview.summary.ok} onClick={async () => {
              setBusy(true);
              const r = await confirmCustomerImport({ rows: preview.rows.filter((x) => x.status === "ok").map((x) => x.data!), mode, fileName: file });
              setBusy(false);
              if (r.ok && r.data) { toast.success(r.message); setResult(r.data); setPreview(null); router.refresh(); } else if (!r.ok) toast.error(r.error);
            }}>Importar {preview.summary.ok} cliente(s)</Button>
          </div>
        </CardContent></Card>}
      {result && <Card><CardHeader><CardTitle>Resultado</CardTitle></CardHeader><CardContent className="text-[13px]">
        <p>{result.criados} novos · {result.mesclados} já existiam ({mode === "mesclar" ? "campos vazios completados" : "mantidos"}) · {result.ignorados} ignorados · {result.erros.length} erros</p>
        {result.erros.length > 0 && <ul className="mt-2 list-disc pl-5 text-danger">{result.erros.slice(0, 50).map((e) => <li key={e.linha}>Item {e.linha}: {e.erro}</li>)}</ul>}
      </CardContent></Card>}
    </div>
  );
}
