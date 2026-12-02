import Link from "next/link";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FeedLink } from "@/modules/agenda/ui/integrations";

export const metadata: Metadata = { title: "Integrações da agenda" };

export default async function AgendaIntegrationsPage() {
  const s = await getSession();
  const supabase = await createClient();
  const h = await headers();
  const base = (process.env.NEXT_PUBLIC_SITE_URL || `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`).replace(/\/$/, "");
  const { data: tok } = await supabase.from("calendar_feed_tokens").select("created_at").eq("user_id", s.user.id).eq("org_id", s.org.id).maybeSingle();
  const cron = Boolean(process.env.CRON_SECRET);
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Card><CardHeader><div><CardTitle>Google Calendar</CardTitle><CardDescription>Assinatura somente leitura: seus compromissos (da equipe e privados em que você participa) e suas tarefas com prazo aparecem no Google Calendar.</CardDescription></div>
        <Badge variant={tok ? "success" : "outline"}>{tok ? "link ativo" : "sem link"}</Badge></CardHeader>
        <CardContent className="grid gap-3 pt-2 text-[13px]">
          <FeedLink base={base} hasToken={Boolean(tok)} />
          <ol className="list-decimal space-y-1 pl-5 text-[12px] text-muted"><li>Gere o link e copie.</li><li>No Google Calendar (computador): Outras agendas › + › Do URL.</li><li>Cole o link e clique em Adicionar agenda. O Google atualiza a assinatura periodicamente (pode levar algumas horas).</li></ol>
          <p className="text-[12px] text-muted">Sincronização nos dois sentidos (trazer eventos de uma agenda do Google e enviar os eventos daqui) está na <Link href="/configuracoes/integracoes/google_calendar" className="underline">Central de integrações</Link>, para quem tem a permissão de integrações.</p>
        </CardContent></Card>
      <Card><CardHeader><div><CardTitle>Notificações</CardTitle><CardDescription>O que dispara notificação hoje (sino no topo da plataforma).</CardDescription></div></CardHeader>
        <CardContent className="grid gap-2 pt-2 text-[13px]">
          <ul className="grid gap-1"><li>✓ Tarefa atribuída a você</li><li>✓ Comentário em tarefa sua (responsável ou autor)</li><li>✓ Tarefa enviada para sua revisão</li><li>✓ Tarefa liberada quando a dependência é concluída</li>
            <li>✓ Lembretes e avisos de compromissos, no horário, ao navegar pela plataforma</li>
            <li>{cron ? "✓" : "○"} Agendador diário (Vercel Cron, 7h): lembretes de quem não abriu o sistema e resumo “Suas tarefas de hoje”{cron ? "" : " — configure CRON_SECRET na Vercel para ativar"}</li></ul>
          <p className="text-[12px] text-muted">E-mail e notificação no celular (push) exigem provedor de e-mail transacional ou chaves de Web Push, ainda não configurados. Nenhuma notificação é simulada.</p>
        </CardContent></Card>
    </div>
  );
}
