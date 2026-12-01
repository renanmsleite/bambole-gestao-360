"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Sparkles, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/ui/confirm";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { ActionResult } from "@/lib/actions";
import { FACT_LABEL } from "@/lib/ecommerce/content";
import * as A from "@/modules/ecommerce/actions";
import { EcomFormButton, type EcomField } from "@/modules/ecommerce/ui/form";

function useRun() {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const run = async <T,>(p: () => Promise<ActionResult<T>>) => {
    setBusy(true); const r = await p(); setBusy(false);
    if (r.ok) { if (r.message) toast.success(r.message); router.refresh(); } else toast.error(r.error);
    return r;
  };
  return { run, busy };
}

const SIMPLE = { listingsByModel: A.createListingsByModel, siteCategories: A.createSiteCategories, disconnect: A.disconnectStore } as const;
export function SimpleAction({ action, label, variant = "outline", confirm }: { action: keyof typeof SIMPLE; label: string; variant?: "outline" | "default" | "ghost"; confirm?: string }) {
  const { run, busy } = useRun();
  if (confirm) return <ConfirmAction title={label} description={confirm} confirmLabel="Confirmar" trigger={<Button size="sm" variant={variant}>{label}</Button>} onConfirm={async () => { await run(SIMPLE[action]); }} />;
  return <Button size="sm" variant={variant} loading={busy} onClick={() => run(SIMPLE[action])}>{label}</Button>;
}

export function SyncButton({ kind, label, disabled }: { kind: "pedidos" | "estoque" | "catalogo" | "categorias" | "cupons" | "carrinhos"; label: string; disabled?: boolean }) {
  const { run, busy } = useRun();
  return <Button size="sm" variant="outline" loading={busy} disabled={disabled} onClick={() => run(() => A.runSync(kind))}>{label}</Button>;
}

const DELETE = { listing: A.deleteListing, category: A.deleteCategory, coupon: A.deleteCoupon } as const;
export function DeleteButton({ kind, id, what }: { kind: keyof typeof DELETE; id: string; what: string }) {
  const { run } = useRun();
  return <ConfirmAction danger title={`Excluir ${what}?`} description="Esta ação não pode ser desfeita." confirmLabel="Excluir"
    trigger={<Button size="sm" variant="ghost" aria-label="Excluir"><Trash2 className="size-4" /></Button>} onConfirm={async () => { await run(() => DELETE[kind](id)); }} />;
}

const BY_ID = { publishListing: A.publishListingAction, publishCoupon: A.publishCouponAction, pushTracking: A.pushTrackingAction, cartContacted: A.markCartContacted, removeVariant: A.removeVariant } as const;
export function IdAction({ action, id, label, variant = "outline" }: { action: keyof typeof BY_ID; id: string; label: string; variant?: "outline" | "default" | "ghost" }) {
  const { run, busy } = useRun();
  return <Button size="sm" variant={variant} loading={busy} onClick={() => run(() => BY_ID[action](id))}>{label}</Button>;
}

export function TrayVariantInput({ productId, value }: { productId: string; value: string | null }) {
  const { run, busy } = useRun();
  const [v, setV] = React.useState(value ?? "");
  return <Input value={v} disabled={busy} onChange={(e) => setV(e.target.value)} onBlur={() => { if (v !== (value ?? "")) void run(() => A.setTrayVariant(productId, v)); }}
    placeholder="cód. variação Tray" aria-label="Código da variação na Tray" className="h-7 w-32 text-[12px]" />;
}

/** Escolha de produtos do estoque para criar um anúncio ou vincular a um existente. */
export function ProductPicker({ products, listingId, label }: { products: { id: string; name: string; sku: string | null; model_code: string | null }[]; listingId?: string; label: string }) {
  const { run, busy } = useRun();
  const router = useRouter();
  const [open, setOpen] = React.useState(false), [q, setQ] = React.useState(""), [sel, setSel] = React.useState<string[]>([]);
  const list = products.filter((p) => !q || `${p.name} ${p.sku ?? ""} ${p.model_code ?? ""}`.toLowerCase().includes(q.toLowerCase())).slice(0, 200);
  return (<>
    <Button size="sm" variant={listingId ? "outline" : "default"} onClick={() => setOpen(true)}>{label}</Button>
    <Dialog open={open} onOpenChange={setOpen}>{open && <DialogContent title={label} description="Variações do mesmo modelo (cor e tamanho) formam um anúncio. Só aparecem produtos ainda sem anúncio.">
      <div className="grid gap-3 p-5">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nome, SKU ou modelo" aria-label="Buscar" />
        <div className="max-h-80 overflow-y-auto rounded-md border border-border">{list.length === 0 ? <p className="p-3 text-[13px] text-muted">Nenhum produto disponível.</p> : list.map((p) => (
          <label key={p.id} className="flex items-center gap-2 border-b border-border px-3 py-1.5 text-[13px] last:border-0">
            <input type="checkbox" checked={sel.includes(p.id)} onChange={(e) => setSel(e.target.checked ? [...sel, p.id] : sel.filter((x) => x !== p.id))} />
            <span className="flex-1">{p.name}</span><span className="text-[11px] text-muted">{[p.sku, p.model_code && `modelo ${p.model_code}`].filter(Boolean).join(" · ")}</span></label>))}</div>
        <div className="flex items-center justify-between"><span className="text-[12px] text-muted">{sel.length} selecionado(s)</span>
          <Button loading={busy} disabled={!sel.length} onClick={async () => {
            const r = await run(() => (listingId ? A.addVariants(listingId, sel) : A.createListing(sel)) as Promise<ActionResult<{ id: string }>>);
            if (r.ok) { setOpen(false); setSel([]); if (!listingId && r.data?.id) router.push(`/ecommerce/produtos/${r.data.id}`); }
          }}>{listingId ? "Vincular" : "Criar anúncio"}</Button></div>
      </div></DialogContent>}</Dialog>
  </>);
}

type Sug = { id: string; source: string; content: { nome: string; descricao: string; titulo_seo: string; meta_description: string; caracteristicas: { label: string; value: string; fonte: string }[]; relacionados: string[] };
  warnings: string[]; facts: Record<string, string>; created_at?: string };
const FIELDS: [keyof Sug["content"], string][] = [["nome", "Nome"], ["descricao", "Descrição"], ["titulo_seo", "Título SEO"], ["meta_description", "Meta description"], ["caracteristicas", "Características"], ["relacionados", "Relacionados"]];

/** Gera e revisa sugestões. Nada é gravado no anúncio sem a escolha explícita dos campos. */
export function AiAssistant({ listingId, pending, titles }: { listingId: string; pending: Sug | null; titles: Record<string, string> }) {
  const router = useRouter();
  const { run, busy } = useRun();
  const [gen, setGen] = React.useState(false);
  const [sug, setSug] = React.useState<Sug | null>(pending);
  const [pick, setPick] = React.useState<string[]>(FIELDS.map(([k]) => k));
  const generate = async () => {
    setGen(true);
    const r = await fetch("/api/ecommerce/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: listingId }) });
    const j = await r.json().catch(() => ({}));
    setGen(false);
    if (!r.ok) { toast.error(j.error ?? "Falha ao gerar."); return; }
    setSug(j as Sug); setPick(FIELDS.map(([k]) => k)); router.refresh();
  };
  const show = (k: keyof Sug["content"]) => {
    const v = sug!.content[k];
    if (k === "caracteristicas") return (v as Sug["content"]["caracteristicas"]).length ? (v as Sug["content"]["caracteristicas"]).map((c) => `${c.label}: ${c.value}`).join(" · ") : "—";
    if (k === "relacionados") return (v as string[]).length ? (v as string[]).map((id) => titles[id] ?? id).join(", ") : "—";
    return String(v || "—");
  };
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" loading={gen} onClick={generate}><Sparkles className="size-4" /> {sug ? "Gerar novamente" : "Gerar sugestões"}</Button>
        <span className="text-[12px] text-muted">Usa só o que está cadastrado no estoque (nome, marca, categoria, cores, tamanhos, descrição). Composição, tecido e medidas só aparecem se estiverem cadastrados.</span>
      </div>
      {sug && <div className="grid gap-2 rounded-md border border-border p-3 text-[13px]">
        <div className="flex items-center justify-between"><Badge variant={sug.source === "ia" ? "info" : "outline"}>{sug.source === "ia" ? "Gerado com IA" : "Gerado por regras (sem chave de IA)"}</Badge>
          <details className="text-[12px]"><summary className="cursor-pointer text-muted">Fatos usados</summary>
            <ul className="mt-1">{Object.entries(sug.facts).map(([k, v]) => <li key={k}><b>{FACT_LABEL[k] ?? k}:</b> {v}</li>)}</ul></details></div>
        {sug.warnings.length > 0 && <ul className="rounded bg-warning/10 px-3 py-2 text-[12px] text-warning">{sug.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>}
        {FIELDS.map(([k, l]) => (
          <label key={k} className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={pick.includes(k)} onChange={(e) => setPick(e.target.checked ? [...pick, k] : pick.filter((x) => x !== k))} />
            <span><b>{l}:</b> <span className="whitespace-pre-line">{show(k)}</span>{(k === "titulo_seo" || k === "meta_description") && <span className="text-[11px] text-muted"> ({String(sug.content[k]).length} caracteres)</span>}</span></label>))}
        <div className="flex gap-2">
          <Button size="sm" loading={busy} disabled={!pick.length} onClick={async () => { const r = await run(() => A.applySuggestion(sug.id, pick as never)); if (r.ok) setSug(null); }}>Aplicar campos marcados</Button>
          <Button size="sm" variant="ghost" onClick={async () => { await run(() => A.discardSuggestion(sug.id)); setSug(null); }}>Descartar</Button></div>
      </div>}
    </div>
  );
}

/** Formulário de configurações montado no cliente (recebe só dados simples do servidor). */
export function SettingsButton({ units, row }: { units: { id: string; name: string }[]; row: Record<string, unknown> | null }) {
  const fields: EcomField[] = [
    { name: "store_url", label: "Endereço da loja" },
    { name: "stock_unit_id", label: "Unidade de estoque da loja virtual", type: "select", allowEmpty: true, options: units.map((u) => [u.id, u.name]), hint: "Pedidos pagos baixam o estoque desta unidade e o saldo dela é publicado na Tray." },
    { name: "stock_reserve", label: "Reserva de segurança (unidades)", type: "number", hint: "Publica saldo menos a reserva, para não vender o que a loja física pode vender antes." },
    { name: "cart_abandon_hours", label: "Carrinho abandonado após (horas)", type: "number" }, { name: "auto_stock_push", label: "Enviar estoque automaticamente (cron diário)", type: "checkbox" },
    { name: "payment_fees", label: "Taxas por forma de pagamento (uma por linha: Nome = %)", type: "textarea", rows: 4, hint: "Use o nome exato que aparece nos pedidos (ex.: Pix = 0,99)." },
    { name: "paid_statuses", label: "Status considerados pagos", type: "textarea", rows: 4 }, { name: "shipped_statuses", label: "Status considerados enviados", type: "textarea", rows: 3 },
    { name: "canceled_statuses", label: "Status de cancelamento", type: "textarea", rows: 2 },
  ];
  const defaults = { stock_reserve: 0, cart_abandon_hours: 24, paid_statuses: "A ENVIAR\nENVIADO\nFINALIZADO\nENTREGUE\nPEDIDO PAGO", shipped_statuses: "ENVIADO\nFINALIZADO\nENTREGUE", canceled_statuses: "CANCELADO\nPEDIDO CANCELADO", store_url: "https://www.voudebambole.com.br" };
  return <EcomFormButton action="settings" title="Configurações da loja virtual" row={row as (Record<string, unknown> & { id: string }) | null} defaults={defaults} fields={fields} trigger={<Button size="sm" variant="outline">Editar</Button>} />;
}
