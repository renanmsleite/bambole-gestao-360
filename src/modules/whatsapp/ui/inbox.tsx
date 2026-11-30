"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, NativeSelect } from "@/components/ui/input";
import { formatBRL, formatDateTime } from "@/lib/format";
import { STAGES, STAGE_LABEL, formatPhone, serviceWindow } from "@/lib/whatsapp";
import { WaFormButton } from "@/modules/whatsapp/ui/form";

type C = { id: string; customer_id: string | null; phone_digits: string | null; contact_name: string | null; origin: string; status: string; stage: string; assigned_user_id: string | null;
  interest: string | null; estimated_value: number | null; next_contact_on: string | null; last_inbound_at: string | null; last_outbound_at: string | null; last_message_at: string | null;
  last_preview: string | null; unread: number; labels: { id: string; name: string; color: string }[] };

export function Inbox({ rows, agents, labels, customers, me, canCreate, initial }: { rows: C[]; agents: { user_id: string; name: string }[]; labels: { id: string; name: string }[];
  customers: { id: string; name: string }[]; me: string; canCreate: boolean; initial: { f?: string; etapa?: string; q?: string; etiqueta?: string; encerrados?: string } }) {
  const router = useRouter(), path = usePathname(), sp = useSearchParams();
  const [f, setF] = React.useState(initial.f ?? "todos");
  const [etapa, setEtapa] = React.useState(initial.etapa ?? "");
  const [etiqueta, setEtiqueta] = React.useState(initial.etiqueta ?? "");
  const [q, setQ] = React.useState(initial.q ?? "");
  const pending = (c: C) => c.last_inbound_at !== null && (c.last_outbound_at === null || c.last_inbound_at > c.last_outbound_at);
  const list = rows.filter((c) => (f === "todos" || (f === "meus" && c.assigned_user_id === me) || (f === "sem" && !c.assigned_user_id) || (f === "pendentes" && pending(c)))
    && (!etapa || c.stage === etapa) && (!etiqueta || c.labels.some((l) => l.id === etiqueta)));
  const name = (u: string | null) => agents.find((a) => a.user_id === u)?.name ?? (u === me ? "Você" : u ? "Outro usuário" : "Sem responsável");
  const go = (patch: Record<string, string>) => { const n = new URLSearchParams(sp.toString()); Object.entries(patch).forEach(([k, v]) => (v ? n.set(k, v) : n.delete(k))); router.push(`${path}?${n}`); };
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface p-3">
        <div className="flex gap-1 text-[13px]">{[["todos", "Todos"], ["meus", "Meus"], ["pendentes", "Aguardando resposta"], ["sem", "Sem responsável"]].map(([k, l]) =>
          <button key={k} onClick={() => setF(k!)} className={`rounded-full border px-3 py-1 ${f === k ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{l}</button>)}</div>
        <NativeSelect aria-label="Etapa" className="h-8 w-52" value={etapa} onChange={(e) => setEtapa(e.target.value)}><option value="">Todas as etapas</option>{STAGES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect>
        {labels.length > 0 && <NativeSelect aria-label="Etiqueta" className="h-8 w-44" value={etiqueta} onChange={(e) => setEtiqueta(e.target.value)}><option value="">Todas as etiquetas</option>{labels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</NativeSelect>}
        <form className="flex items-center gap-1" onSubmit={(e) => { e.preventDefault(); go({ q }); }}><Input aria-label="Pesquisar" className="h-8 w-56" placeholder="Nome, telefone ou texto da conversa" value={q} onChange={(e) => setQ(e.target.value)} />
          <Button size="sm" variant="outline" type="submit"><Search /></Button></form>
        <Link href={initial.encerrados ? "/whatsapp/atendimentos" : "/whatsapp/atendimentos?encerrados=1"} className="text-[12px] underline">{initial.encerrados ? "Ver abertos" : "Ver encerrados"}</Link>
        <div className="ml-auto">{canCreate && <WaFormButton action="conversation" title="Novo atendimento" onSaved={(id) => router.push(`/whatsapp/atendimentos/${id}`)}
          trigger={<Button size="sm"><Plus />Novo atendimento</Button>} fields={[
            { name: "customer_id", label: "Cliente cadastrado", type: "select", allowEmpty: true, options: customers.map((c) => [c.id, c.name]) },
            { name: "phone", label: "ou WhatsApp", placeholder: "(16) 99999-0000" }, { name: "contact_name", label: "Nome do contato (se não cadastrado)" },
            { name: "assigned_user_id", label: "Responsável", type: "select", allowEmpty: true, options: agents.map((a) => [a.user_id, a.name]) },
            { name: "interest", label: "O que procura", placeholder: "Conjunto inverno tam. 4, presente de aniversário…", span: 2 },
            { name: "first_message", label: "Primeira mensagem do cliente (opcional)", type: "textarea", rows: 2 }]}
          note={<p className="text-[12px] text-muted">Use para registrar conversas que chegaram no WhatsApp da loja enquanto a API oficial não está ativa.</p>} />}</div>
      </div>
      {list.length === 0 ? <p className="py-8 text-center text-[13px] text-muted">Nenhum atendimento com estes filtros.</p> : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-surface">{list.map((c) => { const w = serviceWindow(c.last_inbound_at); return (
          <li key={c.id}><Link href={`/whatsapp/atendimentos/${c.id}`} className="flex flex-wrap items-start gap-3 px-3 py-2.5 hover:bg-surface-2">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{c.contact_name ?? formatPhone(c.phone_digits)}</span>
                {c.unread > 0 && <Badge variant="accent">{c.unread}</Badge>}{pending(c) && <Badge variant="warning">aguardando resposta</Badge>}
                <Badge variant="outline">{STAGE_LABEL[c.stage]}</Badge>{c.labels.map((l) => <Badge key={l.id} variant={l.color === "neutral" ? "outline" : (l.color as "info")}>{l.name}</Badge>)}
                {c.origin === "api" && <span className="text-[11px] text-muted">API</span>}</div>
              <p className="truncate text-[12px] text-muted">{c.last_preview ?? c.interest ?? "Sem mensagens registradas"}</p>
            </div>
            <div className="shrink-0 text-right text-[11px] text-muted"><div>{c.last_message_at ? formatDateTime(c.last_message_at) : "—"}</div><div>{name(c.assigned_user_id)}</div>
              {c.estimated_value ? <div>{formatBRL(c.estimated_value)}</div> : null}{w.open && <div className="text-success">janela 24h: {Math.floor(w.minutesLeft / 60)}h{String(w.minutesLeft % 60).padStart(2, "0")}</div>}</div>
          </Link></li>); })}</ul>)}
    </div>
  );
}
