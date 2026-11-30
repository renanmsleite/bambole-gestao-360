import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EditQuickReply, NewLabel, NewQuickReply, RemoveButton } from "@/modules/whatsapp/ui/manage";

export const metadata: Metadata = { title: "Respostas rápidas e etiquetas" };

export default async function RepliesPage() {
  const s = await getSession();
  const supabase = await createClient();
  const [qr, labels] = await Promise.all([supabase.from("wa_quick_replies").select("*").eq("org_id", s.org.id).order("category").order("shortcut"),
    supabase.from("wa_labels").select("*").eq("org_id", s.org.id).order("name")]);
  const edit = can(s.permissions, "whatsapp", "edit");
  return (
    <div className="grid gap-3 lg:grid-cols-[1fr_340px]">
      <Card><CardHeader><div><CardTitle>Respostas rápidas</CardTitle><CardDescription>No atendimento, digite o atalho seguido de espaço (ex.: /trocas) ou escolha na lista. Valem dentro da janela de 24h ou no envio manual.</CardDescription></div>{edit && <NewQuickReply />}</CardHeader>
        <CardContent className="pt-2">{(qr.data ?? []).length === 0 ? <p className="text-[13px] text-muted">Nenhuma resposta. Comece por política de trocas, tabela de tamanhos, formas de pagamento, horário e endereço da loja.</p> : (
          <ul className="divide-y divide-border">{qr.data!.map((q) => <li key={q.id} className="grid gap-1 py-2 text-[13px]"><div className="flex items-center gap-2"><span className="font-mono font-medium">{q.shortcut}</span><span className="flex-1">{q.title}</span>
            {q.category && <span className="text-[11px] text-muted">{q.category}</span>}{edit && <EditQuickReply row={q} />}{edit && <RemoveButton table="wa_quick_replies" id={q.id} />}</div><p className="whitespace-pre-wrap text-muted">{q.body}</p></li>)}</ul>)}</CardContent></Card>
      <Card><CardHeader><div><CardTitle>Etiquetas</CardTitle><CardDescription>Organize a caixa de entrada (ex.: presente, troca, atacado, urgente).</CardDescription></div>{edit && <NewLabel />}</CardHeader>
        <CardContent className="pt-2">{(labels.data ?? []).length === 0 ? <p className="text-[13px] text-muted">Nenhuma etiqueta.</p> : (
          <ul className="divide-y divide-border">{labels.data!.map((l) => <li key={l.id} className="flex items-center justify-between py-1.5"><Badge variant={l.color === "neutral" ? "outline" : l.color}>{l.name}</Badge>{edit && <RemoveButton table="wa_labels" id={l.id} />}</li>)}</ul>)}</CardContent></Card>
    </div>
  );
}
