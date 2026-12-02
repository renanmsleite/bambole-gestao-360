"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Copy, Download, FileUp, Play, PlugZap, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/ui/confirm";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import type { ActionResult } from "@/lib/actions";
import { formatBRL, formatDate } from "@/lib/format";
import { PROVIDER_BY_ID, type ProviderId } from "@/lib/integrations/catalog";
import { SETTLEMENT_ALIASES, type SettlementPreview } from "@/lib/integrations/settlements";
import * as A from "@/modules/integracoes/actions";

function useRun() {
  const router = useRouter();
  const [busy, setBusy] = React.useState<string | null>(null);
  const run = async <T,>(key: string, p: () => Promise<ActionResult<T>>) => {
    setBusy(key); const r = await p(); setBusy(null);
    if (r.ok) { if (r.message) toast.success(r.message); router.refresh(); } else toast.error(r.error);
    return r;
  };
  return { run, busy };
}

export function ConnectionActions({ provider, status, autoSync, canSync, canTest, oauth, canEdit }: {
  provider: ProviderId; status: string; autoSync: boolean; canSync: boolean; canTest: boolean; oauth: boolean; canEdit: boolean;
}) {
  const { run, busy } = useRun();
  if (!canEdit) return <p className="text-[12px] text-muted">Seu perfil pode ver, mas não alterar integrações.</p>;
  const active = status !== "desativada";
  return (
    <div className="flex flex-wrap items-center gap-2">
      {oauth && <Button asChild size="sm"><a href={`/api/integracoes/oauth/start?provider=${provider}`}><PlugZap className="size-4" /> {status === "conectada" ? "Reautorizar" : "Conectar"}</a></Button>}
      {canTest && <Button size="sm" variant="outline" loading={busy === "test"} onClick={() => void run("test", () => A.testConnection(provider))}><RefreshCw className="size-4" /> Testar conexão</Button>}
      {canSync && <Button size="sm" variant="outline" loading={busy === "sync"} disabled={status !== "conectada" && status !== "erro"} onClick={() => void run("sync", () => A.syncNow(provider))}><Play className="size-4" /> Sincronizar agora</Button>}
      {canSync && <label className="flex items-center gap-2 text-[13px]"><Switch checked={autoSync} disabled={status !== "conectada" || busy !== null} onCheckedChange={(v) => void run("auto", () => A.setAutoSync(provider, v))} /> Sincronização automática</label>}
      {status !== "nao_configurada" && (active
        ? <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => void run("off", () => A.setActive(provider, false))}>Desativar</Button>
        : <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => void run("on", () => A.setActive(provider, true))}>Reativar (verifica de novo)</Button>)}
      {status !== "nao_configurada" && <ConfirmAction danger title="Desconectar e apagar as credenciais?" description="As credenciais salvas são apagadas e o acesso é revogado quando a plataforma permite. Os dados já sincronizados permanecem." confirmLabel="Desconectar"
        trigger={<Button size="sm" variant="ghost">Desconectar</Button>} onConfirm={async () => { await run("disc", () => A.disconnect(provider)); }} />}
    </div>
  );
}

export function SettingsForm({ provider, config, canEdit }: { provider: ProviderId; config: Record<string, unknown>; canEdit: boolean }) {
  const fields = PROVIDER_BY_ID[provider].settings;
  const [v, setV] = React.useState<Record<string, unknown>>(config);
  const { run, busy } = useRun();
  if (!fields.length) return <p className="text-[13px] text-muted">Sem configurações para esta integração.</p>;
  return (
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void run("cfg", () => A.saveSettings(provider, v)); }}>
      {fields.map((f) => f.type === "checkbox"
        ? <label key={f.name} className="flex items-center gap-2 text-[13px] sm:col-span-2"><Switch checked={Boolean(v[f.name])} disabled={!canEdit} onCheckedChange={(x) => setV({ ...v, [f.name]: x })} /> {f.label}</label>
        : <Field key={f.name} label={`${f.label}${f.required ? " *" : ""}`} htmlFor={`cfg-${f.name}`} hint={f.hint}><Input id={`cfg-${f.name}`} disabled={!canEdit} placeholder={f.placeholder} value={String(v[f.name] ?? "")} onChange={(e) => setV({ ...v, [f.name]: e.target.value })} /></Field>)}
      {canEdit && <div className="sm:col-span-2"><Button type="submit" size="sm" loading={busy === "cfg"}>Salvar configurações</Button></div>}
    </form>
  );
}

export function CredentialsForm({ provider, hints, canEdit }: { provider: ProviderId; hints: Record<string, { hint: string | null; updated_at: string }>; canEdit: boolean }) {
  const fields = PROVIDER_BY_ID[provider].credentials;
  const [v, setV] = React.useState<Record<string, string>>({});
  const { run, busy } = useRun();
  if (!fields.length) return null;
  return (
    <form className="grid gap-3" autoComplete="off" onSubmit={(e) => { e.preventDefault(); void run("cred", async () => { const r = await A.saveCredentials(provider, v); if (r.ok) setV({}); return r; }); }}>
      {fields.map((f) => (
        <Field key={f.name} label={`${f.label}${f.required ? " *" : ""}`} htmlFor={`cred-${f.name}`}
          hint={`${f.hint ? `${f.hint} ` : ""}${hints[f.name] ? `Salvo (${hints[f.name]!.hint ?? "…"}) em ${formatDate(hints[f.name]!.updated_at.slice(0, 10))}. Deixe vazio para manter.` : "Nada salvo ainda."}`}>
          <Input id={`cred-${f.name}`} type="password" autoComplete="new-password" disabled={!canEdit} value={v[f.name] ?? ""} onChange={(e) => setV({ ...v, [f.name]: e.target.value })} />
        </Field>))}
      {canEdit && <div><Button type="submit" size="sm" loading={busy === "cred"}>Salvar e verificar</Button>
        <p className="mt-1 text-[11px] text-muted">As credenciais são cifradas no servidor (AES-256-GCM) e nunca voltam para o navegador. A integração só aparece como conectada se a plataforma aceitar.</p></div>}
    </form>
  );
}

export function SigningSecret({ provider, orgId, endpoint }: { provider: "erp" | "n8n"; orgId: string; endpoint: string }) {
  const { run, busy } = useRun();
  const [secret, setSecret] = React.useState<string | null>(null);
  const copy = (t: string) => { void navigator.clipboard.writeText(t); toast.success("Copiado."); };
  return (
    <div className="grid gap-2 text-[13px]">
      <div className="flex flex-wrap items-center gap-2">
        <ConfirmAction title="Gerar nova chave de assinatura?" description="A chave anterior deixa de valer imediatamente: atualize o sistema que envia os eventos." confirmLabel="Gerar"
          trigger={<Button size="sm" loading={busy === "sec"}>Gerar chave de assinatura</Button>}
          onConfirm={async () => { const r = await run("sec", () => A.generateSigningSecret(provider)); if (r.ok && r.data) setSecret(r.data.secret); }} />
        {secret && <><code className="rounded bg-surface-2 px-2 py-1 text-[12px]">{secret}</code><Button size="sm" variant="ghost" onClick={() => copy(secret)}><Copy className="size-4" /></Button>
          <span className="text-[12px] text-warning">Copie agora: não será exibida de novo.</span></>}
      </div>
      <dl className="grid grid-cols-[150px_1fr] gap-x-3 gap-y-1 text-[12px]">
        <dt className="text-muted">Endereço (POST)</dt><dd className="flex items-center gap-1 break-all"><code>{endpoint}</code><button type="button" onClick={() => copy(endpoint)} aria-label="Copiar"><Copy className="size-3.5" /></button></dd>
        <dt className="text-muted">x-bambole-org</dt><dd className="flex items-center gap-1"><code>{orgId}</code><button type="button" onClick={() => copy(orgId)} aria-label="Copiar"><Copy className="size-3.5" /></button></dd>
        <dt className="text-muted">x-bambole-timestamp</dt><dd>segundos Unix do envio (tolerância de 5 minutos)</dd>
        <dt className="text-muted">x-bambole-signature</dt><dd><code>sha256=</code> + HMAC-SHA256 em hexadecimal de <code>{"{timestamp}.{corpo}"}</code> com a chave</dd>
        <dt className="text-muted">x-idempotency-key</dt><dd>identificador único do envio (ou campo <code>id</code>); reenvios com a mesma chave não duplicam</dd>
      </dl>
      <details><summary className="cursor-pointer text-[12px]">Exemplo de corpo</summary>
        <pre className="mt-1 overflow-x-auto rounded bg-surface-2 p-2 text-[11px]">{`{
  "evento": "vendas.importar",
  "id": "erp-vendas-2026-12-02-001",
  "dados": {
    "vendas": [{ "external_id": "NF-1234", "sold_at": "2026-12-02T15:10:00-03:00", "payment_method": "pix",
      "items": [{ "sku": "BB-123", "description": "Vestido", "quantity": 1, "unit_price": 189.9 }] }],
    "opcoes": { "apply_stock": true, "generate_finance": false }
  }
}
Outros eventos: "produtos.importar" { "produtos": [...] }, "clientes.importar" { "clientes": [...] },
"tarefa.criar" { "titulo": "...", "descricao": "...", "prazo": "2026-12-05", "prioridade": "alta" }`}</pre></details>
    </div>
  );
}

export function N8nTest() {
  const { run, busy } = useRun();
  return <Button size="sm" variant="outline" loading={busy === "t"} onClick={() => void run("t", () => A.sendN8nTest())}>Enviar evento de teste ao n8n</Button>;
}

export function DriveExport({ allowed }: { allowed: { vendas: boolean; produtos: boolean; lancamentos: boolean } }) {
  const { run, busy } = useRun();
  const [link, setLink] = React.useState<string | null>(null);
  const items = [["vendas", "Vendas do mês"], ["produtos", "Produtos e estoque"], ["lancamentos", "Lançamentos financeiros do mês"]] as const;
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-2">{items.map(([k, l]) => allowed[k] && (
        <Button key={k} size="sm" variant="outline" loading={busy === k} onClick={async () => { const r = await run(k, () => A.exportDrive(k)); if (r.ok) setLink(r.data?.link ?? null); }}><Download className="size-4" /> {l}</Button>))}</div>
      {link && <a href={link} target="_blank" rel="noreferrer" className="text-[12px] underline">Abrir o arquivo no Google Drive</a>}
    </div>
  );
}

export function ImageGenerator() {
  const { run, busy } = useRun();
  const [prompt, setPrompt] = React.useState("");
  const [img, setImg] = React.useState<string | null>(null);
  return (
    <div className="grid gap-2">
      <Field label="Descreva a imagem" htmlFor="img-prompt" hint="Ex.: fundo de estúdio em tons pastel com balões, sem pessoas, para post de Dia das Crianças.">
        <Textarea id="img-prompt" rows={3} maxLength={2000} value={prompt} onChange={(e) => setPrompt(e.target.value)} /></Field>
      <div><Button size="sm" loading={busy === "g"} disabled={prompt.trim().length < 10} onClick={async () => { const r = await run("g", () => A.genImage(prompt)); if (r.ok && r.data) setImg(r.data.b64 ? `data:image/png;base64,${r.data.b64}` : r.data.url); }}>Gerar imagem</Button>
        <span className="ml-2 text-[11px] text-muted">Cada geração é cobrada pela OpenAI na sua conta.</span></div>
      {img && <div className="grid gap-1">
        {/* eslint-disable-next-line @next/next/no-img-element -- imagem gerada em base64, sem otimização possível */}
        <img src={img} alt="Imagem gerada" className="max-w-sm rounded-md border border-border" />
        <a href={img} download="imagem-gerada.png" className="text-[12px] underline">Baixar</a></div>}
    </div>
  );
}

export function OfxImport({ accounts }: { accounts: [string, string][] }) {
  const router = useRouter();
  const [account, setAccount] = React.useState(accounts[0]?.[0] ?? "");
  const [file, setFile] = React.useState<File | null>(null);
  const [prev, setPrev] = React.useState<A.OfxPreview | null>(null);
  const [busy, setBusy] = React.useState(false);
  if (!accounts.length) return <p className="text-[13px] text-muted">Cadastre uma conta bancária em Configurações › Contas e saldos.</p>;
  async function preview() {
    if (!file) return;
    const fd = new FormData(); fd.set("file", file); fd.set("account_id", account);
    setBusy(true); const r = await A.previewOfx(fd); setBusy(false);
    if (r.ok) setPrev(r.data!); else toast.error(r.error);
  }
  async function confirm() {
    if (!prev || !file) return;
    setBusy(true); const r = await A.confirmOfx(account, prev.rows, file.name); setBusy(false);
    if (r.ok) { toast.success(r.message); setPrev(null); setFile(null); router.refresh(); } else toast.error(r.error);
  }
  const fresh = prev?.rows.filter((r) => !r.duplicate) ?? [];
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Conta" htmlFor="ofx-acc"><NativeSelect id="ofx-acc" value={account} onChange={(e) => { setAccount(e.target.value); setPrev(null); }}>{accounts.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</NativeSelect></Field>
        <Field label="Arquivo OFX" htmlFor="ofx-file"><Input id="ofx-file" type="file" accept=".ofx,.OFX" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setPrev(null); }} /></Field>
        <Button size="sm" variant="outline" loading={busy && !prev} disabled={!file} onClick={() => void preview()}><FileUp className="size-4" /> Pré-visualizar</Button>
      </div>
      {prev && (
        <div className="grid gap-2 text-[13px]">
          <p>{prev.rows.length} lançamento(s) no arquivo · {fresh.length} novo(s) · {prev.rows.length - fresh.length} já importado(s){prev.account ? ` · conta no arquivo ${prev.account}` : ""}{prev.balance !== null ? ` · saldo informado ${formatBRL(prev.balance)}` : ""}</p>
          <div className="max-h-64 overflow-y-auto rounded border border-border"><table className="w-full text-[12px]"><tbody>{prev.rows.slice(0, 200).map((r, i) => (
            <tr key={i} className={`border-t border-border first:border-0 ${r.duplicate ? "text-muted line-through" : ""}`}><td className="px-2 py-1">{formatDate(r.line_date)}</td><td className="px-2">{r.description}</td><td className={`px-2 text-right tabular ${r.amount < 0 ? "text-danger" : ""}`}>{formatBRL(r.amount)}</td></tr>))}</tbody></table></div>
          <div><Button size="sm" loading={busy} disabled={!fresh.length} onClick={() => void confirm()}>Importar {fresh.length} lançamento(s)</Button></div>
        </div>)}
    </div>
  );
}

const FIELD_LABEL: Record<string, string> = { payment_date: "Data de pagamento *", net: "Valor líquido *", gross: "Valor bruto", fee: "Taxa", sale_date: "Data da venda", nsu: "NSU/documento", authorization_code: "Autorização", brand: "Bandeira", installment: "Parcela", installments: "Total de parcelas", kind: "Modalidade" };
export function SettlementImport({ acquirers }: { acquirers: string[] }) {
  const router = useRouter();
  const [acq, setAcq] = React.useState(acquirers[0] ?? "");
  const [file, setFile] = React.useState<File | null>(null);
  const [mapping, setMapping] = React.useState<Record<string, string>>({});
  const [prev, setPrev] = React.useState<{ rows: (SettlementPreview & { duplicate?: boolean })[]; headers: string[] } | null>(null);
  const [busy, setBusy] = React.useState(false);
  async function preview() {
    if (!file) return;
    const fd = new FormData(); fd.set("file", file); fd.set("acquirer", acq); fd.set("mapping", JSON.stringify(mapping));
    setBusy(true); const r = await A.previewSettlements(fd); setBusy(false);
    if (r.ok) setPrev(r.data!); else toast.error(r.error);
  }
  async function confirm() {
    if (!prev || !file) return;
    const rows = prev.rows.filter((r) => r.data && !r.duplicate).map((r) => r.data!);
    setBusy(true); const r = await A.confirmSettlements(rows, file.name); setBusy(false);
    if (r.ok) { toast.success(r.message); setPrev(null); setFile(null); router.refresh(); } else toast.error(r.error);
  }
  const ok = prev?.rows.filter((r) => r.data && !r.duplicate) ?? [];
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Operadora" htmlFor="acq"><Input id="acq" list="acq-list" value={acq} onChange={(e) => setAcq(e.target.value)} placeholder="Cielo" className="w-40" />
          <datalist id="acq-list">{acquirers.map((a) => <option key={a} value={a} />)}</datalist></Field>
        <Field label="Relatório de recebimentos (CSV ou XLSX)" htmlFor="acq-file"><Input id="acq-file" type="file" accept=".csv,.xlsx" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setPrev(null); }} /></Field>
        <Button size="sm" variant="outline" loading={busy && !prev} disabled={!file || acq.trim().length < 2} onClick={() => void preview()}><FileUp className="size-4" /> Pré-visualizar</Button>
      </div>
      {prev && (
        <div className="grid gap-2 text-[13px]">
          <details open={prev.rows.some((r) => r.status === "erro")}><summary className="cursor-pointer text-[12px]">Ajustar colunas (os nomes mais comuns são reconhecidos sozinhos)</summary>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">{Object.keys(SETTLEMENT_ALIASES).map((k) => (
              <Field key={k} label={FIELD_LABEL[k] ?? k} htmlFor={`map-${k}`}><NativeSelect id={`map-${k}`} value={mapping[k] ?? ""} onChange={(e) => setMapping({ ...mapping, [k]: e.target.value })}>
                <option value="">Automático</option>{prev.headers.map((h) => <option key={h} value={h}>{h}</option>)}</NativeSelect></Field>))}</div>
            <Button size="sm" variant="ghost" className="mt-1" onClick={() => void preview()}>Aplicar e pré-visualizar de novo</Button></details>
          <p>{prev.rows.length} linha(s) · {ok.length} nova(s) · {prev.rows.filter((r) => r.duplicate).length} já importada(s) · {prev.rows.filter((r) => r.status === "erro").length} com erro</p>
          <div className="max-h-64 overflow-y-auto rounded border border-border"><table className="w-full text-[12px]"><tbody>{prev.rows.slice(0, 200).map((r) => (
            <tr key={r.line} className={`border-t border-border first:border-0 ${r.duplicate ? "text-muted line-through" : ""}`}><td className="px-2 py-1">L{r.line}</td>
              {r.data ? <><td className="px-2">{formatDate(r.data.payment_date)}</td><td className="px-2">{r.data.kind}{r.data.brand ? ` · ${r.data.brand}` : ""}</td><td className="px-2">{r.data.nsu ?? ""}</td>
                <td className="px-2 text-right tabular">{r.data.gross !== null ? formatBRL(r.data.gross) : ""}</td><td className="px-2 text-right tabular">{formatBRL(r.data.net)}</td></>
                : <td colSpan={5} className="px-2 text-danger">{r.errors.join(" ")}</td>}</tr>))}</tbody></table></div>
          <div><Button size="sm" loading={busy} disabled={!ok.length} onClick={() => void confirm()}>Importar {ok.length} e conciliar</Button></div>
        </div>)}
    </div>
  );
}

export function SettlementActions({ ids }: { ids: string[] }) {
  const { run, busy } = useRun();
  return (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="outline" loading={busy === "m"} onClick={() => void run("m", () => A.rematchSettlements())}>Conciliar de novo</Button>
      {ids.length > 0 && <ConfirmAction title={`Registrar a baixa de ${ids.length} recebimento(s)?`} description="Os títulos conciliados recebem a baixa pela data e valor líquido pagos pela operadora. Diferença a menor fica registrada como divergência. Recebimentos a maior não são baixados." confirmLabel="Registrar baixas"
        trigger={<Button size="sm" loading={busy === "s"}>Baixar conciliados</Button>} onConfirm={async () => { await run("s", () => A.settleMatched(ids, true)); }} />}
    </div>
  );
}
