import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DismissButton, ReminderForm } from "@/modules/agenda/ui/reminders";

export const metadata: Metadata = { title: "Lembretes" };

export default async function RemindersPage() {
  const s = await getSession();
  const supabase = await createClient();
  const [pend, sent] = await Promise.all([
    supabase.from("reminders").select("id, title, notes, remind_at, task_id, event_id").eq("org_id", s.org.id).eq("status", "pendente").order("remind_at").limit(200),
    supabase.from("reminders").select("id, title, remind_at, sent_at, status").eq("org_id", s.org.id).neq("status", "pendente").order("remind_at", { ascending: false }).limit(30)]);
  return (
    <div className="grid gap-3">
      <Card><CardHeader><div><CardTitle>Novo lembrete</CardTitle><CardDescription>No horário, o lembrete vira notificação no sino da plataforma (assim que você navegar) e o agendador diário cobre quem não abriu o sistema. Lembretes são pessoais.</CardDescription></div></CardHeader>
        <CardContent className="pt-2"><ReminderForm /></CardContent></Card>
      <Card><CardHeader><CardTitle>Próximos ({(pend.data ?? []).length})</CardTitle></CardHeader>
        <CardContent className="pt-2">{(pend.data ?? []).length === 0 ? <p className="text-[13px] text-muted">Nenhum lembrete pendente.</p> : (
          <ul className="divide-y divide-border">{pend.data!.map((r) => <li key={r.id} className="flex flex-wrap items-center gap-3 py-2 text-[13px]">
            <span className="w-36 tabular text-[12px] text-muted">{formatDateTime(r.remind_at)}</span>
            <span className="flex-1">{r.task_id ? <Link href={`/agenda/tarefas/${r.task_id}`} className="hover:underline">{r.title}</Link> : r.title}{r.event_id && <Badge variant="info" className="ml-2">compromisso</Badge>}
              {r.notes && <span className="block text-[12px] text-muted">{r.notes}</span>}</span>
            <DismissButton id={r.id} /></li>)}</ul>)}</CardContent></Card>
      {(sent.data ?? []).length > 0 && <Card><CardHeader><CardTitle>Recentes</CardTitle></CardHeader><CardContent className="pt-2">
        <ul className="divide-y divide-border">{sent.data!.map((r) => <li key={r.id} className="flex justify-between py-1.5 text-[13px]"><span>{r.title}</span><span className="text-[12px] text-muted">{r.status === "enviado" ? `notificado ${r.sent_at ? formatDateTime(r.sent_at) : ""}` : "dispensado"}</span></li>)}</ul></CardContent></Card>}
    </div>
  );
}
