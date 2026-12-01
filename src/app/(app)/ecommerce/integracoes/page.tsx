import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";
import { formatDateTime } from "@/lib/format";
import { trayAppConfig } from "@/lib/ecommerce/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { loadConnection } from "@/modules/ecommerce/queries";
import { EcomFormButton } from "@/modules/ecommerce/ui/form";
import { SimpleAction, SyncButton } from "@/modules/ecommerce/ui/controls";

export const metadata: Metadata = { title: "Integrações do e-commerce" };
const ERR: Record<string, string> = { permissao: "Sem permissão de integração.", config: "Faltam as chaves do aplicativo Tray (TRAY_CONSUMER_KEY e TRAY_CONSUMER_SECRET) ou a service role no servidor.",
  loja: "Endereço da loja inválido ou diferente do retorno da Tray.", estado: "A autorização expirou ou foi iniciada por outra pessoa. Tente de novo.", retorno: "A Tray não devolveu o código de autorização.", token: "A Tray recusou a troca do código pelo token. Confira as chaves do aplicativo." };

export default async function IntegrationsPage({ searchParams }: { searchParams: Promise<{ erro?: string; ok?: string }> }) {
  const sp = await searchParams;
  const s = await getSession();
  const supabase = await createClient();
  const P = s.permissions, integ = can(P, "ecommerce.integracoes", "edit"), app = !!trayAppConfig();
  const [{ conn, settings }, runs, events] = await Promise.all([loadConnection(s.org.id),
    supabase.from("ecommerce_sync_runs").select("id, kind, status, started_at, finished_at, stats, error").eq("org_id", s.org.id).order("started_at", { ascending: false }).limit(15),
    can(P, "ecommerce.integracoes") ? supabase.from("ecommerce_webhook_events").select("id, scope_name, scope_id, act, received_at, error").eq("org_id", s.org.id).order("received_at", { ascending: false }).limit(10) : Promise.resolve({ data: [] })]);
  const connected = conn?.status === "conectado";
  const st = settings as Record<string, unknown> | null;
  const site = publicEnv.siteUrl.replace(/\/$/, "");
  const fees = Object.entries((st?.payment_fees ?? {}) as Record<string, number>).map(([k, v]) => `${k} = ${String(v).replace(".", ",")}`).join("\n");
  return (
    <div className="grid gap-3">
      {sp.erro && <p className="rounded-md bg-danger/10 px-3 py-2 text-[13px] text-danger">{ERR[sp.erro] ?? "Falha na conexão."}</p>}
      {sp.ok && <p className="rounded-md bg-success/10 px-3 py-2 text-[13px] text-success">Loja conectada. Agora importe o catálogo para vincular os produtos e sincronize os pedidos.</p>}
      <div className="grid gap-3 lg:grid-cols-3">
        <Card className="lg:col-span-2"><CardHeader><CardTitle>Tray — voudebambole.com.br</CardTitle>
          <Badge variant={connected ? "success" : conn?.status === "erro" || conn?.status === "expirado" ? "danger" : "outline"}>{connected ? "Conectada" : conn?.status === "expirado" ? "Acesso expirado" : conn?.status === "erro" ? "Erro" : "Não conectada"}</Badge></CardHeader>
          <CardContent className="grid gap-3 pt-2 text-[13px]">
            {connected ? <div className="grid gap-1">
              <span>Loja #{conn?.store_id} · API {conn?.api_address}</span>
              <span className="text-muted">Conectada em {conn?.connected_at ? formatDateTime(conn.connected_at) : "—"} · token válido até {conn?.token_expires_at ? formatDateTime(conn.token_expires_at) : "—"} (renovado automaticamente)</span>
              <span className="text-muted">Pedidos sincronizados em {conn?.last_order_sync_at ? formatDateTime(conn.last_order_sync_at) : "nunca"} · estoque enviado em {conn?.last_stock_push_at ? formatDateTime(conn.last_stock_push_at) : "nunca"}</span>
              {conn?.last_error && <span className="text-danger">Último erro: {conn.last_error}</span>}
            </div> : <p className="text-muted">A integração usa a API oficial da Tray (OAuth do aplicativo, token só no servidor, limite de 180 requisições por minuto respeitado).</p>}
            {integ && (connected ? <div className="flex flex-wrap gap-2">
              <SyncButton kind="catalogo" label="Importar catálogo (vincular produtos)" /><SyncButton kind="pedidos" label="Sincronizar pedidos" /><SyncButton kind="estoque" label="Enviar estoque" />
              <SyncButton kind="categorias" label="Importar categorias" /><SyncButton kind="cupons" label="Importar cupons" /><SyncButton kind="carrinhos" label="Sincronizar carrinhos" />
              <SimpleAction action="disconnect" label="Desconectar" variant="ghost" confirm="Os tokens serão apagados. Pedidos e anúncios já sincronizados continuam aqui." />
            </div> : app ? <form action="/api/ecommerce/tray/connect" method="get" className="flex flex-wrap items-end gap-2">
              <label className="grid gap-0.5 text-[12px]">Endereço da loja<input name="loja" defaultValue={(st?.store_url as string) ?? "https://www.voudebambole.com.br"} className="h-9 w-80 rounded-md border border-border bg-surface px-2 text-[13px]" /></label>
              <Button type="submit">Conectar com a Tray</Button></form>
              : <p className="rounded-md bg-warning/10 px-3 py-2 text-[12px] text-warning">Para conectar, a Tray precisa liberar um aplicativo e enviar as chaves (veja os passos ao lado). Até lá, nenhum botão de conexão é exibido.</p>)}
          </CardContent></Card>
        <Card><CardHeader><CardTitle>Como ativar</CardTitle></CardHeader>
          <CardContent className="pt-2"><ol className="grid list-decimal gap-1.5 pl-4 text-[12px]">
            <li>Cadastre-se como parceiro em partners.tray.com.br e solicite um aplicativo privado para a sua loja. A Tray envia por e-mail <code>consumer_key</code> e <code>consumer_secret</code>.</li>
            <li>No aplicativo, informe a URL de retorno: <code className="break-all">{site}/api/ecommerce/tray/callback</code></li>
            <li>E a URL de notificações (pedidos): <code className="break-all">{site}/api/ecommerce/tray/webhook?token=SEU_TOKEN</code>. Notificações de produto e estoque exigem pedido à Tray por chamado.</li>
            <li>Na Vercel, cadastre <code>TRAY_CONSUMER_KEY</code>, <code>TRAY_CONSUMER_SECRET</code> e <code>TRAY_WEBHOOK_TOKEN</code> (o mesmo token da URL) e publique de novo.</li>
            <li>Volte aqui e clique em “Conectar com a Tray” (você autoriza no painel da loja).</li>
            <li>Importe o catálogo: produtos e variações da Tray são vinculados ao estoque pela referência (SKU) ou EAN.</li>
            <li>Defina a unidade de estoque da loja virtual, a reserva de segurança e as taxas de pagamento. Só então ative o envio automático de estoque.</li>
          </ol></CardContent></Card>
      </div>
      <Card><CardHeader><CardTitle>Configurações</CardTitle>
        {can(P, "ecommerce.integracoes", "edit") && <EcomFormButton action="settings" title="Configurações da loja virtual" row={st ? { ...st, id: s.org.id, paid_statuses: (st.paid_statuses as string[]).join("\n"), shipped_statuses: (st.shipped_statuses as string[]).join("\n"), canceled_statuses: (st.canceled_statuses as string[]).join("\n"), payment_fees: fees } as unknown as Record<string, unknown> & { id: string } : null}
          defaults={{ stock_reserve: 0, cart_abandon_hours: 24, paid_statuses: "A ENVIAR\nENVIADO\nFINALIZADO\nENTREGUE\nPEDIDO PAGO", shipped_statuses: "ENVIADO\nFINALIZADO\nENTREGUE", canceled_statuses: "CANCELADO\nPEDIDO CANCELADO", store_url: "https://www.voudebambole.com.br" }}
          fields={[{ name: "store_url", label: "Endereço da loja" }, { name: "stock_unit_id", label: "Unidade de estoque da loja virtual", type: "select", allowEmpty: true, options: s.units.map((u) => [u.id, u.name]), hint: "Pedidos pagos baixam o estoque desta unidade e o saldo dela é publicado na Tray." },
            { name: "stock_reserve", label: "Reserva de segurança (unidades)", type: "number", hint: "Publica saldo − reserva, para não vender o que a loja física pode vender antes." },
            { name: "cart_abandon_hours", label: "Carrinho abandonado após (horas)", type: "number" }, { name: "auto_stock_push", label: "Enviar estoque automaticamente (cron diário)", type: "checkbox" },
            { name: "payment_fees", label: "Taxas por forma de pagamento (uma por linha: Nome = %)", type: "textarea", rows: 4, hint: "Use o nome exato que aparece nos pedidos (ex.: Pix = 0,99)." },
            { name: "paid_statuses", label: "Status considerados pagos", type: "textarea", rows: 4 }, { name: "shipped_statuses", label: "Status considerados enviados", type: "textarea", rows: 3 },
            { name: "canceled_statuses", label: "Status de cancelamento", type: "textarea", rows: 2 }]} trigger={<Button size="sm" variant="outline">Editar</Button>} />}</CardHeader>
        <CardContent className="grid gap-1 pt-0 text-[13px]">
          <span>Unidade de estoque: <b>{s.units.find((u) => u.id === st?.stock_unit_id)?.name ?? "não definida (pedidos não baixam estoque)"}</b> · reserva {String(st?.stock_reserve ?? 0)} · envio automático {st?.auto_stock_push ? "ligado" : "desligado"}</span>
          <span className="text-muted">Status pagos: {((st?.paid_statuses as string[]) ?? []).join(", ") || "padrão"} · cancelados: {((st?.canceled_statuses as string[]) ?? []).join(", ") || "padrão"}</span>
        </CardContent></Card>
      <div className="grid gap-3 lg:grid-cols-2">
        <Card><CardHeader><CardTitle>Histórico de sincronizações</CardTitle></CardHeader>
          <CardContent className="pt-0">{(runs.data ?? []).length === 0 ? <p className="text-[13px] text-muted">Nenhuma ainda.</p> : <ul className="divide-y divide-border text-[12px]">{(runs.data ?? []).map((r) => (
            <li key={r.id} className="py-1.5"><div className="flex justify-between"><span className="font-medium">{r.kind}</span><Badge variant={r.status === "ok" ? "success" : r.status === "erro" ? "danger" : "warning"}>{r.status}</Badge></div>
              <span className="text-muted">{formatDateTime(r.started_at)} · {r.error ?? Object.entries(r.stats as Record<string, unknown>).map(([k, v]) => `${k.replace(/_/g, " ")}: ${v}`).join(" · ")}</span></li>))}</ul>}</CardContent></Card>
        <Card><CardHeader><CardTitle>Notificações recebidas</CardTitle></CardHeader>
          <CardContent className="pt-0">{(events.data ?? []).length === 0 ? <p className="text-[13px] text-muted">Nenhuma notificação recebida.</p> : <ul className="divide-y divide-border text-[12px]">{(events.data ?? []).map((e) => (
            <li key={e.id} className="flex justify-between py-1.5"><span>{e.scope_name} #{e.scope_id} · {e.act}</span><span className={e.error ? "text-danger" : "text-muted"}>{e.error ?? formatDateTime(e.received_at)}</span></li>))}</ul>}</CardContent></Card>
      </div>
    </div>
  );
}
