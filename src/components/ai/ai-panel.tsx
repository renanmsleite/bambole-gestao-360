"use client";
import * as React from "react";
import { Send, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Msg = { role: "user" | "assistant"; content: string };
const COMERCIAL_SUGGESTIONS = [
  "O que fazer esta semana para aumentar o ticket médio?",
  "Quais vendedores e canais precisam de atenção e por quê?",
  "Estou no ritmo da meta? O que muda se eu não fizer nada?",
];
const COMPRAS_SUGGESTIONS = [
  "Quais marcas devo repor agora e quanto cabe no Open to Buy?",
  "Com quais fornecedores vale renegociar prazo ou preço?",
  "Onde estou com capital parado e devo reduzir compras?",
];
const SUGGESTIONS = [
  "Como está o ritmo da meta deste mês e o que fazer para bater?",
  "Quais riscos de caixa existem para os próximos dias?",
  "Quais marcas e canais estão puxando o faturamento?",
];

export function AiPanel({ compact, topic = "geral" }: { compact?: boolean; topic?: "geral" | "compras" | "comercial" }) {
  const [messages, setMessages] = React.useState<Msg[]>([]);
  const [input, setInput] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const endRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, busy]);

  async function send(text: string) {
    const content = text.trim();
    if (!content || busy) return;
    const next = [...messages, { role: "user" as const, content }];
    setMessages(next);
    setInput("");
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/ai", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ messages: next.slice(-12), topic }) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Erro ao consultar a IA.");
      setMessages([...next, { role: "assistant", content: json.text }]);
    } catch (e) {
      setError((e as Error).message);
      setMessages(messages);
      setInput(content);
    } finally { setBusy(false); }
  }

  return (
    <div className={cn("flex flex-col", compact ? "h-[calc(100dvh-73px)]" : "h-[calc(100dvh-14rem)] min-h-[420px]")}>
      <div className="flex-1 space-y-4 overflow-y-auto p-5">
        {messages.length === 0 && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-medium"><Sparkles className="size-4 text-mustard" />Pergunte sobre a operação</div>
            <p className="text-[13px] text-muted">As respostas usam apenas os indicadores reais da Central que você tem permissão para ver. Sem dados lançados, a IA dirá o que falta registrar.</p>
            <div className="grid gap-2">
              {(topic === "compras" ? COMPRAS_SUGGESTIONS : topic === "comercial" ? COMERCIAL_SUGGESTIONS : SUGGESTIONS).map((s) => (
                <button key={s} onClick={() => send(s)} className="rounded-md border border-border px-3 py-2 text-left text-[13px] hover:bg-surface-2">{s}</button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={cn("max-w-[90%] whitespace-pre-wrap rounded-lg px-3.5 py-2.5 text-sm leading-relaxed",
            m.role === "user" ? "ml-auto bg-primary text-primary-foreground" : "bg-surface-2")}>{m.content}</div>
        ))}
        {busy && <div className="w-fit animate-pulse rounded-lg bg-surface-2 px-3.5 py-2.5 text-sm text-muted">Analisando os dados…</div>}
        {error && <p role="alert" className="rounded-md border border-danger/30 bg-danger/8 px-3 py-2 text-[13px] text-danger">{error}</p>}
        <div ref={endRef} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); void send(input); }} className="flex items-end gap-2 border-t border-border p-3">
        <Textarea value={input} onChange={(e) => setInput(e.target.value)} rows={2} maxLength={4000} placeholder="Escreva sua pergunta…" className="min-h-0 resize-none"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(input); } }} aria-label="Pergunta para a IA" />
        <Button type="submit" size="icon" loading={busy} disabled={!input.trim()} aria-label="Enviar"><Send /></Button>
      </form>
    </div>
  );
}
