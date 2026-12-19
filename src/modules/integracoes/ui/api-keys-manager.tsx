"use client";
import * as React from "react";
import { toast } from "sonner";
import { Bot, Copy, KeyRound, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { ConfirmAction } from "@/components/ui/confirm";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDateTime } from "@/lib/format";
import { ACTIONS, ACTION_LABELS, type PermAction } from "@/lib/permissions";
import { API_CLIENTS, API_CLIENT_LABELS, type ApiClient } from "@/lib/api/clients";
import { createApiKey, revokeApiKey, updateApiKeyPermissions, type CreatedKey } from "@/modules/integracoes/api-keys-actions";
import { cn } from "@/lib/utils";

type Perms = Record<string, Partial<Record<PermAction, boolean>>>;
export type KeyRow = {
  id: string; name: string; client: ApiClient; key_prefix: string; created_at: string; expires_at: string | null;
  last_used_at: string | null; request_count: number; revoked_at: string | null; created_by_name: string; perms: Perms;
};
export type RequestRow = { id: number; key_name: string; at: string; channel: string; method: string; target: string; status: number; duration_ms: number | null };
type CatalogItem = { key: string; label: string; description: string | null };

function status(k: KeyRow) {
  if (k.revoked_at) return { label: "Revogada", tone: "outline" as const };
  if (k.expires_at && new Date(k.expires_at) <= new Date()) return { label: "Expirada", tone: "warning" as const };
  return { label: "Ativa", tone: "success" as const };
}

function copy(text: string, what = "Copiado.") {
  navigator.clipboard.writeText(text).then(() => toast.success(what), () => toast.error("Não foi possível copiar."));
}

function CopyField({ label, value, secret }: { label: string; value: string; secret?: boolean }) {
  return (
    <div className="grid gap-1">
      <p className="text-[12px] font-medium text-muted">{label}</p>
      <div className="flex items-center gap-2">
        <code className={cn("min-w-0 flex-1 truncate rounded-md border border-border bg-surface-2 px-2.5 py-1.5 text-[12px]", secret && "font-semibold")}>{value}</code>
        <Button type="button" variant="outline" size="sm" onClick={() => copy(value)}><Copy />Copiar</Button>
      </div>
    </div>
  );
}

function PermissionEditor({ catalog, mine, value, onChange }: {
  catalog: CatalogItem[]; mine: Perms; value: Perms; onChange: (p: Perms) => void;
}) {
  const set = (key: string, a: PermAction, v: boolean) => {
    const cur = { ...(value[key] ?? {}) };
    cur[a] = v;
    if (a === "view" && !v) ACTIONS.forEach((x) => (cur[x] = false));
    if (a !== "view" && v) cur.view = true;
    onChange({ ...value, [key]: cur });
  };
  const preset = (mode: "ler" | "tudo" | "nada") => {
    const p: Perms = {};
    for (const c of catalog) p[c.key] = Object.fromEntries(ACTIONS.map((a) => [a,
      mode === "nada" ? false : mode === "ler" ? (a === "view" || a === "export") && !!mine[c.key]?.[a] : !!mine[c.key]?.[a]]));
    onChange(p);
  };
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[12px] text-muted">Atalhos:</span>
        <Button type="button" size="sm" variant="outline" onClick={() => preset("ler")}>Só leitura em tudo</Button>
        <Button type="button" size="sm" variant="outline" onClick={() => preset("tudo")}>Ler e escrever em tudo</Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => preset("nada")}>Limpar</Button>
      </div>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-surface-2/60 text-left text-[12px] text-muted">
            <tr><th className="px-3 py-2 font-medium">Módulo</th>{ACTIONS.map((a) => <th key={a} className="px-2 py-2 text-center font-medium">{ACTION_LABELS[a]}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-border">
            {catalog.map((c) => (
              <tr key={c.key}>
                <td className={cn("px-3 py-1.5", c.key.includes(".") ? "pl-6 text-[13px]" : "font-medium")}>{c.label}</td>
                {ACTIONS.map((a) => (
                  <td key={a} className="px-2 py-1.5 text-center">
                    <Switch checked={!!value[c.key]?.[a]} disabled={!mine[c.key]?.[a]} onCheckedChange={(v) => set(c.key, a, v)}
                      aria-label={`${c.label} · ${ACTION_LABELS[a]}`} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[12px] text-subtle">Desativado = você mesmo não tem essa permissão, então não pode concedê-la. Usuários, permissões e integrações nunca ficam ao alcance das IAs.</p>
    </div>
  );
}

function HowToConnect({ client, siteUrl, created }: { client: ApiClient; siteUrl: string; created: CreatedKey }) {
  const mcpUrl = `${siteUrl}/api/mcp/${created.key}`;
  const restUrl = `${siteUrl}/api/v1`;
  const steps: Record<ApiClient, React.ReactNode> = {
    claude: (<ol className="list-decimal space-y-1 pl-5">
      <li>No claude.ai (ou no app do Claude), abra <b>Configurações › Conectores</b> e clique em <b>Adicionar conector personalizado</b>.</li>
      <li>Nome: <b>Bambolê Gestão 360</b>. URL: cole o <b>endereço do conector</b> abaixo. Deixe as opções de OAuth em branco.</li>
      <li>Numa conversa, ative o conector no menu de ferramentas e peça, por exemplo: “quanto vendemos esta semana?”.</li>
    </ol>),
    chatgpt: (<ol className="list-decimal space-y-1 pl-5">
      <li>No ChatGPT, abra <b>Configurações › Apps e conectores › Avançado</b> e ative o <b>modo desenvolvedor</b>.</li>
      <li>Clique em <b>Criar</b>, dê o nome <b>Bambolê Gestão 360</b>, cole o <b>endereço do conector</b> abaixo e escolha autenticação <b>Nenhuma</b>.</li>
      <li>Alternativa (GPT personalizado): em <b>Ações</b>, importe <code>{restUrl}/openapi.json</code> e use autenticação <b>Chave de API › Bearer</b> com a chave.</li>
    </ol>),
    muse: (<ol className="list-decimal space-y-1 pl-5">
      <li>Se o Muse aceita <b>servidor MCP</b>, cole o <b>endereço do conector</b> abaixo.</li>
      <li>Se ele chama <b>API REST</b>, use o endereço base da API e envie o cabeçalho <code>Authorization: Bearer</code> + a chave. A especificação fica em <code>{restUrl}/openapi.json</code>.</li>
      <li>Repasse a ele o guia: comece por <code>GET /contexto</code> e <code>GET /esquema</code>.</li>
    </ol>),
    n8n: (<ol className="list-decimal space-y-1 pl-5">
      <li>Para agentes de IA no n8n, use o nó <b>MCP Client Tool</b> com o endereço <code>{siteUrl}/api/mcp</code> e autenticação <b>Bearer</b> com a chave.</li>
      <li>Para fluxos comuns, use o nó <b>HTTP Request</b> no endereço base da API, com o cabeçalho <code>Authorization: Bearer</code> + a chave.</li>
    </ol>),
    outra: (<ol className="list-decimal space-y-1 pl-5">
      <li>Clientes MCP: use o <b>endereço do conector</b> abaixo (ou <code>{siteUrl}/api/mcp</code> com o cabeçalho Bearer).</li>
      <li>Clientes REST: endereço base da API + cabeçalho <code>Authorization: Bearer</code> com a chave. Especificação: <code>{restUrl}/openapi.json</code>.</li>
    </ol>),
  };
  return (
    <div className="grid gap-4 p-5">
      <div className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-[13px]">
        Copie a chave agora: por segurança ela <b>não aparece de novo</b>. Quem tiver a chave ou o endereço do conector acessa o sistema com as permissões marcadas. Se vazar, revogue e crie outra.
      </div>
      <CopyField label="Chave de API" value={created.key} secret />
      <CopyField label="Endereço do conector (MCP), já com a chave" value={mcpUrl} />
      <CopyField label="Endereço base da API REST" value={restUrl} />
      <div className="text-[13px]"><p className="mb-1.5 font-medium">Como conectar no {API_CLIENT_LABELS[client]}</p>{steps[client]}</div>
    </div>
  );
}

export function ApiKeysManager({ keys, requests, catalog, mine, siteUrl, canEdit }: {
  keys: KeyRow[]; requests: RequestRow[]; catalog: CatalogItem[]; mine: Perms; siteUrl: string; canEdit: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const [client, setClient] = React.useState<ApiClient>("claude");
  const [days, setDays] = React.useState<0 | 30 | 90 | 365>(0);
  const [perms, setPerms] = React.useState<Perms>({});
  const [busy, setBusy] = React.useState(false);
  const [created, setCreated] = React.useState<{ data: CreatedKey; client: ApiClient } | null>(null);
  const [editing, setEditing] = React.useState<KeyRow | null>(null);
  const [editPerms, setEditPerms] = React.useState<Perms>({});

  async function submit() {
    setBusy(true);
    const r = await createApiKey({ name, client, expires_days: days, perms });
    setBusy(false);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success(r.message);
    setOpen(false);
    setCreated({ data: r.data!, client });
    setName(""); setPerms({});
  }

  async function savePerms() {
    if (!editing) return;
    setBusy(true);
    const r = await updateApiKeyPermissions(editing.id, editPerms);
    setBusy(false);
    if (r.ok) { toast.success(r.message); setEditing(null); } else toast.error(r.error);
  }

  const granted = (p: Perms) => catalog.filter((c) => p[c.key]?.view);
  const writes = (p: Perms) => catalog.filter((c) => p[c.key]?.create || p[c.key]?.edit || p[c.key]?.delete);

  return (
    <div className="grid gap-5">
      <Card><CardContent className="grid gap-2 py-4 text-[13px]">
        <p className="flex items-center gap-2 text-sm font-medium"><Bot className="size-4" />Conecte suas IAs ao Gestão 360</p>
        <p className="max-w-3xl text-muted">Cada chave dá a uma IA (Claude, ChatGPT, Muse) ou automação (n8n) acesso direto aos dados, sem passar pelas telas. Ela lê e grava <b>só o que você marcar</b>, e o banco aplica essas permissões em toda chamada, como faria com uma pessoa. Tudo o que a IA altera fica na auditoria com o nome da chave.</p>
        <p className="text-muted">Endereço da API: <code>{siteUrl}/api/v1</code> · Conector MCP: <code>{siteUrl}/api/mcp</code></p>
      </CardContent></Card>

      {keys.length === 0 ? (
        <EmptyState icon={KeyRound} title="Nenhuma chave criada" description="Crie uma chave para cada IA que você quer conectar."
          action={canEdit ? <Button onClick={() => setOpen(true)}><Plus />Nova chave</Button> : undefined} />
      ) : (
        <DataTable rows={keys} rowKey={(r) => r.id} exportName="chaves-api" searchPlaceholder="Pesquisar chave…"
          toolbar={canEdit ? <Button size="sm" onClick={() => setOpen(true)}><Plus />Nova chave</Button> : undefined}
          columns={[
            { key: "name", header: "Chave", value: (r) => r.name, sortable: true, cell: (r) => (
              <div><p className="font-medium">{r.name}</p><p className="text-[12px] text-muted">{API_CLIENT_LABELS[r.client]} · <code>{r.key_prefix}…</code> · criada por {r.created_by_name}</p></div>) },
            { key: "perms", header: "Acesso", value: (r) => `${granted(r.perms).length} módulos`, cell: (r) => (
              <p className="text-[12px] text-muted">Lê {granted(r.perms).length} módulo(s){writes(r.perms).length ? ` · grava em ${writes(r.perms).map((c) => c.label).slice(0, 3).join(", ")}${writes(r.perms).length > 3 ? "…" : ""}` : " · só leitura"}</p>) },
            { key: "used", header: "Último uso", value: (r) => r.last_used_at ?? "", sortable: true, cell: (r) => (
              <p className="text-[12px]">{r.last_used_at ? formatDateTime(r.last_used_at) : "Nunca"}<span className="text-muted"> · {r.request_count} chamadas</span></p>) },
            { key: "status", header: "Situação", value: (r) => status(r).label, cell: (r) => (
              <div><Badge variant={status(r).tone}>{status(r).label}</Badge>{r.expires_at && !r.revoked_at && <p className="mt-0.5 text-[11px] text-muted">até {formatDateTime(r.expires_at)}</p>}</div>) },
            { key: "x", header: "", cell: (r) => canEdit && !r.revoked_at && (
              <div className="flex justify-end gap-1">
                <Button variant="ghost" size="sm" onClick={() => { setEditing(r); setEditPerms(r.perms); }}>Permissões</Button>
                <ConfirmAction danger title={`Revogar "${r.name}"?`} description="A IA perde o acesso na hora. O histórico do que ela fez continua na auditoria."
                  confirmLabel="Revogar" onConfirm={async () => { const x = await revokeApiKey(r.id); if (x.ok) toast.success(x.message); else toast.error(x.error); }}
                  trigger={<Button variant="ghost" size="sm">Revogar</Button>} />
              </div>) },
          ]} />
      )}

      {requests.length > 0 && (
        <div>
          <p className="mb-2 text-[12px] font-medium uppercase tracking-wide text-muted">Últimas chamadas</p>
          <DataTable rows={requests} rowKey={(r) => String(r.id)} exportName="chamadas-api" pageSize={15} searchPlaceholder="Pesquisar chamadas…"
            columns={[
              { key: "at", header: "Quando", value: (r) => r.at, sortable: true, cell: (r) => <span className="text-[12px]">{formatDateTime(r.at)}</span> },
              { key: "key", header: "Chave", value: (r) => r.key_name, cell: (r) => r.key_name },
              { key: "what", header: "Chamada", value: (r) => `${r.method} ${r.target}`, cell: (r) => <code className="text-[12px]">{r.channel === "mcp" ? r.target : `${r.method} ${r.target}`}</code> },
              { key: "status", header: "Resultado", value: (r) => String(r.status), cell: (r) => <Badge variant={r.status < 300 ? "success" : r.status < 500 ? "warning" : "danger"}>{r.status}</Badge> },
            ]} />
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Nova chave de API" description="Uma chave por IA ou automação. Você escolhe o que ela pode ver e alterar." className="max-w-3xl">
          <div className="grid gap-4 p-5">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Nome" htmlFor="k-name"><Input id="k-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Claude do Renan" autoFocus /></Field>
              <Field label="IA ou ferramenta" htmlFor="k-client">
                <NativeSelect id="k-client" value={client} onChange={(e) => setClient(e.target.value as ApiClient)}>
                  {API_CLIENTS.map((c) => <option key={c} value={c}>{API_CLIENT_LABELS[c]}</option>)}
                </NativeSelect>
              </Field>
              <Field label="Validade" htmlFor="k-days">
                <NativeSelect id="k-days" value={days} onChange={(e) => setDays(Number(e.target.value) as 0 | 30 | 90 | 365)}>
                  <option value={0}>Sem validade</option><option value={30}>30 dias</option><option value={90}>90 dias</option><option value={365}>1 ano</option>
                </NativeSelect>
              </Field>
            </div>
            <PermissionEditor catalog={catalog} mine={mine} value={perms} onChange={setPerms} />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
              <Button loading={busy} onClick={submit} disabled={!catalog.some((c) => perms[c.key]?.view)}>Criar chave</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={created !== null} onOpenChange={(o) => !o && setCreated(null)}>
        {created && (
          <DialogContent title="Chave criada" description="Siga os passos para conectar." className="max-w-2xl">
            <HowToConnect client={created.client} siteUrl={siteUrl} created={created.data} />
          </DialogContent>
        )}
      </Dialog>

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        {editing && (
          <DialogContent title={`Permissões de "${editing.name}"`} description="Valem a partir da próxima chamada da IA." className="max-w-3xl">
            <div className="grid gap-4 p-5">
              <PermissionEditor catalog={catalog} mine={mine} value={editPerms} onChange={setEditPerms} />
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setEditing(null)}>Cancelar</Button>
                <Button loading={busy} onClick={savePerms}>Salvar permissões</Button>
              </div>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
