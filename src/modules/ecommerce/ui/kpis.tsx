import { formatBRL, toNumber } from "@/lib/format";

export type Dash = { faturamento: number; pedidos: number; pedidos_total: number; cancelados: number; aguardando: number; ticket_medio: number | null; sessoes: number; dias_com_trafego: number;
  conversao: number | null; carrinhos_abandonados: number; carrinhos_convertidos: number; abandono: number | null; frete_cobrado: number; frete_custo: number; pedidos_sem_custo_frete: number;
  taxas_pagamento: number; pedidos_sem_taxa: number; descontos: number; cmv: number; itens_sem_custo: number; lucro_bruto: number; margem: number | null; rentabilidade_completa: boolean;
  mais_vendidos: { chave: string; nome: string; product_id: string | null; qtd: number; receita: number }[]; por_dia: { dia: string; faturamento: number; pedidos: number }[];
  por_pagamento: { metodo: string; pedidos: number; valor: number; taxas: number | null }[] };

function Tile({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "warn" }) {
  return <div className="rounded-lg border border-border bg-surface p-3"><p className="text-[12px] text-muted">{label}</p><p className="mt-0.5 text-lg font-semibold tabular">{value}</p>
    {hint && <p className={`mt-0.5 text-[11px] ${tone === "warn" ? "text-warning" : "text-muted"}`}>{hint}</p>}</div>;
}

/** Os oito indicadores pedidos, com a origem de cada número explícita quando falta base. */
export function EcomKpis({ d }: { d: Dash }) {
  const pct = (v: number | null) => (v === null ? "—" : `${Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`);
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <Tile label="Faturamento online" value={formatBRL(d.faturamento)} hint={`Pedidos pagos/enviados · ${d.aguardando} aguardando pagamento`} />
      <Tile label="Ticket médio" value={d.ticket_medio !== null ? formatBRL(d.ticket_medio) : "—"} hint={d.descontos ? `${formatBRL(d.descontos)} em descontos` : undefined} />
      <Tile label="Pedidos" value={String(d.pedidos)} hint={`${d.pedidos_total} no total · ${d.cancelados} cancelados`} />
      <Tile label="Conversão" value={pct(d.conversao)} hint={d.sessoes ? `${d.sessoes.toLocaleString("pt-BR")} sessões em ${d.dias_com_trafego} dia(s)` : "Registre as sessões (Relatórios) — a Tray não fornece tráfego"} tone={d.sessoes ? undefined : "warn"} />
      <Tile label="Abandono de carrinho" value={pct(d.abandono)} hint={d.carrinhos_abandonados + d.carrinhos_convertidos ? `${d.carrinhos_abandonados} abandonados · ${d.carrinhos_convertidos} convertidos` : "Sincronize os carrinhos em Integrações"} tone={d.abandono === null ? "warn" : undefined} />
      <Tile label="Custo de envio" value={formatBRL(d.frete_custo)} hint={`Cobrado dos clientes: ${formatBRL(d.frete_cobrado)}${d.pedidos_sem_custo_frete ? ` · ${d.pedidos_sem_custo_frete} pedido(s) sem custo real` : ""}`} tone={d.pedidos_sem_custo_frete ? "warn" : undefined} />
      <Tile label="Rentabilidade" value={d.margem !== null ? pct(d.margem) : "—"} hint={`Lucro bruto ${formatBRL(d.lucro_bruto)} = receita − custo dos produtos − frete real − taxas${d.rentabilidade_completa ? "" : " (parcial: faltam custos)"}`} tone={d.rentabilidade_completa ? undefined : "warn"} />
      <div className="rounded-lg border border-border bg-surface p-3"><p className="text-[12px] text-muted">Mais vendidos</p>
        {d.mais_vendidos.length === 0 ? <p className="mt-1 text-[12px] text-muted">Sem vendas no período.</p> : <ol className="mt-1 grid gap-0.5 text-[12px]">{d.mais_vendidos.slice(0, 4).map((m, i) => <li key={m.chave} className="flex justify-between gap-2"><span className="truncate">{i + 1}. {m.nome}</span><span className="tabular">{m.qtd}</span></li>)}</ol>}</div>
    </div>
  );
}

/** Barras diárias de faturamento (série única, tooltip nativo). */
export function DailyBars({ rows, from, to }: { rows: Dash["por_dia"]; from: string; to: string }) {
  const days: string[] = []; for (let d = new Date(from + "T12:00:00Z"); d <= new Date(to + "T12:00:00Z") && days.length < 92; d.setUTCDate(d.getUTCDate() + 1)) days.push(d.toISOString().slice(0, 10));
  const map = new Map(rows.map((r) => [r.dia, r])), max = Math.max(1, ...rows.map((r) => toNumber(r.faturamento)));
  return (
    <div className="flex h-36 items-end gap-[2px]" role="img" aria-label="Faturamento por dia">{days.map((d) => { const r = map.get(d), v = r ? toNumber(r.faturamento) : 0; return (
      <div key={d} className="flex flex-1 flex-col items-center justify-end" title={`${d.split("-").reverse().join("/")}: ${formatBRL(v)} · ${r?.pedidos ?? 0} pedido(s)`}>
        <div className={`w-full rounded-t-[3px] ${v ? "bg-primary/80 hover:bg-primary" : "bg-surface-2"}`} style={{ height: `${v ? Math.max(3, (v / max) * 128) : 2}px` }} /></div>); })}</div>
  );
}
