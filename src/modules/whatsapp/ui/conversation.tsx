"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Send, MessageCircle, Sparkles, StickyNote, Inbox as InboxIcon, Package, Check, CheckCheck, AlertTriangle, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { formatBRL, formatDateTime } from "@/lib/format";
import { waLink } from "@/lib/crm";
import { renderTemplate, serviceWindow, templateVars } from "@/lib/whatsapp";
import { addMessage, addNote, searchProducts, updateConversation } from "@/modules/whatsapp/actions";

type Msg = { id: string; type: "msg" | "note"; direction?: "in" | "out"; source?: string; body: string | null; status?: string; at: string; error?: string | null; kind?: string; author?: string };
type Tpl = { id: string; name: string; category: string; body: string; status: string };
type QR = { id: string; shortcut: string; title: string; body: string };
type Prod = { id: string; name: string; size: string | null; color: string | null; price: number | null; available: number };

const STATUS_ICON: Record<string, React.ReactNode> = { enviada: <Check className="inline size-3" />, entregue: <CheckCheck className="inline size-3" />, lida: <CheckCheck className="inline size-3 text-info" />, falhou: <AlertTriangle className="inline size-3 text-danger" /> };

export function Conversation({ conv, timeline, templates, quick, suggested, apiReady, aiEnabled, canSend, consent, productIds }: {
  conv: { id: string; phone: string | null; name: string; last_inbound_at: string | null }; timeline: Msg[]; templates: Tpl[]; quick: QR[]; suggested: Prod[];
  apiReady: boolean; aiEnabled: boolean; canSend: boolean; consent: boolean | null; productIds: string[];
}) {
  const router = useRouter();
  const [text, setText] = React.useState("");
  const [mode, setMode] = React.useState<"responder" | "cliente" | "nota">("responder");
  const [tpl, setTpl] = React.useState<string>("");
  const [vars, setVars] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [sugs, setSugs] = React.useState<string[]>([]);
  const [prodQ, setProdQ] = React.useState("");
  const [prods, setProds] = React.useState<Prod[]>(suggested);
  const [opened, setOpened] = React.useState(false);
  const [clientAt, setClientAt] = React.useState("");
  const end = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [timeline.length]);
  const w = serviceWindow(conv.last_inbound_at);
  const t = templates.find((x) => x.id === tpl);
  const finalText = t ? renderTemplate(t.body, vars) : text;
  const link = waLink(conv.phone, finalText);
  const after = (ok: boolean) => { if (ok) { setText(""); setTpl(""); setVars([]); setSugs([]); setOpened(false); setClientAt(""); router.refresh(); } };

  const onChange = (v: string) => {
    const m = /^\/([a-z0-9_-]{2,30})\s$/.exec(v);
    const q = m ? quick.find((x) => x.shortcut === `/${m[1]}`) : null;
    setText(q ? q.body : v);
  };
  const sendApi = async () => {
    setBusy(true);
    const r = await fetch("/api/whatsapp/send", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify(t ? { conversation_id: conv.id, template_id: t.id, params: vars } : { conversation_id: conv.id, text }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok) { toast.success("Mensagem enviada pela API oficial."); after(true); } else toast.error(j.error ?? "Falha no envio.");
  };
  const register = async (direction: "in" | "out") => {
    setBusy(true);
    const r = await addMessage(conv.id, { direction, body: finalText, sent_at: direction === "in" && clientAt ? new Date(clientAt).toISOString() : undefined });
    setBusy(false);
    if (r.ok) { toast.success(r.message); after(true); } else toast.error(r.error);
  };
  const addProduct = async (p: Prod) => {
    setText((x) => `${x}${x && !x.endsWith("\n") ? "\n" : ""}• ${p.name}${p.size ? ` (tam. ${p.size})` : ""}${p.price !== null ? ` — ${formatBRL(p.price)}` : ""}`);
    if (!productIds.includes(p.id)) await updateConversation(conv.id, { product_ids: [...productIds, p.id] });
  };

  return (
    <div className="flex min-h-[70vh] flex-col rounded-lg border border-border bg-surface">
      <div className="flex-1 space-y-2 overflow-y-auto p-3" style={{ maxHeight: "55vh" }}>
        {timeline.length === 0 && <p className="py-10 text-center text-[13px] text-muted">Nenhuma mensagem registrada.{apiReady ? "" : " Registre abaixo o que o cliente escreveu e o que foi respondido."}</p>}
        {timeline.map((m) => m.type === "note" ? (
          <div key={m.id} className="mx-auto max-w-[85%] rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-[13px]"><span className="text-[11px] font-medium text-warning">Nota interna · {m.author} · {formatDateTime(m.at)}</span>
            <p className="whitespace-pre-wrap">{m.body}</p></div>
        ) : (
          <div key={m.id} className={`flex ${m.direction === "out" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[80%] rounded-lg px-3 py-2 text-[13px] ${m.direction === "out" ? "bg-primary/10" : "bg-surface-2"}`}>
              <p className="whitespace-pre-wrap">{m.body ?? `[${m.kind}]`}</p>
              <p className="mt-1 text-right text-[10px] text-muted">{formatDateTime(m.at)} · {m.source === "api" ? "API" : "registro manual"}{m.direction === "out" && m.status && STATUS_ICON[m.status] ? <> · {STATUS_ICON[m.status]} {m.status}</> : null}</p>
              {m.error && <p className="text-[11px] text-danger">{m.error}</p>}
            </div>
          </div>))}
        <div ref={end} />
      </div>

      <div className="border-t border-border p-3">
        <div className="mb-2 flex flex-wrap items-center gap-1 text-[12px]">
          {([["responder", "Responder"], ["cliente", "Registrar mensagem do cliente"], ["nota", "Nota interna"]] as const).map(([k, l]) =>
            <button key={k} onClick={() => setMode(k)} className={`rounded-full border px-3 py-1 ${mode === k ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{l}</button>)}
          <span className={`ml-auto ${w.open ? "text-success" : "text-warning"}`}>{w.open ? `Janela de 24h aberta: ${Math.floor(w.minutesLeft / 60)}h${String(w.minutesLeft % 60).padStart(2, "0")} restantes` : conv.last_inbound_at ? "Janela de 24h fechada: pela API, só template aprovado" : "Cliente ainda não escreveu: pela API, só template aprovado"}</span>
        </div>

        {mode === "responder" && <div className="mb-2 flex flex-wrap gap-2">
          {quick.length > 0 && <NativeSelect aria-label="Resposta rápida" className="h-8 w-52" value="" onChange={(e) => { const q = quick.find((x) => x.id === e.target.value); if (q) { setTpl(""); setText(q.body); } }}>
            <option value="">Respostas rápidas…</option>{quick.map((q) => <option key={q.id} value={q.id}>{q.shortcut} · {q.title}</option>)}</NativeSelect>}
          {templates.length > 0 && <NativeSelect aria-label="Template" className="h-8 w-56" value={tpl} onChange={(e) => { setTpl(e.target.value); const x = templates.find((y) => y.id === e.target.value); setVars(Array(x ? templateVars(x.body) : 0).fill("")); }}>
            <option value="">Template aprovado…</option>{templates.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.category === "marketing" ? "marketing" : "utilidade"})</option>)}</NativeSelect>}
          {aiEnabled && <Button size="sm" variant="outline" loading={busy && !sugs.length} onClick={async () => {
            setBusy(true); const r = await fetch("/api/whatsapp/suggest", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ conversation_id: conv.id }) });
            const j = await r.json().catch(() => ({})); setBusy(false); if (r.ok) setSugs(j.sugestoes); else toast.error(j.error ?? "A IA não respondeu.");
          }}><Sparkles />Sugerir respostas</Button>}
        </div>}
        {sugs.length > 0 && <div className="mb-2 grid gap-1">{sugs.map((x, i) => <button key={i} onClick={() => { setTpl(""); setText(x); setSugs([]); }} className="rounded-md border border-border bg-surface-2 px-3 py-2 text-left text-[12px] hover:border-primary">{x}</button>)}</div>}
        {t && <div className="mb-2 rounded-md border border-border bg-surface-2 p-2 text-[12px]"><p className="mb-1 font-medium">{t.name}</p><p className="whitespace-pre-wrap text-muted">{t.body}</p>
          {vars.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{vars.map((v, i) => <Input key={i} aria-label={`Variável ${i + 1}`} className="h-8 w-40" placeholder={`{{${i + 1}}}`} value={v} onChange={(e) => setVars(vars.map((x, j) => (j === i ? e.target.value : x)))} />)}</div>}
          {t.category === "marketing" && consent !== true && <p className="mt-1 text-danger">Template de marketing: o cliente não tem consentimento registrado para WhatsApp.</p>}</div>}

        {!t && <Textarea aria-label="Mensagem" rows={3} value={text} onChange={(e) => onChange(e.target.value)} placeholder={mode === "nota" ? "Visível só para a equipe" : mode === "cliente" ? "Cole aqui o que o cliente escreveu" : "Digite / e o atalho de uma resposta rápida, seguido de espaço"} />}
        {mode === "cliente" && <div className="mt-2 flex items-end gap-2"><Field label="Quando o cliente enviou (opcional)" htmlFor="wa-at"><Input id="wa-at" type="datetime-local" className="h-8" value={clientAt} onChange={(e) => setClientAt(e.target.value)} /></Field>
          <Button size="sm" loading={busy} disabled={!text.trim()} onClick={() => register("in")}><InboxIcon />Registrar mensagem do cliente</Button></div>}
        {mode === "nota" && <div className="mt-2 flex justify-end"><Button size="sm" loading={busy} disabled={!text.trim()} onClick={async () => { setBusy(true); const r = await addNote(conv.id, text); setBusy(false); if (r.ok) { toast.success(r.message); after(true); } else toast.error(r.error); }}><StickyNote />Salvar nota</Button></div>}
        {mode === "responder" && canSend && <div className="mt-2 flex flex-wrap items-center gap-2">
          {apiReady && <Button size="sm" loading={busy} disabled={!finalText.trim()} onClick={sendApi}><Send />Enviar pela API</Button>}
          {link ? <a href={link} target="_blank" rel="noopener noreferrer" onClick={() => setOpened(true)} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-3 text-[13px] hover:bg-surface-2"><MessageCircle className="size-4" />Abrir no WhatsApp</a>
            : <span className="text-[12px] text-muted">Sem telefone para abrir no WhatsApp.</span>}
          <Button size="sm" variant={opened ? "default" : "outline"} loading={busy} disabled={!finalText.trim()} onClick={() => register("out")}><FileText />Registrar como enviada</Button>
          <span className="text-[11px] text-muted">{apiReady ? "Pela API, o banco confere janela, template e consentimento antes de enviar." : "Modo manual: abra no seu WhatsApp, envie e registre aqui."}</span>
        </div>}

        {mode === "responder" && <details className="mt-3"><summary className="cursor-pointer text-[12px] text-muted"><Package className="mr-1 inline size-3" />Produtos disponíveis para sugerir</summary>
          <form className="mt-2 flex gap-2" onSubmit={async (e) => { e.preventDefault(); setProds(await searchProducts(prodQ)); }}><Input aria-label="Buscar produto" className="h-8" placeholder="Nome ou SKU" value={prodQ} onChange={(e) => setProdQ(e.target.value)} /><Button size="sm" variant="outline" type="submit">Buscar</Button></form>
          <ul className="mt-2 max-h-48 divide-y divide-border overflow-y-auto">{prods.length === 0 ? <li className="py-2 text-[12px] text-muted">Nenhum produto com estoque disponível encontrado.</li> : prods.map((p) =>
            <li key={p.id} className="flex items-center justify-between py-1.5 text-[12px]"><span>{p.name}{p.size ? ` · tam. ${p.size}` : ""}{p.color ? ` · ${p.color}` : ""} <span className="text-muted">({p.available} disp.)</span></span>
              <span className="flex items-center gap-2">{p.price !== null && formatBRL(p.price)}<Button size="sm" variant="ghost" onClick={() => addProduct(p)}>Inserir</Button></span></li>)}</ul></details>}
      </div>
    </div>
  );
}

export function StageBadge({ stage, label }: { stage: string; label: string }) {
  return <Badge variant={stage === "venda_concluida" || stage === "pos_venda" ? "success" : stage === "venda_perdida" ? "danger" : "outline"}>{label}</Badge>;
}
