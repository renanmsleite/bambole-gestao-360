import type { PieceKind } from "@/lib/marketing/formats";

type Scene = { numero?: number; duracao_s?: number; enquadramento?: string; acao?: string; texto_tela?: string; audio?: string };
type Card = { numero?: number; titulo?: string; texto?: string; visual?: string };

/** Mostra storyboard (cenas) e carrossel (cartelas) gerados em JSON. */
export function StructuredView({ kind, data }: { kind: PieceKind; data: Record<string, unknown> }) {
  if (kind === "storyboard" && Array.isArray(data.cenas)) {
    const cenas = data.cenas as Scene[];
    return (
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-[13px]">
          <thead className="bg-surface-2/60 text-left text-[12px] text-muted"><tr><th className="px-2 py-2">#</th><th className="px-2 py-2">Tempo</th><th className="px-2 py-2">Enquadramento</th><th className="px-2 py-2">Ação</th><th className="px-2 py-2">Texto na tela</th><th className="px-2 py-2">Áudio</th></tr></thead>
          <tbody className="divide-y divide-border">{cenas.map((c, i) => (
            <tr key={i} className="align-top"><td className="px-2 py-2 tabular">{c.numero ?? i + 1}</td><td className="px-2 py-2 tabular">{c.duracao_s ?? "—"}s</td><td className="px-2 py-2">{c.enquadramento}</td>
              <td className="px-2 py-2">{c.acao}</td><td className="px-2 py-2 font-medium">{c.texto_tela}</td><td className="px-2 py-2 text-muted">{c.audio}</td></tr>))}</tbody>
        </table>
        {typeof data.duracao_total_s === "number" && <p className="px-3 py-2 text-[12px] text-muted">Duração total: {data.duracao_total_s}s</p>}
      </div>
    );
  }
  if (kind === "carrossel" && Array.isArray(data.cartelas)) {
    return (
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {(data.cartelas as Card[]).map((c, i) => (
          <div key={i} className="rounded-lg border border-border p-3 text-[13px]"><p className="text-[11px] text-muted">Cartela {c.numero ?? i + 1} · 1080×1350</p>
            <p className="mt-1 font-semibold">{c.titulo}</p><p className="mt-1">{c.texto}</p>{c.visual && <p className="mt-2 text-[12px] text-muted">Visual: {c.visual}</p>}</div>
        ))}
        {typeof data.legenda === "string" && <div className="rounded-lg border border-dashed border-border p-3 text-[13px] sm:col-span-full"><p className="text-[11px] text-muted">Legenda</p><p className="whitespace-pre-wrap">{data.legenda}</p></div>}
      </div>
    );
  }
  return null;
}
