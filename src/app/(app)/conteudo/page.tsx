import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { todayISO } from "@/lib/format";
import { EmptyState } from "@/components/ui/empty-state";
import { Badge } from "@/components/ui/badge";
import { CockpitHeader, NO_DATA, NO_SOURCE, Panel, Stat, sourceText } from "@/modules/cockpit/blocks";
import { FORMAT_LABEL, PENDING_RECORD, POST_STATUS, addDays, dayStart, postsBetween, sourceStates, topInstagram, weekStart, type PostRow } from "@/modules/cockpit/queries";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Conteúdo da semana" };
export const dynamic = "force-dynamic";

const DOW = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const hhmm = (iso: string | null) => iso ? new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).format(new Date(iso)) : "";
const localDay = (iso: string | null) => iso ? new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso)) : "";
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const tone = (st: string) => (st === "publicado" || st === "aprovado" ? "success" : PENDING_RECORD.includes(st) ? "warning" : st === "reprovado" ? "danger" : "default") as "success" | "warning" | "danger" | "default";

export default async function ConteudoPage({ searchParams }: { searchParams: Promise<{ semana?: string }> }) {
  const s = await getSession();
  if (!can(s.permissions, "marketing")) return <EmptyState title="Sem acesso ao conteúdo" description="Peça a um proprietário para liberar o módulo Marketing." />;
  const offset = Math.max(-52, Math.min(52, Number((await searchParams).semana) || 0));
  const today = todayISO();
  const mon = weekStart(today, offset);
  const days = Array.from({ length: 7 }, (_, i) => addDays(mon, i));
  const db = await createClient();
  // Grade da semana escolhida + o que falta gravar nos próximos 14 dias (a partir de hoje).
  const [week, ahead, top, src, { count: totalPosts }] = await Promise.all([
    postsBetween(db, s.org.id, mon, addDays(mon, 7)), postsBetween(db, s.org.id, today, addDays(today, 15)),
    topInstagram(db, s.org.id, dayStart(addDays(today, -30))), sourceStates(s.org.id),
    db.from("editorial_posts").select("id", { count: "exact", head: true }).eq("org_id", s.org.id),
  ]);
  const hasGrid = (totalPosts ?? 0) > 0; // nunca houve post lançado = sem dado (não "0 posts")
  const gridSrc = "Calendário editorial (lançado na Gestão, pela IA/API ou n8n)";
  const ig = src.instagram;
  const byDay = new Map<string, PostRow[]>(days.map((d) => [d, []]));
  for (const p of week) byDay.get(localDay(p.scheduled_at))?.push(p);
  const toRecord = ahead.filter((p) => PENDING_RECORD.includes(p.status));
  const ready = week.filter((p) => ["aprovado", "publicado"].includes(p.status)).length;
  const urgent = toRecord.filter((p) => localDay(p.scheduled_at) <= addDays(today, 2)).length;

  return (
    <div>
      <CockpitHeader title="Conteúdo" description="A grade da semana e o que ainda falta gravar. Para criar e editar posts, use o calendário editorial."
        aside={<div className="flex flex-wrap items-center gap-1 text-sm">
          <Link href={`/conteudo?semana=${offset - 1}`} className="rounded-md p-1.5 hover:bg-surface-2" aria-label="Semana anterior"><ChevronLeft className="size-4" /></Link>
          <span className="min-w-28 text-center text-[13px]">{offset === 0 ? "Esta semana" : `${dm(days[0]!)} a ${dm(days[6]!)}`}</span>
          <Link href={`/conteudo?semana=${offset + 1}`} className="rounded-md p-1.5 hover:bg-surface-2" aria-label="Próxima semana"><ChevronRight className="size-4" /></Link>
          {offset !== 0 && <Link href="/conteudo" className="ml-1 text-[12px] text-muted hover:text-foreground">Hoje</Link>}
          <Link href="/marketing/calendario" className="ml-3 text-[12px] font-medium text-primary hover:underline">Calendário editorial →</Link>
        </div>} />

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
        <Stat label="Posts na semana" empty={hasGrid ? null : NO_DATA} value={week.length} hint={`${ready} pronto(s) ou publicado(s)`} source="Calendário editorial" />
        <Stat label="Falta gravar (14 dias)" empty={hasGrid ? null : NO_DATA} value={toRecord.length} tone={toRecord.length ? "warning" : undefined} hint="Ideias e posts em produção" source="Calendário editorial" />
        <Stat label="Gravar até depois de amanhã" empty={hasGrid ? null : NO_DATA} value={urgent} tone={urgent ? "danger" : undefined} hint={urgent ? "Priorize estes" : "Nada urgente"} source="Calendário editorial" />
      </div>
      {!hasGrid && <p className="mt-2 text-[12px] text-subtle">A grade oficial mora na mLabs, que ainda não tem integração aqui. Para ela aparecer, lance os posts no calendário editorial ou peça ao seu assistente (via API) / n8n para copiá-los.</p>}

      <div className="mt-4 grid gap-2 md:grid-cols-7">
        {days.map((d, i) => {
          const list = byDay.get(d) ?? [];
          return (
            <div key={d} className={cn("min-h-32 rounded-lg border border-border bg-surface p-2", d === today && "border-primary/50 ring-1 ring-primary/30", d < today && "opacity-75")}>
              <p className="mb-1.5 text-[12px] font-medium text-muted">{DOW[i]} <span className="text-subtle">{dm(d)}</span></p>
              {list.length ? <ul className="space-y-1.5">{list.map((p) => (
                <li key={p.id} className="rounded-md bg-surface-2/60 p-1.5 text-[12px]">
                  <p className="truncate font-medium" title={p.title ?? ""}>{p.title || "Sem título"}</p>
                  <p className="text-subtle">{hhmm(p.scheduled_at)} · {FORMAT_LABEL[p.format] ?? p.format}</p>
                  <Badge variant={tone(p.status)} className="mt-1">{POST_STATUS[p.status] ?? p.status}</Badge>
                </li>))}</ul> : <p className="text-[12px] text-subtle">—</p>}
            </div>
          );
        })}
      </div>

      <div className="mt-4">
        <Panel title="O que falta gravar" href="/marketing/calendario" linkLabel="Calendário" source={gridSrc}>
          {toRecord.length ? (
            <ul className="divide-y divide-border">{toRecord.map((p) => {
              const day = localDay(p.scheduled_at);
              return (
                <li key={p.id} className="flex items-center gap-3 py-2 text-sm">
                  <span className={cn("w-16 shrink-0 text-[12px] sm:w-20", day <= addDays(today, 2) ? "text-danger" : "text-muted")}>{day === today ? "Hoje" : day === addDays(today, 1) ? "Amanhã" : dm(day)} {hhmm(p.scheduled_at)}</span>
                  <span className="min-w-0 flex-1 truncate">{p.title || "Sem título"}</span>
                  <span className="hidden text-[12px] text-muted sm:inline">{FORMAT_LABEL[p.format] ?? p.format} · {p.channel}{p.responsible_name ? ` · ${p.responsible_name}` : ""}</span>
                  <Badge variant={tone(p.status)}>{POST_STATUS[p.status] ?? p.status}</Badge>
                </li>);
            })}</ul>
          ) : <p className="text-[13px] text-muted">{hasGrid ? "Tudo gravado para os próximos 14 dias. 🎬" : `${NO_DATA}: nenhum post lançado no calendário.`}</p>}
        </Panel>
      </div>

      <div className="mt-4">
        <Panel title="O que performou (30 dias)" source={ig?.connected ? sourceText("Instagram", top?.lastSync ?? ig.lastSync) : undefined}>
          {!ig?.connected ? <p className="text-[13px] text-muted">{NO_SOURCE}: <Link href="/configuracoes/integracoes/instagram" className="underline">conecte o Instagram</Link> para ver os posts com mais alcance.</p>
            : top?.rows.length ? (
              <ul className="divide-y divide-border">{top.rows.map((m) => (
                <li key={m.media_id} className="flex items-center gap-3 py-2 text-sm">
                  <div className="min-w-0 flex-1">
                    {m.permalink ? <a href={m.permalink} target="_blank" rel="noreferrer" className="block truncate hover:underline">{m.caption?.split("\n")[0] || "Sem legenda"}</a> : <p className="truncate">{m.caption?.split("\n")[0] || "Sem legenda"}</p>}
                    <p className="text-[12px] text-muted">{m.posted_at ? dm(localDay(m.posted_at)) : ""} · {m.media_product === "REELS" ? "Reels" : m.media_product === "STORY" ? "Stories" : "Feed"}</p></div>
                  <span className="shrink-0 text-right text-[12px]">
                    {m.views !== null ? <><b className="tabular">{m.views.toLocaleString("pt-BR")}</b> visualiz.</> : m.reach !== null ? <><b className="tabular">{m.reach.toLocaleString("pt-BR")}</b> alcance</> : <span className="text-subtle">sem métrica</span>}
                    {m.interactions !== null && <><br /><span className="text-muted">{m.interactions.toLocaleString("pt-BR")} interações</span></>}
                  </span>
                </li>))}</ul>
            ) : <p className="text-[13px] text-muted">{NO_DATA}: nenhum post do Instagram sincronizado nos últimos 30 dias.</p>}
        </Panel>
      </div>
    </div>
  );
}
