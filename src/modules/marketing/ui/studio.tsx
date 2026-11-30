"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Save, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CREATIVE_FORMATS, PIECE_KINDS, STYLES, type PieceKind } from "@/lib/marketing/formats";
import { saveMk } from "@/modules/marketing/actions";
import { StructuredView } from "./structured-view";

type Opt = { id: string; name: string };
const TONES = ["Acolhedor e próximo", "Alegre e leve", "Sofisticado", "Direto e objetivo", "Divertido", "Inspirador"];
const DURATIONS = ["15 segundos", "30 segundos", "45 segundos", "60 segundos", "90 segundos"];

export function Studio({ kinds, campaigns, brands, products, presetCampaign, presetKind, canCreate }: {
  kinds: PieceKind[]; campaigns: Opt[]; brands: Opt[]; products: (Opt & { sku: string | null })[]; presetCampaign?: string; presetKind?: string; canCreate: boolean;
}) {
  const router = useRouter();
  const [kind, setKind] = React.useState<PieceKind>(kinds.includes(presetKind as PieceKind) ? (presetKind as PieceKind) : kinds[0]!);
  const [busy, setBusy] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [text, setText] = React.useState("");
  const [structured, setStructured] = React.useState<Record<string, unknown> | null>(null);
  const [source, setSource] = React.useState<"ia" | "manual">("manual");
  const [title, setTitle] = React.useState("");
  const [images, setImages] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const form = React.useRef<HTMLFormElement>(null);
  const isVideo = ["roteiro_reels", "roteiro_influenciadora", "roteiro_institucional", "storyboard"].includes(kind);
  const params = () => Object.fromEntries(new FormData(form.current!)) as Record<string, string>;

  async function generate() {
    const p = params();
    setBusy(true); setError(null);
    try {
      const res = await fetch("/api/marketing/generate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...p, kind, use_images: images }) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Falha ao gerar.");
      setText(json.text); setStructured(json.structured ?? null); setSource("ia");
      if (!title) setTitle(`${PIECE_KINDS[kind].label}${p.objective ? ` · ${p.objective.slice(0, 60)}` : ""}`);
      if (json.references) toast.message(`${json.references} imagem(ns) da biblioteca usada(s) como referência.`);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function save() {
    const p = params();
    setSaving(true);
    const r = await saveMk("creative_pieces", { kind, title: title || PIECE_KINDS[kind].label, content: text, structured, source, params: p,
      campaign_id: p.campaign_id ?? "", product_id: p.product_id ?? "", brand_id: p.brand_id ?? "", format: p.format ?? "" });
    setSaving(false);
    if (r.ok) { toast.success("Salvo como rascunho. Envie para aprovação quando estiver pronto."); setText(""); setStructured(null); setTitle(""); router.refresh(); } else toast.error(r.error);
  }

  return (
    <div className="grid gap-3 lg:grid-cols-[360px_1fr]">
      <Card>
        <CardHeader><div><CardTitle>Briefing</CardTitle><CardDescription>A IA usa a identidade visual, a biblioteca, o produto, o estoque e só condições comerciais vigentes.</CardDescription></div></CardHeader>
        <CardContent className="pt-2">
          <form ref={form} className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void generate(); }}>
            <Field label="O que criar" htmlFor="st-kind"><NativeSelect id="st-kind" value={kind} onChange={(e) => setKind(e.target.value as PieceKind)}>{kinds.map((k) => <option key={k} value={k}>{PIECE_KINDS[k].label}</option>)}</NativeSelect></Field>
            <Field label="Objetivo" htmlFor="st-obj"><Input id="st-obj" name="objective" placeholder="Vender looks de Natal / atrair novas mães" /></Field>
            <Field label="Público" htmlFor="st-aud"><Input id="st-aud" name="audience" placeholder="Mães de bebês de 0 a 2 anos" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Tom" htmlFor="st-tone"><NativeSelect id="st-tone" name="tone" defaultValue=""><option value="">Da identidade</option>{TONES.map((t) => <option key={t}>{t}</option>)}</NativeSelect></Field>
              <Field label="Estilo" htmlFor="st-style"><NativeSelect id="st-style" name="style" defaultValue="conversao">{Object.entries(STYLES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect></Field>
            </div>
            {isVideo && <Field label="Duração" htmlFor="st-dur"><NativeSelect id="st-dur" name="duration" defaultValue="30 segundos">{DURATIONS.map((d) => <option key={d}>{d}</option>)}</NativeSelect></Field>}
            <Field label="Formato" htmlFor="st-fmt"><NativeSelect id="st-fmt" name="format" defaultValue={kind === "descricao_produto" ? "ecommerce" : isVideo ? "reels" : ""}><option value="">—</option>
              {Object.entries(CREATIVE_FORMATS).map(([k, v]) => <option key={k} value={k}>{v.label} · {v.size}</option>)}</NativeSelect></Field>
            <Field label="Chamada para ação" htmlFor="st-cta"><Input id="st-cta" name="cta" placeholder="Chame no WhatsApp / Entre no Grupo VIP" /></Field>
            <Field label="Campanha" htmlFor="st-camp"><NativeSelect id="st-camp" name="campaign_id" defaultValue={presetCampaign ?? ""}><option value="">—</option>{campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</NativeSelect></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Marca" htmlFor="st-brand"><NativeSelect id="st-brand" name="brand_id" defaultValue=""><option value="">—</option>{brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</NativeSelect></Field>
              <Field label="Produto" htmlFor="st-prod" hint={products.length === 0 ? "Nenhum produto cadastrado" : undefined}><NativeSelect id="st-prod" name="product_id" defaultValue=""><option value="">—</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name}{p.sku ? ` · ${p.sku}` : ""}</option>)}</NativeSelect></Field>
            </div>
            <Field label="Observações" htmlFor="st-brief"><Textarea id="st-brief" name="brief" rows={3} placeholder="Detalhes, referências, o que evitar…" /></Field>
            {["briefing_arte", "storyboard", "campanha_completa", "carrossel"].includes(kind) && (
              <label className="flex items-center gap-2 text-[13px]"><Switch checked={images} onCheckedChange={setImages} aria-label="Usar imagens da biblioteca" />Enviar logo e referências da biblioteca para a IA</label>)}
            {canCreate && <Button type="submit" loading={busy}><Sparkles />Gerar com IA</Button>}
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><div><CardTitle>Resultado</CardTitle><CardDescription>Revise e edite. Tudo é salvo como rascunho e só vai ao ar depois de aprovado.</CardDescription></div></CardHeader>
        <CardContent className="grid gap-3 pt-2">
          {error && <p role="alert" className="rounded-md border border-danger/30 bg-danger/8 px-3 py-2 text-[13px] text-danger">{error}</p>}
          <Field label="Título da peça" htmlFor="st-title"><Input id="st-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={PIECE_KINDS[kind].label} /></Field>
          {structured && <StructuredView kind={kind} data={structured} />}
          <Textarea rows={structured ? 6 : 16} value={text} onChange={(e) => { setText(e.target.value); if (source === "ia" && !structured) setSource("ia"); }} placeholder="Gere com a IA ou escreva aqui manualmente." aria-label="Conteúdo da peça" />
          {canCreate && <div className="flex justify-end"><Button onClick={save} loading={saving} disabled={text.trim().length < 2}><Save />Salvar rascunho</Button></div>}
        </CardContent>
      </Card>
    </div>
  );
}
