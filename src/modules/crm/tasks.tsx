import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, formatDate } from "@/lib/format";
import { contactAllowed, TASK_KINDS, TASK_STATUS } from "@/lib/crm";
import { Badge } from "@/components/ui/badge";
import { ContactButton } from "@/modules/crm/ui/contact";
import { TaskQuickActions } from "@/modules/crm/ui/detail-parts";

export type TaskRow = { id: string; kind: string; due_date: string; status: string; reason: string | null; result: string | null; source: string;
  suggested_products: { nome: string; tamanho: string | null; preco?: number; qtd?: number; desconto_maximo_pct?: number }[] | null;
  customers: { id: string; name: string; phone: string | null; marketing_consent: boolean } | null; sellers: { name: string } | null };
export const TASK_SELECT = "id, kind, due_date, status, reason, result, source, suggested_products, customers(id, name, phone, marketing_consent), sellers(name)";

/** Situação de consentimento de vários clientes (último registro por canal e finalidade). */
export async function consentMap(ids: string[]) {
  const out: Record<string, Record<string, { granted: boolean }>> = {};
  if (!ids.length) return out;
  const supabase = await createClient();
  for (let i = 0; i < ids.length; i += 300) {
    const { data } = await supabase.from("customer_consents").select("customer_id, channel, purpose, granted, recorded_at").in("customer_id", ids.slice(i, i + 300)).order("recorded_at", { ascending: true });
    for (const r of data ?? []) (out[r.customer_id] ??= {})[`${r.channel}:${r.purpose}`] = { granted: r.granted };
  }
  return out;
}

export function TaskTable({ rows, consents, store, ai, canAct, today }: { rows: TaskRow[]; consents: Record<string, Record<string, { granted: boolean }>>; store: string; ai: boolean; canAct: boolean; today: string }) {
  if (!rows.length) return <p className="py-4 text-[13px] text-muted">Nada por aqui.</p>;
  return (
    <ul className="divide-y divide-border">{rows.map((t) => {
      const c = t.customers; if (!c) return null;
      const cs = consents[c.id] ?? null, allowed = contactAllowed(t.kind, cs);
      return (
        <li key={t.id} className="flex flex-wrap items-start gap-3 py-3 text-[13px]">
          <div className="w-24 shrink-0"><span className={t.due_date < today && t.status === "pendente" ? "tabular text-danger" : "tabular text-muted"}>{formatDate(t.due_date)}</span>
            <div className="text-[11px] text-muted">{t.sellers?.name ?? "sem responsável"}</div></div>
          <div className="min-w-60 flex-1">
            <div className="flex flex-wrap items-center gap-2"><Link href={`/clientes/${c.id}`} className="font-medium hover:underline">{c.name}</Link><Badge variant="outline">{TASK_KINDS[t.kind]}</Badge>
              {t.status !== "pendente" && <Badge variant={TASK_STATUS[t.status]?.v}>{TASK_STATUS[t.status]?.l}</Badge>}
              {!allowed.ok && t.status === "pendente" && <Badge variant="danger" title={allowed.reason}>sem consentimento</Badge>}</div>
            {t.reason && <p className="text-muted">{t.reason}</p>}
            {t.suggested_products && t.suggested_products.length > 0 && <p className="text-[12px] text-subtle">Em estoque: {t.suggested_products.map((p) => `${p.nome}${p.tamanho ? ` (${p.tamanho})` : ""}${p.preco ? ` ${formatBRL(p.preco)}` : ""}${p.qtd ? ` · ${p.qtd} un.` : ""}`).join("; ")}</p>}
            {t.result && <p className="text-[12px] text-subtle">{t.result}</p>}
          </div>
          {t.status === "pendente" && canAct && <div className="flex gap-1">
            <ContactButton customer={{ id: c.id, name: c.name, phone: c.phone, consent: cs }} kind={t.kind} taskId={t.id} store={store} aiEnabled={ai} label="Contatar" products={t.suggested_products ?? []} />
            <TaskQuickActions id={t.id} /></div>}
        </li>);
    })}</ul>
  );
}
