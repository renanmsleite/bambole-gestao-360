import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, formatDate } from "@/lib/format";
import { STAGE_LABEL, formatPhone } from "@/lib/whatsapp";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Recuperação de oportunidades" };
type R = { id: string; contact_name: string | null; phone_digits: string | null; stage: string; interest: string | null; estimated_value: number | null; parado_dias: number; janela_aberta: boolean; consentimento: boolean | null; next_contact_on: string | null };

export default async function RecoveryPage() {
  const s = await getSession();
  const supabase = await createClient();
  const [{ data, error }, org] = await Promise.all([supabase.rpc("get_wa_recovery", { p_org: s.org.id }), supabase.from("organizations").select("wa_recovery_days").eq("id", s.org.id).single()]);
  if (error) return <EmptyState title="Não foi possível carregar" />;
  const rows = (data ?? []) as R[];
  const total = rows.reduce((a, r) => a + Number(r.estimated_value ?? 0), 0);
  return (
    <Card><CardHeader><div><CardTitle>Oportunidades não concluídas ({rows.length}{total ? ` · ${formatBRL(total)}` : ""})</CardTitle>
      <CardDescription>Atendimentos em identificação, produtos apresentados, aguardando resposta ou negociação sem movimento há {org.data?.wa_recovery_days ?? 2}+ dias, ou com data de retomada vencida.</CardDescription></div></CardHeader>
      <CardContent className="pt-2">{rows.length === 0 ? <p className="text-[13px] text-muted">Nenhuma oportunidade parada.</p> : (
        <ul className="divide-y divide-border">{rows.map((r) => <li key={r.id} className="flex flex-wrap items-center gap-3 py-2 text-[13px]">
          <div className="min-w-60 flex-1"><Link href={`/whatsapp/atendimentos/${r.id}`} className="font-medium hover:underline">{r.contact_name ?? formatPhone(r.phone_digits)}</Link> <Badge variant="outline">{STAGE_LABEL[r.stage]}</Badge>
            <p className="text-[12px] text-muted">{r.interest ?? "Sem interesse registrado"} · parado há {r.parado_dias} dia(s){r.next_contact_on ? ` · retomar ${formatDate(r.next_contact_on)}` : ""}</p></div>
          {r.estimated_value ? <span className="tabular">{formatBRL(r.estimated_value)}</span> : null}
          <span className="w-56 text-right text-[11px] text-muted">{r.janela_aberta ? "Janela de 24h aberta: pode responder livremente" : r.consentimento ? "Fora da janela: pela API só template aprovado" : "Fora da janela e sem consentimento: retome só pelo que o cliente pediu"}</span>
        </li>)}</ul>)}
        <p className="mt-3 text-[12px] text-muted">Retomar uma conversa que o cliente começou é atendimento; insistir com quem não respondeu tem limite. Depois de uma tentativa sem resposta, marque como perdida com o motivo “Cliente parou de responder”.</p>
      </CardContent></Card>
  );
}
