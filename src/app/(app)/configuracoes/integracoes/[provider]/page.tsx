import { Fragment } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";
import { formatBRL, formatDate, formatDateTime } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { isProvider, missingEnv, PROVIDER_BY_ID, type ProviderId } from "@/lib/integrations/catalog";
import { admin, secretHints } from "@/lib/integrations/server";
import { displayStatus, type ConnRow } from "@/modules/integracoes/status";
import { ConnectionActions, CredentialsForm, DriveExport, ImageGenerator, N8nTest, OfxImport, SettingsForm, SettlementActions, SettlementImport, SigningSecret } from "@/modules/integracoes/ui/controls";

export const metadata: Metadata = { title: "Integração" };
export const dynamic = "force-dynamic";
const RUN_KIND: Record<string, string> = { sincronizacao: "Sincronização", importacao: "Importação", exportacao: "Exportação", webhook: "Webhook", teste: "Teste", autorizacao: "Autorização", conciliacao: "Conciliação" };
const RUN_TONE: Record<string, "success" | "danger" | "warning" | "default"> = { sucesso: "success", erro: "danger", parcial: "warning", executando: "default", ignorado: "default" };
const MODE: Record<string, string> = { api: "API", oauth: "OAuth (autorização na plataforma)", webhook_entrada: "Webhook de entrada assinado", webhook_saida: "Webhook de saída", arquivo: "Importação de arquivo" };
const MATCH: Record<string, ["success" | "warning" | "danger" | "default" | "info", string]> = { conciliado: ["success", "Conciliado"], divergente: ["warning", "Divergente"], sem_correspondencia: ["danger", "Sem correspondência"], pendente: ["default", "Pendente"], baixado: ["info", "Baixado"] };

function Box({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) {
  return <Card><CardHeader><CardTitle>{title}</CardTitle>{right}</CardHeader><CardContent className="grid gap-2 pt-1 text-[13px]">{children}</CardContent></Card>;
}

export default async function ProviderPage({ params, searchParams }: { params: Promise<{ provider: string }>; searchParams: Promise<{ ok?: string; erro?: string }> }) {
  const s = await getSession();
  if (!can(s.permissions, "integracoes")) return <EmptyState title="Sem acesso à Central de integrações" />;
  const { provider } = await params;
  if (!isProvider(provider)) notFound();
  const p = PROVIDER_BY_ID[provider as ProviderId], sp = await searchParams;
  const supabase = await createClient();
  const canEdit = can(s.permissions, "integracoes", "edit");
  const [{ data: conn }, { data: runs }, { data: events }, { data: tray }] = await Promise.all([
    supabase.from("integration_connections").select("*").eq("org_id", s.org.id).eq("provider", p.id).maybeSingle(),
    supabase.from("integration_runs").select("*").eq("org_id", s.org.id).eq("provider", p.id).order("started_at", { ascending: false }).limit(50),
    supabase.from("integration_events").select("*").eq("org_id", s.org.id).eq("provider", p.id).order("received_at", { ascending: false }).limit(20),
    p.id === "ecommerce" ? supabase.from("ecommerce_connections").select("status, store_host, last_order_sync_at").eq("org_id", s.org.id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const c = (conn ?? undefined) as ConnRow | undefined;
  const st = displayStatus(p.id, c, { trayConnected: tray?.status === "conectado" });
  const hints = Object.fromEntries((await secretHints(admin(), s.org.id, p.id).catch(() => [])).map((h) => [h.name, { hint: h.hint, updated_at: h.updated_at }]));
  const miss = missingEnv(p);

  // Dados já sincronizados (contagens reais)
  const synced: [string, string | number][] = [];
  let accounts: [string, string][] = [], acquirers: string[] = [], settlements: Record<string, unknown>[] = [], batches: Record<string, unknown>[] = [];
  if (p.id === "meta_ads") {
    const [{ count: camp }, { count: res }] = await Promise.all([supabase.from("ad_campaigns").select("id", { count: "exact", head: true }).eq("org_id", s.org.id).eq("platform", "meta").not("external_id", "is", null),
      supabase.from("ad_results").select("id", { count: "exact", head: true }).eq("org_id", s.org.id).eq("notes", "Meta Ads (sincronizado)")]);
    synced.push(["Campanhas sincronizadas", camp ?? 0], ["Resultados diários", res ?? 0], ["Último dia sincronizado", c?.cursor?.last_day ? formatDate(String(c.cursor.last_day)) : "—"]);
  } else if (p.id === "instagram") {
    const [{ count: m }, { count: d }] = await Promise.all([supabase.from("instagram_media").select("media_id", { count: "exact", head: true }).eq("org_id", s.org.id), supabase.from("instagram_account_daily").select("day", { count: "exact", head: true }).eq("org_id", s.org.id)]);
    synced.push(["Publicações", m ?? 0], ["Dias de métricas do perfil", d ?? 0]);
  } else if (p.id === "google_calendar") {
    const [{ count: i }, { count: e }] = await Promise.all([supabase.from("integration_record_map").select("external_id", { count: "exact", head: true }).eq("org_id", s.org.id).eq("provider", "google_calendar").eq("entity", "evento_importado"),
      supabase.from("integration_record_map").select("external_id", { count: "exact", head: true }).eq("org_id", s.org.id).eq("provider", "google_calendar").eq("entity", "evento_exportado")]);
    synced.push(["Eventos importados", i ?? 0], ["Eventos enviados", e ?? 0], ["Modo da próxima sincronização", c?.cursor?.sync_token ? "incremental" : "completa"]);
  } else if (p.id === "canva") {
    const { count } = await supabase.from("canva_designs").select("design_id", { count: "exact", head: true }).eq("org_id", s.org.id);
    synced.push(["Designs", count ?? 0]);
  } else if (p.id === "bancos") {
    const [{ data: acc }, { count }] = await Promise.all([supabase.from("financial_accounts").select("id, name").eq("org_id", s.org.id).eq("active", true).order("name"),
      supabase.from("bank_statement_lines").select("id", { count: "exact", head: true }).eq("org_id", s.org.id).like("import_hash", "ofx:%")]);
    accounts = (acc ?? []).map((a) => [a.id, a.name]); synced.push(["Linhas importadas por OFX", count ?? 0]);
  } else if (p.id === "adquirentes") {
    const [{ data: aq }, { data: list }] = await Promise.all([supabase.from("card_acquirers").select("name").eq("org_id", s.org.id).eq("active", true).order("name"),
      supabase.from("card_settlements").select("id, acquirer, payment_date, net, gross, nsu, kind, match_status, difference, financial_entries(description)").eq("org_id", s.org.id).order("payment_date", { ascending: false }).limit(100)]);
    acquirers = (aq ?? []).map((x) => x.name); settlements = list ?? [];
    for (const k of Object.keys(MATCH)) synced.push([MATCH[k]![1], settlements.filter((x) => x.match_status === k).length]);
  } else if (p.id === "erp") {
    const { data } = await supabase.from("import_batches").select("module, source, provider, file_name, total_rows, created_count, skipped_count, error_count, created_at").eq("org_id", s.org.id).order("created_at", { ascending: false }).limit(15);
    batches = data ?? []; synced.push(["Importações registradas", batches.length]);
  } else if (p.id === "ecommerce" && tray) {
    synced.push(["Loja", tray.store_host ?? "—"], ["Pedidos sincronizados até", tray.last_order_sync_at ? formatDateTime(tray.last_order_sync_at) : "—"]);
  }
  const failedRuns = (runs ?? []).filter((r) => r.status === "erro").slice(0, 5), failedEvents = (events ?? []).filter((e) => e.status === "erro").slice(0, 5);
  const canSync = p.manualSync && (p.modes.includes("api") || p.modes.includes("oauth")) && !["claude", "imagens", "whatsapp", "google_drive"].includes(p.id);
  const canTest = p.modes.some((m) => m === "api" || m === "oauth" || m === "webhook_saida") || p.id === "ecommerce";

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><p className="text-[13px]"><Link href="/configuracoes/integracoes" className="underline">Integrações</Link> › {p.name}</p>
          <h2 className="mt-1 flex items-center gap-2 text-lg font-semibold">{p.name} <Badge variant={st.tone}>{st.label}</Badge></h2>
          <p className="mt-1 max-w-3xl text-[13px] text-muted">{p.purpose}</p></div>
        {p.managedAt && <Link href={p.managedAt} className="text-[13px] underline">Operar no módulo</Link>}
      </div>
      {sp.ok && <Card><CardContent className="py-2 text-[13px] text-success">Autorização concluída e conexão verificada.</CardContent></Card>}
      {sp.erro && <Card><CardContent className="py-2 text-[13px] text-danger">{sp.erro}</CardContent></Card>}

      <div className="grid gap-3 lg:grid-cols-2">
        <Box title="Status">
          <div className="grid grid-cols-[170px_1fr] gap-x-3 gap-y-1">
            <span className="text-muted">Situação</span><span>{st.label}</span>
            <span className="text-muted">Conta</span><span>{c?.account_label ?? "—"}</span>
            <span className="text-muted">Conectada em</span><span>{c?.connected_at ? formatDateTime(c.connected_at) : "—"}</span>
            <span className="text-muted">Última sincronização</span><span>{c?.last_sync_at ? formatDateTime(c.last_sync_at) : "—"}</span>
            <span className="text-muted">Último sucesso</span><span>{c?.last_success_at ? formatDateTime(c.last_success_at) : "—"}</span>
            <span className="text-muted">Falhas seguidas</span><span>{c?.consecutive_failures ?? 0}{c?.next_retry_at ? ` · nova tentativa ${formatDateTime(c.next_retry_at)}` : c?.consecutive_failures ? " · aguardando ação manual" : ""}</span>
            <span className="text-muted">Modos</span><span>{p.modes.map((m) => MODE[m]).join(", ")}</span>
          </div>
          <ConnectionActions provider={p.id} status={c?.status ?? "nao_configurada"} autoSync={Boolean(c?.auto_sync)} canSync={canSync} canTest={canTest} oauth={p.modes.includes("oauth") && p.id !== "ecommerce"} canEdit={canEdit} />
        </Box>
        <Box title="Dados sincronizados">
          {p.dataIn.length > 0 && <div><p className="text-[12px] text-muted">Entram na plataforma</p><ul className="list-disc pl-5">{p.dataIn.map((d) => <li key={d}>{d}</li>)}</ul></div>}
          {p.dataOut.length > 0 && <div><p className="text-[12px] text-muted">Saem da plataforma</p><ul className="list-disc pl-5">{p.dataOut.map((d) => <li key={d}>{d}</li>)}</ul></div>}
          {synced.length > 0 && <div className="grid grid-cols-[1fr_auto] gap-x-3 border-t border-border pt-2">{synced.map(([k, v]) => <Fragment key={k}><span className="text-muted">{k}</span><span className="tabular">{v}</span></Fragment>)}</div>}
          <p className="text-[12px] text-muted"><span className="font-medium text-foreground">Incremental e duplicidade:</span> {p.incremental}</p>
          <p className="text-[12px] text-muted"><span className="font-medium text-foreground">Webhooks:</span> {p.webhooks}</p>
        </Box>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Box title="Credenciais necessárias">
          {p.env.length > 0 && <div><p className="mb-1 text-[12px] text-muted">No servidor (Vercel → Environment Variables). Nunca são exibidas aqui.</p>
            <ul className="grid gap-0.5">{p.env.map((e) => <li key={e.name} className="flex items-start gap-2"><Badge variant={process.env[e.name] ? "success" : e.required ? "danger" : "outline"}>{process.env[e.name] ? "presente" : e.required ? "ausente" : "opcional"}</Badge>
              <span><code className="text-[12px]">{e.name}</code> <span className="text-muted">— {e.description}</span></span></li>)}</ul></div>}
          {p.credentials.length > 0 ? <CredentialsForm provider={p.id} hints={hints} canEdit={canEdit && !miss.length} /> : p.env.length === 0 && !p.modes.includes("webhook_entrada") && <p className="text-muted">Nenhuma credencial: funciona por importação de arquivo.</p>}
          {(p.id === "erp" || p.id === "n8n") && <div className="border-t border-border pt-2"><p className="mb-1 font-medium">Entrada de eventos assinados</p>
            {canEdit ? <SigningSecret provider={p.id} orgId={s.org.id} endpoint={`${publicEnv.siteUrl}/api/integracoes/entrada/${p.id}`} /> : <p className="text-muted">Seu perfil não pode gerar chaves.</p>}
            <p className="mt-1 text-[11px] text-muted">{hints.signing_secret ? `Chave atual criada em ${formatDate(hints.signing_secret.updated_at.slice(0, 10))} (${hints.signing_secret.hint}).` : "Nenhuma chave gerada."} Fica “aguardando primeira comunicação” até chegar o primeiro evento válido.</p></div>}
          {p.id === "n8n" && canEdit && <div className="border-t border-border pt-2"><p className="mb-1 font-medium">Saída de eventos</p><N8nTest />
            <p className="mt-1 text-[11px] text-muted">Eventos enviados: alerta aberto, relatório pronto, sincronização concluída ou com falha. Para sincronizar com mais frequência que o agendador diário, agende no n8n um POST para <code>{publicEnv.siteUrl}/api/integracoes/tick</code> com o cabeçalho <code>Authorization: Bearer CRON_SECRET</code>.</p></div>}
        </Box>
        <Box title="Configurações"><SettingsForm provider={p.id} config={(c?.config ?? {}) as Record<string, unknown>} canEdit={canEdit} /></Box>
      </div>

      {p.id === "google_drive" && c?.status === "conectada" && <Box title="Exportar para o Google Drive"><DriveExport allowed={{ vendas: can(s.permissions, "comercial", "export"), produtos: can(s.permissions, "estoque", "export"), lancamentos: can(s.permissions, "financeiro", "export") }} /></Box>}
      {p.id === "imagens" && c?.status === "conectada" && <Box title="Gerar imagem"><ImageGenerator /></Box>}
      {p.id === "bancos" && can(s.permissions, "financeiro.conciliacao", "create") && <Box title="Importar extrato OFX" right={<Link href="/financeiro/conciliacao" className="text-[12px] underline">CSV/XLSX e conciliação</Link>}><OfxImport accounts={accounts} /></Box>}
      {p.id === "adquirentes" && can(s.permissions, "financeiro", "create") && <Box title="Importar liquidações e conciliar"><SettlementImport acquirers={acquirers} /></Box>}
      {p.id === "adquirentes" && settlements.length > 0 && (
        <Box title="Liquidações importadas" right={can(s.permissions, "financeiro", "edit") ? <SettlementActions ids={settlements.filter((x) => x.match_status === "conciliado" || (x.match_status === "divergente" && Number(x.difference) < 0)).map((x) => String(x.id))} /> : undefined}>
          <table className="w-full text-[12px]"><thead><tr className="text-left text-muted"><th className="py-1 font-normal">Pagamento</th><th className="font-normal">Operadora</th><th className="font-normal">NSU</th><th className="text-right font-normal">Líquido</th><th className="font-normal">Situação</th><th className="font-normal">Recebível</th></tr></thead>
            <tbody>{settlements.map((x) => <tr key={String(x.id)} className="border-t border-border"><td className="py-1">{formatDate(String(x.payment_date))}</td><td>{String(x.acquirer)}</td><td>{String(x.nsu ?? "")}</td>
              <td className="text-right tabular">{formatBRL(x.net)}</td><td><Badge variant={MATCH[String(x.match_status)]![0]}>{MATCH[String(x.match_status)]![1]}</Badge>{x.difference && Number(x.difference) !== 0 ? <span className="ml-1 tabular">{formatBRL(x.difference)}</span> : null}</td>
              <td className="text-muted">{(x.financial_entries as { description?: string } | null)?.description ?? ""}</td></tr>)}</tbody></table>
        </Box>)}
      {p.id === "erp" && (
        <Box title="Importação assistida por planilha">
          <p className="text-muted">Exporte do ERP em CSV ou XLSX e importe pelos assistentes, que reconhecem os nomes de colunas mais comuns, mostram a prévia e não duplicam registros:</p>
          <div className="flex flex-wrap gap-3"><Link href="/comercial/importacao" className="underline">Vendas</Link><Link href="/estoque/importacao" className="underline">Produtos e saldos</Link><Link href="/clientes/importacao" className="underline">Clientes</Link></div>
          {batches.length > 0 && <table className="w-full text-[12px]"><thead><tr className="text-left text-muted"><th className="py-1 font-normal">Quando</th><th className="font-normal">Módulo</th><th className="font-normal">Origem</th><th className="text-right font-normal">Linhas</th><th className="text-right font-normal">Criados</th><th className="text-right font-normal">Ignorados</th><th className="text-right font-normal">Erros</th></tr></thead>
            <tbody>{batches.map((b, i) => <tr key={i} className="border-t border-border"><td className="py-1">{formatDateTime(String(b.created_at))}</td><td>{String(b.module)}</td><td>{String(b.source)}{b.file_name ? ` · ${String(b.file_name)}` : ""}</td>
              <td className="text-right tabular">{String(b.total_rows)}</td><td className="text-right tabular">{String(b.created_count)}</td><td className="text-right tabular">{String(b.skipped_count)}</td><td className="text-right tabular">{String(b.error_count)}</td></tr>)}</tbody></table>}
        </Box>)}

      <div className="grid gap-3 lg:grid-cols-2">
        <Box title="Erros">
          {!c?.last_error && failedRuns.length === 0 && failedEvents.length === 0 ? <p className="text-muted">Nenhum erro registrado.</p> : <>
            {c?.last_error && <p className="text-danger">{c.last_error}{c.last_error_at ? <span className="ml-1 text-[11px] text-muted">({formatDateTime(c.last_error_at)})</span> : null}</p>}
            {failedRuns.map((r) => <p key={r.id} className="text-[12px]"><span className="text-muted">{formatDateTime(r.started_at)} · {RUN_KIND[r.kind]}:</span> {r.error}</p>)}
            {failedEvents.map((e) => <p key={e.id} className="text-[12px]"><span className="text-muted">{formatDateTime(e.received_at)} · evento {e.event_type}:</span> {e.error}</p>)}</>}
        </Box>
        <Box title="Limitações">
          <ul className="list-disc space-y-0.5 pl-5">{p.limitations.map((l) => <li key={l}>{l}</li>)}</ul>
          {p.docs.length > 0 && <p className="text-[12px] text-muted">Documentação oficial: {p.docs.map((d, i) => <span key={d.url}>{i > 0 ? " · " : ""}<a href={d.url} target="_blank" rel="noreferrer" className="underline">{d.label}</a></span>)}</p>}
          <p className="text-[12px] text-muted">Sincronização manual: {canSync ? "sim (Sincronizar agora)" : p.fileImport ? "por importação de arquivo" : p.modes.includes("webhook_entrada") ? "por envio de eventos" : "não se aplica"}.</p>
        </Box>
      </div>

      <Box title="Histórico de execução">
        {(runs ?? []).length === 0 && (events ?? []).length === 0 ? <p className="text-muted">Nenhuma execução ainda.</p> : (
          <table className="w-full text-[12px]"><thead><tr className="text-left text-muted"><th className="py-1 font-normal">Início</th><th className="font-normal">Tipo</th><th className="font-normal">Origem</th><th className="font-normal">Situação</th><th className="font-normal">Resultado</th><th className="font-normal">Duração</th></tr></thead>
            <tbody>{(runs ?? []).map((r) => <tr key={r.id} className="border-t border-border align-top"><td className="py-1 whitespace-nowrap">{formatDateTime(r.started_at)}</td><td>{RUN_KIND[r.kind]}{r.file_name ? ` · ${r.file_name}` : ""}</td><td>{r.trigger_type}</td>
              <td><Badge variant={RUN_TONE[r.status]}>{r.status}</Badge></td>
              <td className="max-w-md">{r.error ? <span className="text-danger">{r.error}</span> : [r.message, Object.entries((r.stats ?? {}) as Record<string, unknown>).map(([k, v]) => `${k.replace(/_/g, " ")}: ${v}`).join(" · ")].filter(Boolean).join(" — ")}</td>
              <td className="whitespace-nowrap tabular">{r.finished_at ? `${Math.max(0, Math.round((Date.parse(r.finished_at) - Date.parse(r.started_at)) / 1000))} s` : "—"}</td></tr>)}</tbody></table>)}
        {(events ?? []).length > 0 && <div className="border-t border-border pt-2"><p className="mb-1 text-[12px] text-muted">Eventos recebidos</p>
          <table className="w-full text-[12px]"><tbody>{(events ?? []).map((e) => <tr key={e.id} className="border-t border-border first:border-0"><td className="py-1">{formatDateTime(e.received_at)}</td><td>{e.event_type}</td><td className="text-muted">{e.idempotency_key}</td>
            <td><Badge variant={e.status === "processado" ? "success" : e.status === "erro" ? "danger" : "default"}>{e.status}</Badge></td></tr>)}</tbody></table></div>}
      </Box>
    </div>
  );
}
