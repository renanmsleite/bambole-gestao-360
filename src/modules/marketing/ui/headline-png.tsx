"use client";
import * as React from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { attachmentSignedUrl } from "@/modules/shared/attachments";

export interface BrandFont { name: string; path?: string }

/**
 * Exporta a headline como PNG com fundo transparente, desenhando o texto com a fonte e a cor da marca.
 * É renderização de texto no navegador (não é geração de imagem por IA).
 */
export function HeadlinePng({ lines, colors, fonts }: { lines: string[]; colors: { name: string; hex: string }[]; fonts: BrandFont[] }) {
  const [text, setText] = React.useState(lines[0] ?? "");
  const [color, setColor] = React.useState(colors[0]?.hex ?? "#FFFFFF");
  const [stroke, setStroke] = React.useState(colors[1]?.hex ?? "");
  const [font, setFont] = React.useState(fonts[0]?.name ?? "Geist");
  const [size, setSize] = React.useState("96");
  const [canvasSize, setCanvasSize] = React.useState<"story" | "tight">("story");
  const [busy, setBusy] = React.useState(false);
  const preview = React.useRef<HTMLCanvasElement>(null);

  const draw = React.useCallback(async (target: HTMLCanvasElement, scale = 1) => {
    const f = fonts.find((x) => x.name === font);
    if (f?.path && !document.fonts.check(`16px "${f.name}"`)) {
      const url = await attachmentSignedUrl(f.path);
      if (url) { try { const face = new FontFace(f.name, `url(${url})`); await face.load(); document.fonts.add(face); } catch { /* usa fonte padrão */ } }
    }
    const px = Math.max(24, Math.min(240, Number(size) || 96));
    const W = 1080, maxW = W - 160;
    const ctx0 = target.getContext("2d")!;
    ctx0.font = `700 ${px}px "${font}", sans-serif`;
    const words = text.trim().split(/\s+/); const rows: string[] = []; let cur = "";
    for (const w of words) { const t = cur ? `${cur} ${w}` : w; if (ctx0.measureText(t).width > maxW && cur) { rows.push(cur); cur = w; } else cur = t; }
    if (cur) rows.push(cur);
    const lineH = px * 1.15, blockH = rows.length * lineH;
    const H = canvasSize === "story" ? 1920 : Math.ceil(blockH + px * 0.8);
    target.width = W * scale; target.height = H * scale;
    const ctx = target.getContext("2d")!;
    ctx.scale(scale, scale); ctx.clearRect(0, 0, W, H);
    ctx.font = `700 ${px}px "${font}", sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const y0 = (H - blockH) / 2 + lineH / 2;
    rows.forEach((r, i) => {
      if (stroke) { ctx.lineJoin = "round"; ctx.lineWidth = px * 0.12; ctx.strokeStyle = stroke; ctx.strokeText(r, W / 2, y0 + i * lineH); }
      ctx.fillStyle = color; ctx.fillText(r, W / 2, y0 + i * lineH);
    });
  }, [text, color, stroke, font, size, canvasSize, fonts]);

  React.useEffect(() => { if (preview.current) void draw(preview.current, 0.25); }, [draw]);

  return (
    <div className="grid gap-3 rounded-lg border border-border p-3">
      <p className="text-[13px] font-medium">Exportar PNG com fundo transparente</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Headline" htmlFor="hp-text" className="sm:col-span-2">
          {lines.length > 1 ? <NativeSelect id="hp-text" value={text} onChange={(e) => setText(e.target.value)}>{lines.map((l) => <option key={l}>{l}</option>)}</NativeSelect>
            : <Input id="hp-text" value={text} onChange={(e) => setText(e.target.value)} />}
        </Field>
        <Field label="Fonte" htmlFor="hp-font" hint={fonts.every((f) => !f.path) ? "Envie o arquivo da fonte em Identidade visual para usar a fonte oficial." : undefined}>
          <NativeSelect id="hp-font" value={font} onChange={(e) => setFont(e.target.value)}>{[...fonts, { name: "Geist" }, { name: "Georgia" }].filter((f, i, a) => a.findIndex((x) => x.name === f.name) === i).map((f) => <option key={f.name}>{f.name}</option>)}</NativeSelect>
        </Field>
        <Field label="Tamanho (px)" htmlFor="hp-size"><Input id="hp-size" inputMode="numeric" value={size} onChange={(e) => setSize(e.target.value)} /></Field>
        <Field label="Cor do texto" htmlFor="hp-color"><NativeSelect id="hp-color" value={color} onChange={(e) => setColor(e.target.value)}>{[...colors, { name: "Branco", hex: "#FFFFFF" }, { name: "Preto", hex: "#000000" }].map((c) => <option key={c.hex + c.name} value={c.hex}>{c.name} {c.hex}</option>)}</NativeSelect></Field>
        <Field label="Contorno" htmlFor="hp-stroke"><NativeSelect id="hp-stroke" value={stroke} onChange={(e) => setStroke(e.target.value)}><option value="">Sem contorno</option>{[...colors, { name: "Branco", hex: "#FFFFFF" }, { name: "Preto", hex: "#000000" }].map((c) => <option key={c.hex + c.name} value={c.hex}>{c.name} {c.hex}</option>)}</NativeSelect></Field>
        <Field label="Área" htmlFor="hp-area"><NativeSelect id="hp-area" value={canvasSize} onChange={(e) => setCanvasSize(e.target.value as never)}><option value="story">1080×1920 (Reels/Stories)</option><option value="tight">Ajustada ao texto (1080 de largura)</option></NativeSelect></Field>
      </div>
      <div className="flex items-end gap-3">
        <canvas ref={preview} className="rounded border border-border" style={{ backgroundImage: "repeating-conic-gradient(var(--surface-2) 0% 25%, transparent 0% 50%)", backgroundSize: "12px 12px" }} aria-label="Pré-visualização da headline" />
        <Button size="sm" loading={busy} disabled={!text.trim()} onClick={async () => {
          setBusy(true); const c = document.createElement("canvas"); await draw(c, 1);
          c.toBlob((b) => { if (b) { const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = `headline-${text.slice(0, 30).normalize("NFD").replace(/[^\w]+/g, "-").toLowerCase()}.png`; a.click(); URL.revokeObjectURL(a.href); } setBusy(false); }, "image/png");
        }}><Download />Baixar PNG</Button>
      </div>
    </div>
  );
}
