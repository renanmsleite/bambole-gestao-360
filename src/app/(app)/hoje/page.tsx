import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, Clapperboard } from "lucide-react";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { formatBRL, formatDateTime, todayISO } from "@/lib/format";
import { EmptyState } from "@/components/ui/empty-state";
import { Badge } from "@/components/ui/badge";
import { CockpitHeader, ConnectHint, NO_DATA, NO_SOURCE, Panel, Stat, sourceText, waitLabel } from "@/modules/cockpit/blocks";
import { KommoRefresh, TaskChecklist } from "@/modules/cockpit/ui";
import { FORMAT_LABEL, POST_STATUS, kommoConnection, kommoSnapshot, nextEvent, nextPost, openTasks, salesToday, sourceStates } from "@/modules/cockpit/queries";

export const metadata: Metadata = { title: "Hoje" };
export const dynamic = "force-dynamic";

const greeting = () => {
  const h = Number(new Intl.DateTimeFormat("pt-BR", { hour: "numeric", hourCycle: "h23", timeZone: "America/Sao_Paulo" }).format(new Date()));
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
};

/** Tela do antigo cockpit; fora do menu, abre pelo Arquivo. */
export default async function TodayPage() {
  const s = await getSession();
  if (!can(s.permissions, "central")) return <EmptyState title="Sem acesso à tela Hoje" description="Peça a um proprietário para liberar o acesso." />;
  const today = todayISO();
  const db = await createClient();
  const p = s.permissions;
  const [conn, src] = await Promise.all([kommoConnection(s.org.id), sourceStates(s.org.id)]);
  const [sales, kommo, tasks, post, event] = await Promise.all([
    can(p, "comercial") ? salesToday(db, s.org.id, s.unitId, today) : Promise.resolve(null),
    conn ? kommoSnapshot(db, s.org.id, conn, today) : Promise.resolve(null),
    can(p, "agenda") ? openTasks(db, s.org.id, today) : Promise.resolve([]),
    can(p, "marketing") ? nextPost(db, s.org.id) : Promise.resolve(null),
    can(p, "agenda") ? nextEvent(db, s.org.id) : Promise.resolve(null),
  ]);
  const mine = tasks.filter((t) => !t.assigned_to || t.assigned_to === s.user.id);
  const late = mine.filter((t) => t.due_date && t.due_date < today).length;
  const dateLabel = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Sao_Paulo" }).format(new Date());

  // Fontes: Kommo sincronizado ao menos uma vez; vendas do ERP/Tray com ao menos um registro recebido.
  const kommoReady = Boolean(kommo && conn?.lastSync);
  const kommoSrc = sourceText("Kommo", conn?.lastSync);
  const erp = src.erp?.connected ? src.erp : src.ecommerce?.connected ? src.ecommerce : null;
  const salesReady = Boolean(sales?.lastRecord);
  const useErp = salesReady; // venda faturada no ERP/Tray tem prioridade; senão, vendas ganhas no Kommo
  const salesEmpty = useErp ? null : kommoReady ? null : (erp || conn ? NO_DATA : NO_SOURCE);

  return (
    <div>
      <CockpitHeader title={`${greeting()}, ${s.user.name.split(" ")[0]}`} description={`${dateLabel[0]!.toUpperCase()}${dateLabel.slice(1)}`}
        aside={<KommoRefresh lastSync={conn?.lastSync ?? null} connected={Boolean(conn)} />} />

      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        {/* ERP/Tray e Kommo não são somados: uma venda do WhatsApp também é faturada no ERP. */}
        <Stat label="Vendas hoje" empty={salesEmpty}
          value={useErp ? formatBRL(sales!.value) : kommo ? formatBRL(kommo.totals.today.value) : undefined}
          hint={useErp ? `${sales!.count} venda(s)${kommoReady ? ` · WhatsApp ${formatBRL(kommo!.totals.today.value)}` : ""}` : `${kommo?.totals.today.count ?? 0} conversão(ões) no WhatsApp`}
          tone={(useErp ? sales!.value : kommo?.totals.today.value ?? 0) > 0 ? "success" : undefined}
          source={useErp ? sourceText(src.erp?.connected ? "ERP Tray" : erp ? "Tray" : "Lançamento manual", sales!.lastRecord) : kommoReady ? kommoSrc : undefined}
          href={kommoReady ? "/atendimento#conversoes" : undefined} />
        <Stat label="Aguardando resposta" empty={kommoReady ? null : conn ? NO_DATA : NO_SOURCE} value={kommo?.waiting.length}
          tone={kommo && kommo.waiting.length > 0 ? "warning" : undefined}
          hint={kommo?.waiting.length ? `Mais antigo: ${waitLabel(kommo.waiting[0]!.updated_at_k ?? kommo.waiting[0]!.created_at_k)}` : "Ninguém esperando"}
          source={kommoReady ? kommoSrc : undefined} href="/atendimento" />
        <Stat label="Follow-ups hoje" empty={kommoReady ? null : conn ? NO_DATA : NO_SOURCE} value={kommo ? kommo.dueToday + kommo.overdue : undefined}
          tone={kommo && kommo.overdue > 0 ? "danger" : undefined} hint={kommo ? `${kommo.overdue} atrasado(s)` : undefined}
          source={kommoReady ? kommoSrc : undefined} href="/atendimento#follow-ups" />
        <Stat label="Tarefas de hoje" empty={can(p, "agenda") ? null : "Sem acesso"} value={mine.length} tone={late > 0 ? "danger" : undefined}
          hint={late ? `${late} atrasada(s)` : "Nada atrasado"} source="Agenda da Gestão" href="/agenda" />
      </div>

      <div className="mt-3 grid gap-3 sm:mt-4 sm:gap-4 lg:grid-cols-3">
        <Panel title="Tarefas de hoje" href="/agenda" className="lg:col-span-2">
          {can(p, "agenda") ? <TaskChecklist tasks={mine} today={today} limit={6} /> : <p className="text-[13px] text-muted">Sem acesso à agenda.</p>}
        </Panel>
        <div className="grid gap-3 sm:gap-4">
          <Panel title="Próximo post" href="/conteudo" source="Calendário editorial">
            {post ? (
              <div className="flex gap-3"><Clapperboard className="mt-0.5 size-4 shrink-0 text-subtle" />
                <div className="min-w-0"><p className="truncate font-medium">{post.title || `${FORMAT_LABEL[post.format] ?? post.format} sem título`}</p>
                  <p className="text-[12px] text-muted">{formatDateTime(post.scheduled_at)} · {FORMAT_LABEL[post.format] ?? post.format}</p>
                  <Badge className="mt-1" variant={post.status === "aprovado" ? "success" : post.status === "ideia" || post.status === "producao" ? "warning" : "default"}>{POST_STATUS[post.status] ?? post.status}</Badge></div></div>
            ) : <p className="text-[13px] text-muted">{NO_DATA}: nenhum post agendado. <Link href="/marketing/calendario" className="underline">Agendar</Link></p>}
          </Panel>
          <Panel title="Próximo compromisso" href="/agenda/semana" source={src.google_calendar?.connected ? sourceText("Agenda + Google Calendar", src.google_calendar.lastSync) : "Agenda da Gestão"}>
            {event ? (
              <div className="flex gap-3"><CalendarClock className="mt-0.5 size-4 shrink-0 text-subtle" />
                <div className="min-w-0"><p className="truncate font-medium">{event.title}</p>
                  <p className="text-[12px] text-muted">{event.all_day ? `${formatDateTime(event.starts_at).split(" às")[0]} · dia todo` : formatDateTime(event.starts_at)}{event.location ? ` · ${event.location}` : ""}</p></div></div>
            ) : <p className="text-[13px] text-muted">{NO_DATA}: nenhum compromisso agendado.</p>}
          </Panel>
        </div>
      </div>

      <div className="mt-3 sm:mt-4">
        {kommoReady ? (
          <Panel title="Leads aguardando resposta" href="/atendimento" source={kommoSrc}>
            {kommo!.waiting.length ? (
              <ul className="divide-y divide-border">{kommo!.waiting.slice(0, 5).map((l) => (
                <li key={l.lead_id} className="flex items-center gap-3 py-2 text-sm">
                  <div className="min-w-0 flex-1"><p className="truncate">{l.name || `Lead ${l.lead_id}`}</p>
                    <p className="truncate text-[12px] text-muted">{kommo!.stageName.get(l.status_id ?? 0) ?? ""}{l.price > 0 ? ` · ${formatBRL(l.price)}` : ""}</p></div>
                  <span className="shrink-0 text-[12px] text-warning">{waitLabel(l.updated_at_k ?? l.created_at_k)}</span>
                </li>))}</ul>
            ) : <p className="text-[13px] text-muted">Ninguém esperando resposta.</p>}
          </Panel>
        ) : conn ? (
          <p className="rounded-lg border border-dashed border-border-strong p-3 text-[13px] text-muted">Kommo conectado, aguardando a primeira sincronização.</p>
        ) : (
          <ConnectHint what="Conecte o Kommo para ver leads, follow-ups e vendas do WhatsApp aqui" href="/configuracoes/integracoes/kommo">
            Leva 2 minutos: o endereço da conta e um token de longa duração.
          </ConnectHint>
        )}
      </div>
    </div>
  );
}
