import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { Card } from "@/components/ui/card";
import { AiPanel, type ChatMsg } from "@/components/ai/ai-panel";
import { cn } from "@/lib/utils";
import { isSpecialist, SPECIALISTS, SPECIALIST_BY_ID, type SpecialistId } from "@/lib/intelligence/specialists";
import { DeleteConversation } from "@/modules/inteligencia/ui/controls";

export const metadata: Metadata = { title: "Inteligência Bambolê" };

export default async function IntelligencePage({ searchParams }: { searchParams: Promise<{ esp?: string; c?: string }> }) {
  const s = await getSession();
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: convs } = await supabase.from("ai_conversations").select("id, specialist, title, updated_at").eq("org_id", s.org.id).order("updated_at", { ascending: false }).limit(25);
  let initial: ChatMsg[] = [], convId: string | null = null, specialist: SpecialistId | "auto" = sp.esp && isSpecialist(sp.esp) ? sp.esp : "auto";
  if (sp.c && /^[0-9a-f-]{36}$/i.test(sp.c)) {
    const conv = (convs ?? []).find((c) => c.id === sp.c);
    if (conv) {
      convId = conv.id;
      if (isSpecialist(conv.specialist)) specialist = conv.specialist;
      const { data: msgs } = await supabase.from("ai_messages").select("role, content, meta").eq("conversation_id", conv.id).order("id").limit(60);
      initial = (msgs ?? []).map((m) => { const meta = (m.meta ?? {}) as Record<string, unknown>; return { role: m.role as "user" | "assistant", content: m.content as string,
        specialist: meta.specialist as string | undefined, sources: meta.sources as ChatMsg["sources"], denied: meta.denied as string[] | undefined, tasks: meta.tasks as ChatMsg["tasks"] }; });
    }
  }
  const canTasks = can(s.permissions, "agenda", "create");
  return (
    <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
      <div className="grid content-start gap-3">
        <Card className="p-3">
          <p className="mb-2 text-[12px] font-medium text-muted">Especialistas</p>
          <div className="grid gap-0.5">
            <Link href="/inteligencia" className={cn("rounded-md px-2 py-1.5 text-[13px]", specialist === "auto" && !convId ? "bg-surface-2 font-medium" : "hover:bg-surface-2")}>Assistente geral (escolhe o especialista)</Link>
            {SPECIALISTS.map((x) => <Link key={x.id} href={`/inteligencia?esp=${x.id}`} title={x.summary}
              className={cn("rounded-md px-2 py-1.5 text-[13px]", specialist === x.id && !convId ? "bg-surface-2 font-medium" : "hover:bg-surface-2")}>{x.name}<span className="block text-[11px] text-muted">{x.summary}</span></Link>)}
          </div>
        </Card>
        <Card className="p-3">
          <p className="mb-2 text-[12px] font-medium text-muted">Minhas conversas</p>
          {(convs ?? []).length === 0 ? <p className="text-[12px] text-muted">As conversas ficam salvas aqui e só você as vê.</p> : (
            <div className="grid gap-0.5">{(convs ?? []).map((c) => <div key={c.id} className={cn("flex items-start justify-between gap-1 rounded-md px-2 py-1", c.id === convId ? "bg-surface-2" : "hover:bg-surface-2")}>
              <Link href={`/inteligencia?c=${c.id}`} className="min-w-0 flex-1 text-[13px]"><span className="block truncate">{c.title}</span>
                <span className="block text-[11px] text-muted">{isSpecialist(c.specialist) ? SPECIALIST_BY_ID[c.specialist].name : ""} · {formatDateTime(c.updated_at)}</span></Link>
              <DeleteConversation id={c.id} /></div>)}</div>)}
        </Card>
      </div>
      <Card className="overflow-hidden"><AiPanel key={`${convId ?? "novo"}-${specialist}`} specialist={specialist} conversationId={convId} initialMessages={initial} canCreateTasks={canTasks} /></Card>
    </div>
  );
}
