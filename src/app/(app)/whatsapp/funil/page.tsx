import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { formatBRL, formatDate } from "@/lib/format";
import { STAGES, formatPhone } from "@/lib/whatsapp";
import { loadAgents, loadConversations } from "@/modules/whatsapp/queries";

export const metadata: Metadata = { title: "Funil de atendimento" };

export default async function FunnelPage() {
  const s = await getSession();
  const [rows, agents] = await Promise.all([loadConversations(s.org.id), loadAgents(s.org.id)]);
  const name = (u: string | null) => agents.find((a) => a.user_id === u)?.name ?? (u ? "—" : "Sem responsável");
  return (
    <div className="overflow-x-auto pb-2"><div className="flex min-w-max gap-3">{STAGES.map(([k, l]) => { const col = rows.filter((r) => r.stage === k);
      const total = col.reduce((a, r) => a + Number(r.estimated_value ?? 0), 0); return (
      <div key={k} className="w-64 shrink-0 rounded-lg border border-border bg-surface-2/50 p-2">
        <div className="mb-2 flex items-baseline justify-between px-1"><span className="text-[13px] font-medium">{l}</span><span className="text-[11px] text-muted">{col.length}{total ? ` · ${formatBRL(total)}` : ""}</span></div>
        <div className="grid gap-2">{col.slice(0, 60).map((c) => <Link key={c.id} href={`/whatsapp/atendimentos/${c.id}`} className="rounded-md border border-border bg-surface p-2 text-[12px] hover:border-primary">
          <div className="font-medium">{c.contact_name ?? formatPhone(c.phone_digits)}</div>
          {c.interest && <div className="line-clamp-2 text-muted">{c.interest}</div>}
          <div className="mt-1 flex justify-between text-[11px] text-muted"><span>{name(c.assigned_user_id)}</span><span>{c.estimated_value ? formatBRL(c.estimated_value) : ""}</span></div>
          {c.next_contact_on && <div className="text-[11px] text-warning">retomar {formatDate(c.next_contact_on)}</div>}
        </Link>)}{col.length === 0 && <p className="px-1 text-[12px] text-muted">—</p>}</div>
      </div>); })}</div>
      <p className="mt-2 text-[12px] text-muted">Mude a etapa dentro do atendimento. Encerrados ficam fora do funil.</p></div>
  );
}
