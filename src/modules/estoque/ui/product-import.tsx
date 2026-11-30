"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Download, FileUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Field, NativeSelect } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatBRL } from "@/lib/format";
import { PRODUCT_TEMPLATE_HEADERS, type ProductPreview } from "@/lib/stock";
import { downloadCSV, toCSV } from "@/lib/csv";
import { confirmProductImport, previewProductImport } from "@/modules/estoque/actions";

type Preview = { rows: ProductPreview[]; summary: { ok: number; erro: number; duplicado: number; pecas: number } };
type Result = { criados: number; atualizados: number; ignorados: number; movimentados: number; erros: { linha: number; erro: string }[]; avisos: { linha: number; aviso: string }[] };

export function ProductImport({ units }: { units: { id: string; name: string }[] }) {
  const router = useRouter();
  const [preview, setPreview] = React.useState<Preview | null>(null);
  const [file, setFile] = React.useState("");
  const [unit, setUnit] = React.useState(units[0]?.id ?? "");
  const [mode, setMode] = React.useState<"criar_atualizar" | "so_criar" | "so_atualizar">("criar_atualizar");
  const [stockMode, setStockMode] = React.useState<"definir" | "somar" | "ignorar">("definir");
  const [source, setSource] = React.useState<"planilha" | "erp" | "ecommerce" | "tray">("planilha");
  const [busy, setBusy] = React.useState(false);
  const [result, setResult] = React.useState<Result | null>(null);
  const template = () => downloadCSV("modelo-produtos.csv", toCSV(PRODUCT_TEMPLATE_HEADERS, [
    ["KY-MOL-01-4-ROSA", "7891234567890", "Conjunto moletom unicórnio", "Kyly", "Kyly Indústria", "Inverno 2026", "Conjuntos", "Moletom", "KY-MOL-01", "4", "Rosa", "52,90", "139,90", "", "6", "Arara 2", "2", "15/04/2026", "Moletom flanelado"],
    ["KY-MOL-01-6-ROSA", "7891234567906", "Conjunto moletom unicórnio", "Kyly", "Kyly Indústria", "Inverno 2026", "Conjuntos", "Moletom", "KY-MOL-01", "6", "Rosa", "52,90", "139,90", "", "4", "Arara 2", "2", "15/04/2026", ""],
  ]));
  return (
    <div className="grid gap-3">
      <Card><CardHeader><div><CardTitle>1. Envie a planilha de produtos</CardTitle>
        <CardDescription>.csv ou .xlsx até 5 MB e 10.000 linhas (exportação do ERP, da Tray ou planilha própria). Cada produto é identificado por id externo → código de barras → SKU: reimportar atualiza, não duplica.</CardDescription></div>
        <Button size="sm" variant="outline" onClick={template}><Download />Modelo</Button></CardHeader>
        <CardContent>
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border-strong p-6 text-sm hover:bg-surface-2">
            <FileUp className="size-5 text-muted" /><span>{busy && !preview ? "Lendo arquivo…" : file || "Clique para escolher o arquivo"}</span>
            <input type="file" accept=".csv,.xlsx,.txt" className="sr-only" onChange={async (e) => {
              const f = e.target.files?.[0]; if (!f) return;
              setFile(f.name); setPreview(null); setResult(null); setBusy(true);
              const fd = new FormData(); fd.append("file", f);
              const r = await previewProductImport(fd); setBusy(false);
              if (r.ok && r.data) setPreview(r.data); else if (!r.ok) toast.error(r.error);
              e.target.value = "";
            }} />
          </label>
        </CardContent></Card>
      {preview && <Card><CardHeader><div><CardTitle>2. Confira e escolha como importar</CardTitle><CardDescription>{preview.rows.length} linhas · {preview.summary.pecas} peças. Nada foi gravado ainda.</CardDescription></div>
        <div className="flex gap-1"><Badge variant="success">{preview.summary.ok} válidas</Badge>{preview.summary.duplicado > 0 && <Badge variant="outline">{preview.summary.duplicado} repetidas</Badge>}{preview.summary.erro > 0 && <Badge variant="danger">{preview.summary.erro} com erro</Badge>}</div></CardHeader>
        <CardContent className="grid gap-3">
          <div className="max-h-96 overflow-auto rounded-lg border border-border"><table className="w-full text-sm">
            <thead className="sticky top-0 bg-surface-2 text-left text-[12px] text-muted"><tr><th className="px-3 py-2 font-medium">Linha</th><th className="px-3 py-2 font-medium">Produto</th><th className="px-3 py-2 font-medium">Códigos</th><th className="px-3 py-2 text-right font-medium">Custo</th><th className="px-3 py-2 text-right font-medium">Preço</th><th className="px-3 py-2 text-right font-medium">Qtd.</th><th className="px-3 py-2 font-medium">Situação</th></tr></thead>
            <tbody className="divide-y divide-border bg-surface">{preview.rows.slice(0, 400).map((r) => <tr key={r.line}>
              <td className="px-3 py-2 tabular text-muted">{r.line}</td>
              <td className="px-3 py-2">{r.data?.name ?? "—"}<span className="block text-[11px] text-muted">{[r.data?.brand, r.data?.size, r.data?.color, r.data?.model_code].filter(Boolean).join(" · ")}</span></td>
              <td className="px-3 py-2 text-[12px]">{[r.data?.sku, r.data?.barcode, r.data?.external_id].filter(Boolean).join(" · ") || "—"}</td>
              <td className="px-3 py-2 text-right tabular">{r.data?.cost === null || r.data?.cost === undefined ? "—" : formatBRL(r.data.cost)}</td>
              <td className="px-3 py-2 text-right tabular">{r.data?.price === null || r.data?.price === undefined ? "—" : formatBRL(r.data.price)}</td>
              <td className="px-3 py-2 text-right tabular">{r.data?.quantity ?? "—"}</td>
              <td className="px-3 py-2 text-[12px]">{r.status === "ok" ? <span className="text-success">ok</span> : <span className="text-danger">{r.errors.join(" ")}</span>}{r.warnings.length > 0 && <span className="block text-warning">{r.warnings.join(" ")}</span>}</td></tr>)}</tbody></table></div>
          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="Origem dos dados" htmlFor="pi-src"><NativeSelect id="pi-src" value={source} onChange={(e) => setSource(e.target.value as typeof source)}><option value="planilha">Planilha própria</option><option value="erp">ERP</option><option value="ecommerce">E-commerce</option><option value="tray">Tray</option></NativeSelect></Field>
            <Field label="Unidade do saldo" htmlFor="pi-unit"><NativeSelect id="pi-unit" value={unit} onChange={(e) => setUnit(e.target.value)}>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</NativeSelect></Field>
            <Field label="Produtos" htmlFor="pi-mode"><NativeSelect id="pi-mode" value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}><option value="criar_atualizar">Criar novos e atualizar existentes</option><option value="so_criar">Só criar novos</option><option value="so_atualizar">Só atualizar existentes</option></NativeSelect></Field>
            <Field label="Quantidade da planilha" htmlFor="pi-stock"><NativeSelect id="pi-stock" value={stockMode} onChange={(e) => setStockMode(e.target.value as typeof stockMode)}>
              <option value="definir">Define o saldo (ajuste rastreado)</option><option value="somar">Soma como entrada (com custo)</option><option value="ignorar">Não mexe no saldo</option></NativeSelect></Field>
          </div>
          <p className="text-[12px] text-muted">{stockMode === "definir" ? "O saldo da unidade passa a ser o da planilha; a diferença vira um movimento de importação. Use para carga inicial ou quando o ERP é o dono do saldo." : stockMode === "somar" ? "Cada quantidade entra como nova entrada e o custo da linha atualiza o custo médio. Use para notas de compra." : "Só cadastro e preços. Indicado para catálogo do e-commerce, que não deve sobrescrever o saldo da loja."}</p>
          <div className="flex justify-end"><Button loading={busy} disabled={!preview.summary.ok || !unit} onClick={async () => {
            setBusy(true);
            const r = await confirmProductImport({ rows: preview.rows.filter((x) => x.status === "ok").map((x) => x.data!), unitId: unit, mode, stockMode, source, fileName: file });
            setBusy(false);
            if (r.ok && r.data) { toast.success(r.message); setResult(r.data); setPreview(null); router.refresh(); } else if (!r.ok) toast.error(r.error);
          }}>Importar {preview.summary.ok} produto(s)</Button></div>
        </CardContent></Card>}
      {result && <Card><CardHeader><CardTitle>Resultado</CardTitle></CardHeader><CardContent className="text-[13px]">
        <p>{result.criados} novos · {result.atualizados} atualizados · {result.ignorados} ignorados · {result.movimentados} saldos movimentados · {result.erros.length} erros</p>
        {result.avisos.length > 0 && <ul className="mt-2 list-disc pl-5 text-warning">{result.avisos.slice(0, 30).map((a, i) => <li key={i}>Item {a.linha}: {a.aviso}</li>)}</ul>}
        {result.erros.length > 0 && <ul className="mt-2 list-disc pl-5 text-danger">{result.erros.slice(0, 50).map((e) => <li key={e.linha}>Item {e.linha}: {e.erro}</li>)}</ul>}
      </CardContent></Card>}
    </div>
  );
}
