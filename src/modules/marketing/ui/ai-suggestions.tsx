"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";

export function AiWeeklySuggestions({ last, canCreate }: { last: { content: string; created_at: string } | null; canCreate: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [text, setText] = React.useState<string | null>(null);
  const shown = text ?? last?.content ?? null;
  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[12px] text-muted">{text ? "Gerada agora" : last ? `Última geração: ${formatDateTime(last.created_at)}` : "Nenhuma sugestão gerada ainda."}</p>
        {canCreate && <Button size="sm" variant="outline" loading={busy} onClick={async () => {
          setBusy(true); setError(null);
          try { const r = await fetch("/api/marketing/suggestions", { method: "POST" }); const j = await r.json(); if (!r.ok) throw new Error(j.error); setText(j.text); router.refresh(); }
          catch (e) { setError((e as Error).message); } finally { setBusy(false); }
        }}><Sparkles />Gerar sugestões da semana</Button>}
      </div>
      {error && <p role="alert" className="rounded-md border border-danger/30 bg-danger/8 px-3 py-2 text-[13px] text-danger">{error}</p>}
      {shown && <div className="max-h-[420px] overflow-auto whitespace-pre-wrap rounded-md bg-surface-2 p-3 text-[13px] leading-relaxed">{shown}</div>}
    </div>
  );
}
