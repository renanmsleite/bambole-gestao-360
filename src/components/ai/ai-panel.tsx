"use client";
import * as React from "react";
import Link from "next/link";
import { Send, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NativeSelect, Textarea } from "@/components/ui/input";
import { AiMarkdown } from "@/components/ai/markdown";
import { cn } from "@/lib/utils";
import { SPECIALISTS, SPECIALIST_BY_ID, type SpecialistId } from "@/lib/intelligence/specialists";
import type { SuggestedTask } from "@/lib/intelligence/prompts";
import { TaskConfirm } from "@/modules/inteligencia/ui/task-confirm";

type Source = { label: string; source: string; asOf: string; ok: boolean; note?: string };
export type ChatMsg = { role: "user" | "assistant"; content: string; specialist?: string; sources?: Source[]; denied?: string[]; tasks?: SuggestedTask[] };

export const GLOBAL_QUESTIONS = [
  "Quanto preciso vender hoje?", "Qual fornecedor devo priorizar?", "Quanto posso investir em mercadorias?", "Qual marca está gerando mais lucro?",
  "Quais produtos estão parados?", "Qual campanha devo realizar nesta semana?", "Quais clientes devo contatar?", "Qual é o desconto máximo que posso oferecer?",
  "Como atingir R$ 100 mil neste mês?", "Qual será minha situação financeira daqui a 30 dias?", "Quais tarefas devo delegar?", "Qual foi a rentabilidade da última campanha?",
];

const fmtDate = (iso: string) => iso.split("-").reverse().join("/");

/** Assistente da Inteligência Bambolê: pergunta livre (roteada ao especialista certo) ou conversa com um especialista. */
export function AiPanel({ compact, specialist: initialSpecialist = "auto", conversationId: initialConv = null, initialMessages = [], canCreateTasks = true }: {
  compact?: boolean; specialist?: SpecialistId | "auto"; conversationId?: string | null; initialMessages?: ChatMsg[]; canCreateTasks?: boolean;
}) {
  const [messages, setMessages] = React.useState<ChatMsg[]>(initialMessages);
  const [conv, setConv] = React.useState<string | null>(initialConv);
  const [specialist, setSpecialist] = React.useState<SpecialistId | "auto">(initialSpecialist);
  const [input, setInput] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const endRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, busy]);

  async function send(text: string) {
    const content = text.trim();
    if (content.length < 2 || busy) return;
    const prev = messages;
    setMessages([...prev, { role: "user", content }]);
    setInput(""); setBusy(true); setError(null);
    try {
      const res = await fetch("/api/ia/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message: content, conversation_id: conv, specialist }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Erro ao consultar a IA.");
      setConv(json.conversation_id ?? conv);
      setMessages([...prev, { role: "user", content }, { role: "assistant", content: json.text, specialist: json.specialist, sources: json.sources, denied: json.denied, tasks: json.tasks }]);
    } catch (e) {
      setError((e as Error).message); setMessages(prev); setInput(content);
    } finally { setBusy(false); }
  }

  const examples = specialist === "auto" ? GLOBAL_QUESTIONS : SPECIALIST_BY_ID[specialist].examples;
  return (
    <div className={cn("flex flex-col", compact ? "h-[calc(100dvh-73px)]" : "h-[calc(100dvh-15rem)] min-h-[460px]")}>
      <div className="flex items-center gap-2 border-b border-border px-4 py-2">
        <label htmlFor="ai-specialist" className="text-[12px] text-muted">Falar com</label>
        <NativeSelect id="ai-specialist" value={specialist} disabled={Boolean(conv) || busy} onChange={(e) => setSpecialist(e.target.value as SpecialistId | "auto")} className="h-8 flex-1 text-[13px]">
          <option value="auto">Escolha automática do especialista</option>
          {SPECIALISTS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </NativeSelect>
        {conv && <Button size="sm" variant="ghost" onClick={() => { setConv(null); setMessages([]); setError(null); }}>Nova conversa</Button>}
      </div>
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {messages.length === 0 && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-medium"><Sparkles className="size-4 text-mustard" />{specialist === "auto" ? "Pergunte qualquer coisa sobre a empresa" : SPECIALIST_BY_ID[specialist].name}</div>
            <p className="text-[13px] text-muted">Usa somente os dados que o seu perfil pode ver, com fonte e data. Diferencia fatos, estimativas, hipóteses e recomendações. Não paga, não compra, não publica nem envia mensagens.</p>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {examples.map((q) => <button key={q} onClick={() => void send(q)} className="rounded-md border border-border px-3 py-2 text-left text-[13px] hover:bg-surface-2">{q}</button>)}
            </div>
          </div>
        )}
        {messages.map((m, i) => m.role === "user"
          ? <div key={i} className="ml-auto max-w-[85%] whitespace-pre-wrap rounded-lg bg-primary px-3.5 py-2.5 text-sm text-primary-foreground">{m.content}</div>
          : (
            <div key={i} className="max-w-[95%] rounded-lg bg-surface-2 px-3.5 py-2.5">
              {m.specialist && SPECIALIST_BY_ID[m.specialist as SpecialistId] && <p className="mb-1 text-[11px] font-medium text-muted">{SPECIALIST_BY_ID[m.specialist as SpecialistId].name}</p>}
              <AiMarkdown text={m.content} />
              {m.tasks && m.tasks.length > 0 && canCreateTasks && (
                <div className="mt-2 grid gap-1.5 border-t border-border pt-2">
                  <p className="text-[11px] font-medium text-muted">Ações sugeridas (viram tarefa só com a sua confirmação)</p>
                  {m.tasks.map((t, j) => <div key={j} className="flex items-center justify-between gap-2 text-[13px]"><span>{t.titulo}</span>
                    <TaskConfirm title={t.titulo} priority={t.prioridade} days={t.prazo_dias} area={t.area} description="Sugerida pela Inteligência Bambolê." label="Criar" /></div>)}
                </div>)}
              {m.sources && m.sources.length > 0 && (
                <details className="mt-2 text-[11px] text-muted"><summary className="cursor-pointer">Dados consultados</summary>
                  <ul className="mt-1 space-y-0.5">{m.sources.map((s, j) => <li key={j}>{s.ok ? `${s.source} · ${fmtDate(s.asOf)}` : `${s.label}: ${s.note}`}</li>)}</ul>
                  {m.denied && m.denied.length > 0 && <p className="mt-1">Fora do seu perfil: {m.denied.join(", ")}.</p>}
                </details>)}
            </div>
          ))}
        {busy && <div className="w-fit animate-pulse rounded-lg bg-surface-2 px-3.5 py-2.5 text-sm text-muted">Consultando os dados e analisando…</div>}
        {error && <p role="alert" className="rounded-md border border-danger/30 bg-danger/8 px-3 py-2 text-[13px] text-danger">{error}</p>}
        <div ref={endRef} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); void send(input); }} className="flex items-end gap-2 border-t border-border p-3">
        <Textarea value={input} onChange={(e) => setInput(e.target.value)} rows={2} maxLength={2000} placeholder="Escreva sua pergunta…" className="min-h-0 resize-none"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(input); } }} aria-label="Pergunta para a Inteligência Bambolê" />
        <Button type="submit" size="icon" loading={busy} disabled={input.trim().length < 2} aria-label="Enviar"><Send /></Button>
      </form>
      {compact && <p className="px-3 pb-2 text-[11px] text-muted"><Link href="/inteligencia" className="underline">Abrir a Inteligência Bambolê</Link> para histórico, conselho, alertas e relatórios.</p>}
    </div>
  );
}
