import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { loadPeople } from "@/modules/agenda/queries";
import { ACTION_LABEL } from "@/modules/biblioteca/nav";

export const metadata: Metadata = { title: "Histórico da Biblioteca" };

export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ acao?: string; pessoa?: string }> }) {
  const sp = await searchParams;
  const s = await getSession();
  const supabase = await createClient();
  let q = supabase.from("library_activity").select("id, file_id, folder_id, action, actor_id, title, details, at").eq("org_id", s.org.id).order("at", { ascending: false }).limit(300);
  if (sp.acao && ACTION_LABEL[sp.acao]) q = q.eq("action", sp.acao);
  if (sp.pessoa && /^[0-9a-f-]{36}$/.test(sp.pessoa)) q = q.eq("actor_id", sp.pessoa);
  const [{ data }, people] = await Promise.all([q, loadPeople(s.org.id)]);
  const nameOf = new Map(people.map((p) => [p.id, p.name]));
  return (
    <div className="grid gap-3">
      <form className="flex flex-wrap gap-2 text-[12px]">
        <select name="acao" defaultValue={sp.acao ?? ""} aria-label="Ação" className="h-8 rounded-md border border-border bg-surface px-1"><option value="">Todas as ações</option>{Object.entries(ACTION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select name="pessoa" defaultValue={sp.pessoa ?? ""} aria-label="Pessoa" className="h-8 rounded-md border border-border bg-surface px-1"><option value="">Todas as pessoas</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <button className="h-8 rounded-md border border-border px-3">Filtrar</button></form>
      {(data ?? []).length === 0 ? <EmptyState title="Sem registros" description="Envios, edições, versões, downloads, visualizações e mudanças de permissão aparecem aqui." /> : (
        <Card><CardContent className="p-0"><ul className="divide-y divide-border text-[13px]">{(data ?? []).map((a) => { const d = a.details as Record<string, unknown>; return (
          <li key={a.id} className="flex flex-wrap justify-between gap-2 px-4 py-2"><span><b>{a.actor_id ? nameOf.get(a.actor_id) ?? "Alguém" : "Sistema"}</b> {ACTION_LABEL[a.action] ?? a.action}{" "}
            {a.file_id ? <Link href={`/biblioteca/arquivo/${a.file_id}`} className="underline">{a.title}</Link> : a.folder_id ? <Link href={`/biblioteca?pasta=${a.folder_id}`} className="underline">{a.title}</Link> : <span>{a.title}</span>}
            {d.versao ? ` (v${d.versao})` : ""}{Array.isArray(d.campos) ? <span className="text-muted"> — {(d.campos as string[]).join(", ")}</span> : null}</span>
            <span className="text-[12px] text-muted">{formatDateTime(a.at)}</span></li>); })}</ul></CardContent></Card>)}
      <p className="text-[11px] text-muted">Você vê o histórico dos arquivos e pastas que pode acessar; a gestão da Biblioteca vê tudo. O registro é gravado pelo banco (gatilhos) e não pode ser editado pela interface.</p>
    </div>
  );
}
