// Renderização segura e mínima do texto da IA (títulos, listas, negrito e etiquetas), sem HTML bruto.
import * as React from "react";
import { cn } from "@/lib/utils";

const TAG_STYLE: Record<string, string> = {
  Fato: "bg-success/12 text-success", Estimativa: "bg-info/12 text-info", "Hipótese": "bg-warning/12 text-warning", "Recomendação": "bg-accent text-accent-foreground",
};

function inline(text: string, key: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const re = /\*\*(.+?)\*\*|\[(Fato|Estimativa|Hipótese|Recomendação)\]/g;
  let last = 0, m: RegExpExecArray | null, i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1]) out.push(<strong key={`${key}-b${i++}`}>{m[1]}</strong>);
    else out.push(<span key={`${key}-t${i++}`} className={cn("mr-1 rounded px-1 py-px text-[10px] font-medium uppercase tracking-wide", TAG_STYLE[m[2]!])}>{m[2]}</span>);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function AiMarkdown({ text, className }: { text: string; className?: string }) {
  const blocks: React.ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const flush = (k: number) => {
    if (!list) return;
    const L = list.ordered ? "ol" : "ul";
    blocks.push(<L key={`l${k}`} className={cn("my-1 space-y-0.5 pl-5", list.ordered ? "list-decimal" : "list-disc")}>{list.items.map((it, j) => <li key={j}>{inline(it, `l${k}-${j}`)}</li>)}</L>);
    list = null;
  };
  text.split("\n").forEach((raw, k) => {
    const line = raw.trimEnd();
    const h = line.match(/^#{1,4}\s+(.*)$/), ul = line.match(/^\s*[-*•]\s+(.*)$/), ol = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (ul || ol) {
      const ordered = Boolean(ol);
      if (list && list.ordered !== ordered) flush(k);
      if (!list) list = { ordered, items: [] };
      list.items.push((ul ?? ol)![1]!);
      return;
    }
    flush(k);
    if (h) blocks.push(<p key={k} className="mt-2 font-semibold first:mt-0">{inline(h[1]!, `h${k}`)}</p>);
    else if (line.trim()) blocks.push(<p key={k} className="my-1">{inline(line, `p${k}`)}</p>);
  });
  flush(-1);
  return <div className={cn("text-sm leading-relaxed", className)}>{blocks}</div>;
}
