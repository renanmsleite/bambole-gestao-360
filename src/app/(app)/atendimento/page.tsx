import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { formatBRL, formatDateTime, todayISO } from "@/lib/format";
import { EmptyState } from "@/components/ui/empty-state";
import { Badge } from "@/components/ui/badge";
import { CockpitHeader, ConnectHint, NO_DATA, Panel, Stat, sourceText, waitLabel } from "@/modules/cockpit/blocks";
import { KommoRefresh } from "@/modules/cockpit/ui";
import { addDays, dayStart, kommoConnection, kommoSnapshot } from "@/modules/cockpit/queries";

export const metadata: Metadata = { title: "WhatsApp e Kommo" };
export const dynamic = "force-dynamic";

export default async function AtendimentoPage() {
  const s = await getSession();
  if (!can(s.permissions, "whatsapp") && !can(s.permissions, "crm")) return <EmptyState title="Sem acesso ao atendimento" description="Peça a um proprietário para liberar o módulo WhatsApp ou CRM." />;
  const conn = await kommoConnection(s.org.id);
  const header = (
    <CockpitHeader title="WhatsApp e Kommo" description="Quem está esperando, os follow-ups do dia e o que virou venda. As conversas continuam no Kommo."
      aside={<KommoRefresh lastSync={conn?.lastSync ?? null} connected={Boolean(conn)} />} />
  );
  if (!conn) {
    return <div>{header}<ConnectHint what="Conecte o Kommo" href="/configuracoes/integracoes/kommo">
      Informe o endereço da conta (ex.: bambole.kommo.com) e um token de longa duração. A Gestão só lê: nada é alterado no Kommo.</ConnectHint></div>;
  }
  if (!conn.lastSync) return <div>{header}<p className="rounded-lg border border-dashed border-border-strong p-4 text-[13px] text-muted">{NO_DATA}: o Kommo está conectado e a primeira sincronização ainda não terminou. Ela roda sozinha ao abrir esta tela.</p></div>;
  const src = sourceText("Kommo", conn.lastSync);
  const today = todayISO();
  const db = await createClient();
  const k = await kommoSnapshot(db, s.org.id, conn, today);
  const t0 = dayStart(today), t1 = dayStart(addDays(today, 1));
  const overdue = k.tasks.filter((t) => t.complete_till && t.complete_till < t0);
  const dueToday = k.tasks.filter((t) => t.complete_till && t.complete_till >= t0 && t.complete_till < t1);
  const upcoming = k.tasks.filter((t) => t.complete_till && t.complete_till >= t1).slice(0, 10);
  const ticket = k.totals.d30.count ? k.totals.d30.value / k.totals.d30.count : 0;

  return (
    <div>
      {header}
      {conn.status === "erro" && conn.error && <p className="mb-4 rounded-md border border-danger/30 bg-danger/6 px-3 py-2 text-[13px] text-danger">Última sincronização falhou: {conn.error}</p>}

      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        <Stat label="Aguardando" value={k.waiting.length} tone={k.waiting.length ? "warning" : undefined}
          source={src} hint={k.waiting.length ? `Mais antigo há ${waitLabel(k.waiting[0]!.updated_at_k ?? k.waiting[0]!.created_at_k)}` : "Ninguém esperando"} />
        <Stat label="Follow-ups" value={overdue.length + dueToday.length} tone={overdue.length ? "danger" : undefined} source={src} hint={`${overdue.length} atrasado(s) · ${dueToday.length} para hoje`} />
        <Stat label="Vendas hoje" value={formatBRL(k.totals.today.value)} tone={k.totals.today.value > 0 ? "success" : undefined} source={src} hint={`${k.totals.today.count} conversão(ões) com valor lançado`} />
        <Stat label="Vendas em 7 dias" value={formatBRL(k.totals.d7.value)} source={src} hint={`${k.totals.d7.count} conversões · 30 dias: ${formatBRL(k.totals.d30.value)}`} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Panel title={`Aguardando resposta (${k.waiting.length})`} source={src}>
          {k.waiting.length ? (
            <ul className="divide-y divide-border">{k.waiting.slice(0, 25).map((l) => (
              <li key={l.lead_id} className="flex items-center gap-3 py-2 text-sm">
                <div className="min-w-0 flex-1"><p className="truncate">{l.name || `Lead ${l.lead_id}`}</p>
                  <p className="truncate text-[12px] text-muted">{k.stageName.get(l.status_id ?? 0)}{l.responsible_name ? ` · ${l.responsible_name}` : ""}{l.tags.length ? ` · ${l.tags.slice(0, 2).join(", ")}` : ""}</p></div>
                {l.price > 0 && <span className="hidden text-[12px] tabular sm:inline">{formatBRL(l.price)}</span>}
                <span className="shrink-0 text-right text-[12px] text-warning">{waitLabel(l.updated_at_k ?? l.created_at_k)}</span>
              </li>))}</ul>
          ) : <p className="text-[13px] text-muted">Ninguém esperando. As etapas que contam como &quot;aguardando&quot; ficam nas configurações da integração.</p>}
        </Panel>

        <Panel title="Follow-ups" source={src} className="scroll-mt-20" aside={<span id="follow-ups" className="scroll-mt-20 text-[12px] text-muted">{k.tasks.length} abertos no Kommo</span>}>
          {overdue.length + dueToday.length + upcoming.length ? (
            <ul className="divide-y divide-border">{[...overdue, ...dueToday, ...upcoming].slice(0, 25).map((t) => {
              const late = t.complete_till! < t0;
              return (
                <li key={t.task_id} className="flex items-center gap-3 py-2 text-sm">
                  <div className="min-w-0 flex-1"><p className="truncate">{t.text || t.task_type}</p>
                    <p className="truncate text-[12px] text-muted">{t.lead_name ?? (t.lead_id ? `Lead ${t.lead_id}` : "Sem lead")}{t.responsible_name ? ` · ${t.responsible_name}` : ""}</p></div>
                  <Badge variant={late ? "danger" : t.complete_till! < t1 ? "warning" : "outline"}>{late ? "Atrasado" : t.complete_till! < t1 ? "Hoje" : formatDateTime(t.complete_till).split(" às")[0]}</Badge>
                </li>);
            })}</ul>
          ) : <p className="text-[13px] text-muted">Nenhum follow-up aberto.</p>}
        </Panel>
      </div>

      <div className="mt-4">
        <Panel title="Conversões (30 dias)" source={src} aside={<span id="conversoes" className="scroll-mt-20 text-[12px] text-muted">Ticket médio {k.totals.d30.count ? formatBRL(ticket) : "sem dado"} · em aberto no funil {formatBRL(k.totals.openValue)}</span>}>
          {k.won.length ? (
            <ul className="divide-y divide-border">{k.won.slice(0, 50).map((l) => (
              <li key={l.lead_id} className="flex items-center gap-3 py-2 text-sm">
                <div className="min-w-0 flex-1"><p className="truncate">{l.name || `Lead ${l.lead_id}`}</p>
                  <p className="truncate text-[12px] text-muted">{formatDateTime(l.closed_at_k)}{l.responsible_name ? ` · ${l.responsible_name}` : ""}{l.fromAds ? " · anúncio" : ""}</p></div>
                <span className="shrink-0 text-right tabular">{l.price > 0 ? formatBRL(l.price) : <span className="text-[12px] text-warning">sem valor</span>}</span>
              </li>))}</ul>
          ) : <p className="text-[13px] text-muted">Nenhuma venda ganha no Kommo nos últimos 30 dias.</p>}
          {k.won.some((l) => l.price <= 0) && <p className="mt-2 text-[12px] text-warning">Há conversões sem valor: preencha o campo &quot;Venda&quot; do lead no Kommo para o faturamento aparecer certo.</p>}
        </Panel>
      </div>
    </div>
  );
}
