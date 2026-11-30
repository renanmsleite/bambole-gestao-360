"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { saveGuidelines, saveMarketingSettings } from "@/modules/marketing/actions";

type Color = { name: string; hex: string; use?: string }; type Font = { name: string; use?: string };
export interface Guidelines { tagline: string | null; positioning: string | null; tone_of_voice: string | null; audience: string | null; words_use: string | null; words_avoid: string | null;
  hashtags: string | null; legal_notes: string | null; colors: Color[]; fonts: Font[] }

export function GuidelinesForm({ g, canEdit }: { g: Guidelines | null; canEdit: boolean }) {
  const router = useRouter();
  const [colors, setColors] = React.useState<Color[]>(g?.colors ?? []);
  const [fonts, setFonts] = React.useState<Font[]>(g?.fonts ?? []);
  const [busy, setBusy] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const text = (name: keyof Guidelines, label: string, rows = 2, ph?: string) => (
    <Field label={label} htmlFor={`g-${name}`} error={errors[name]}><Textarea id={`g-${name}`} name={name} rows={rows} defaultValue={(g?.[name] as string | null) ?? ""} placeholder={ph} disabled={!canEdit} /></Field>);
  return (
    <form className="grid gap-4" onSubmit={async (e) => {
      e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
      setBusy(true); const r = await saveGuidelines({ ...f, colors: colors.filter((c) => c.name && c.hex), fonts: fonts.filter((x) => x.name) }); setBusy(false);
      if (r.ok) { toast.success(r.message); router.refresh(); } else { setErrors(r.fieldErrors ?? {}); toast.error(r.error); }
    }}>
      <Field label="Assinatura / tagline" htmlFor="g-tagline"><Input id="g-tagline" name="tagline" defaultValue={g?.tagline ?? ""} disabled={!canEdit} /></Field>
      {text("positioning", "Posicionamento", 2, "O que a Bambolê é e por que escolher a Bambolê")}
      {text("tone_of_voice", "Tom de voz", 2, "Ex.: acolhedor, alegre, próximo, sem gírias forçadas, fala com a mãe como amiga")}
      {text("audience", "Público principal", 2)}
      <div className="grid gap-4 sm:grid-cols-2">{text("words_use", "Palavras e expressões a usar")}{text("words_avoid", "Palavras e expressões a evitar")}</div>
      <Field label="Hashtags oficiais" htmlFor="g-hashtags"><Input id="g-hashtags" name="hashtags" defaultValue={g?.hashtags ?? ""} disabled={!canEdit} placeholder="#voudebambole #modainfantil" /></Field>
      {text("legal_notes", "Regras comerciais e legais da loja", 2, "Ex.: trocas em até 30 dias com etiqueta; promoções não cumulativas")}
      <div>
        <p className="mb-2 text-[13px] font-medium">Paleta de cores {errors.colors && <span className="text-danger">· {errors.colors}</span>}</p>
        <div className="grid gap-2">{colors.map((c, i) => (
          <div key={i} className="flex items-center gap-2">
            <input type="color" value={/^#[0-9a-f]{6}$/i.test(c.hex) ? c.hex : "#000000"} disabled={!canEdit} aria-label="Cor" className="h-9 w-12 rounded border border-border"
              onChange={(e) => setColors(colors.map((x, k) => (k === i ? { ...x, hex: e.target.value.toUpperCase() } : x)))} />
            <Input className="w-28" value={c.hex} disabled={!canEdit} aria-label="Hexadecimal" onChange={(e) => setColors(colors.map((x, k) => (k === i ? { ...x, hex: e.target.value } : x)))} />
            <Input className="w-40" value={c.name} placeholder="Nome" disabled={!canEdit} aria-label="Nome da cor" onChange={(e) => setColors(colors.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} />
            <Input value={c.use ?? ""} placeholder="Uso (fundo, destaque, texto)" disabled={!canEdit} aria-label="Uso da cor" onChange={(e) => setColors(colors.map((x, k) => (k === i ? { ...x, use: e.target.value } : x)))} />
            {canEdit && <Button type="button" variant="ghost" size="icon" aria-label="Remover cor" onClick={() => setColors(colors.filter((_, k) => k !== i))}><X /></Button>}
          </div>))}</div>
        {canEdit && <Button type="button" size="sm" variant="outline" className="mt-2" onClick={() => setColors([...colors, { name: "", hex: "#000000" }])}><Plus />Cor</Button>}
      </div>
      <div>
        <p className="mb-2 text-[13px] font-medium">Fontes</p>
        <div className="grid gap-2">{fonts.map((x, i) => (
          <div key={i} className="flex items-center gap-2">
            <Input className="w-56" value={x.name} placeholder="Nome da fonte" disabled={!canEdit} aria-label="Fonte" onChange={(e) => setFonts(fonts.map((y, k) => (k === i ? { ...y, name: e.target.value } : y)))} />
            <Input value={x.use ?? ""} placeholder="Uso (títulos, textos)" disabled={!canEdit} aria-label="Uso da fonte" onChange={(e) => setFonts(fonts.map((y, k) => (k === i ? { ...y, use: e.target.value } : y)))} />
            {canEdit && <Button type="button" variant="ghost" size="icon" aria-label="Remover fonte" onClick={() => setFonts(fonts.filter((_, k) => k !== i))}><X /></Button>}
          </div>))}</div>
        {canEdit && <Button type="button" size="sm" variant="outline" className="mt-2" onClick={() => setFonts([...fonts, { name: "" }])}><Plus />Fonte</Button>}
        <p className="mt-1 text-[12px] text-subtle">Envie o arquivo da fonte (.ttf, .otf, .woff) na área de arquivos com o tipo “Fonte” para usá-la na exportação de headlines.</p>
      </div>
      {canEdit && <div className="flex justify-end"><Button type="submit" loading={busy}>Salvar identidade</Button></div>}
    </form>
  );
}

export function MarketingSettings({ anniversary, minMargin, staleDays, canEdit }: { anniversary: string | null; minMargin: number; staleDays: number; canEdit: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  return (
    <form className="grid gap-3 sm:grid-cols-3 sm:items-end" onSubmit={async (e) => {
      e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
      setBusy(true); const r = await saveMarketingSettings({ store_anniversary: f.store_anniversary ?? "", min_margin: f.min_margin ?? "", stale_days: f.stale_days ?? "" }); setBusy(false);
      if (r.ok) { toast.success(r.message); router.refresh(); } else { setErrors(r.fieldErrors ?? {}); toast.error(r.error); }
    }}>
      <Field label="Data de fundação da loja" htmlFor="ms-a" hint="Entra no calendário como Aniversário da Bambolê."><Input id="ms-a" name="store_anniversary" type="date" defaultValue={anniversary ?? ""} disabled={!canEdit} /></Field>
      <Field label="Margem mínima em promoções (%)" htmlFor="ms-m" error={errors.min_margin} hint="Define o desconto máximo sugerido."><Input id="ms-m" name="min_margin" inputMode="decimal" defaultValue={String(minMargin).replace(".", ",")} disabled={!canEdit} /></Field>
      <Field label="Estoque parado após (dias sem venda)" htmlFor="ms-d" error={errors.stale_days}><Input id="ms-d" name="stale_days" inputMode="numeric" defaultValue={String(staleDays)} disabled={!canEdit} /></Field>
      {canEdit && <div className="sm:col-span-3 flex justify-end"><Button type="submit" size="sm" loading={busy}>Salvar parâmetros</Button></div>}
    </form>
  );
}
