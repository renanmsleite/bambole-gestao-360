"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Download, ImagePlus, Star, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";
import { fitRect, photoFileName, qualityWarnings, PHOTO_SIZE, type Fit } from "@/lib/ecommerce/image";
import { deletePhoto, movePhoto, registerPhoto, saveAlt, setCover } from "@/modules/ecommerce/actions";

type Item = { key: string; file: File; img: HTMLImageElement; url: string; fit: Fit; fx: number; fy: number; pad: number; status: "pronto" | "enviando" | "enviado" | "erro"; error?: string };

function render(it: Item, size = PHOTO_SIZE): HTMLCanvasElement {
  const c = document.createElement("canvas"); c.width = size; c.height = size;
  const g = c.getContext("2d")!;
  g.fillStyle = "#ffffff"; g.fillRect(0, 0, size, size);
  g.imageSmoothingQuality = "high";
  const r = fitRect(it.img.naturalWidth, it.img.naturalHeight, it.fit, it.fx, it.fy, Math.round((it.pad * size) / PHOTO_SIZE), size);
  g.drawImage(it.img, r.sx, r.sy, r.sw, r.sh, r.dx, r.dy, r.dw, r.dh);
  return c;
}
const toBlob = (c: HTMLCanvasElement) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Falha ao gerar a imagem."))), "image/jpeg", 0.88));

function Preview({ it }: { it: Item }) {
  const ref = React.useRef<HTMLCanvasElement>(null);
  React.useEffect(() => { const c = ref.current; if (!c) return; const src = render(it, 240); c.getContext("2d")!.drawImage(src, 0, 0); }, [it]);
  return <canvas ref={ref} width={240} height={240} className="size-[180px] rounded-md border border-border bg-white" aria-label={`Prévia de ${it.file.name}`} />;
}

/** Converte fotos para 1000×1000 (fundo branco), nomeia no padrão e envia ao anúncio. Também permite baixar a versão convertida. */
export function PhotoStudio({ orgId, listings, initial }: { orgId: string; listings: { id: string; title: string; color: string | null }[]; initial?: string }) {
  const router = useRouter();
  const [listing, setListing] = React.useState(initial ?? listings[0]?.id ?? "");
  const [items, setItems] = React.useState<Item[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [drag, setDrag] = React.useState(false);
  const cur = listings.find((l) => l.id === listing);
  React.useEffect(() => () => items.forEach((i) => URL.revokeObjectURL(i.url)), [items]);
  const add = async (files: FileList | File[]) => {
    const list = [...files].filter((f) => /^image\/(jpeg|png|webp)$/.test(f.type));
    if (list.length < [...files].length) toast.error("Só JPEG, PNG ou WebP.");
    const loaded = await Promise.all(list.slice(0, 30).map((file) => new Promise<Item | null>((res) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => res({ key: crypto.randomUUID(), file, img, url, fit: "contain", fx: 0.5, fy: 0.5, pad: 40, status: "pronto" });
      img.onerror = () => { URL.revokeObjectURL(url); res(null); };
      img.src = url;
    })));
    setItems((cur2) => [...cur2, ...loaded.filter((x): x is Item => !!x)]);
  };
  const upd = (key: string, patch: Partial<Item>) => setItems((cur2) => cur2.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  const download = async (it: Item, idx: number) => {
    const b = await toBlob(render(it)); const a = document.createElement("a");
    a.href = URL.createObjectURL(b); a.download = photoFileName(cur?.title ?? "produto", cur?.color ?? null, idx + 1); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const sendAll = async () => {
    if (!listing) { toast.error("Escolha o anúncio."); return; }
    setBusy(true);
    const supabase = createClient();
    let ok = 0;
    for (const [idx, it] of items.entries()) {
      if (it.status === "enviado") continue;
      upd(it.key, { status: "enviando", error: undefined });
      try {
        const blob = await toBlob(render(it));
        const name = photoFileName(cur?.title ?? "produto", cur?.color ?? null, idx + 1);
        const path = `${orgId}/${listing}/${crypto.randomUUID()}-${name}`;
        const up = await supabase.storage.from("ecommerce-photos").upload(path, blob, { contentType: "image/jpeg" });
        if (up.error) throw new Error(up.error.message);
        const r = await registerPhoto({ listingId: listing, path, fileName: name, alt: cur?.title });
        if (!r.ok) throw new Error(r.error);
        upd(it.key, { status: "enviado" }); ok++;
      } catch (e) { upd(it.key, { status: "erro", error: e instanceof Error ? e.message : "Falha" }); }
    }
    setBusy(false);
    if (ok) { toast.success(`${ok} foto(s) enviada(s) no padrão 1000×1000.`); router.refresh(); }
  };
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Anúncio" htmlFor="ps-l"><NativeSelect id="ps-l" value={listing} onChange={(e) => setListing(e.target.value)} className="w-72">
          {listings.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}</NativeSelect></Field>
        <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border border-border px-3 text-sm hover:bg-surface-2"><ImagePlus className="size-4" /> Escolher fotos
          <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" onChange={(e) => { if (e.target.files) void add(e.target.files); e.target.value = ""; }} /></label>
        {items.length > 0 && <><Button loading={busy} onClick={sendAll} disabled={!listing}>Converter e enviar ({items.filter((i) => i.status !== "enviado").length})</Button>
          <Button variant="ghost" onClick={() => setItems([])} disabled={busy}>Limpar</Button></>}
      </div>
      <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); void add(e.dataTransfer.files); }}
        className={`rounded-lg border-2 border-dashed p-4 ${drag ? "border-primary bg-primary/5" : "border-border"}`}>
        {items.length === 0 ? <p className="py-8 text-center text-[13px] text-muted">Arraste as fotos aqui (até 30 por vez). Cada uma vira 1000×1000 px em JPEG, com fundo branco, nome padronizado ({photoFileName(cur?.title ?? "produto", cur?.color ?? null, 1)}) e vai para o anúncio escolhido.</p> : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{items.map((it, idx) => { const warn = qualityWarnings(it.img.naturalWidth, it.img.naturalHeight, it.file.size); return (
            <div key={it.key} className="grid gap-2 rounded-md border border-border p-2 text-[12px]">
              <div className="flex gap-2"><Preview it={it} />
                <div className="grid flex-1 content-start gap-1.5">
                  <span className="truncate font-medium" title={it.file.name}>{it.file.name}</span>
                  <span className="text-muted">{it.img.naturalWidth}×{it.img.naturalHeight}</span>
                  <NativeSelect aria-label="Enquadramento" value={it.fit} onChange={(e) => upd(it.key, { fit: e.target.value as Fit })} className="h-8 text-[12px]">
                    <option value="contain">Inteira, com margem</option><option value="cover">Preencher (corta sobras)</option></NativeSelect>
                  {it.fit === "contain" ? <label className="grid gap-0.5">Margem: {it.pad}px<input type="range" min={0} max={150} step={5} value={it.pad} onChange={(e) => upd(it.key, { pad: Number(e.target.value) })} /></label>
                    : <><label className="grid gap-0.5">Foco horizontal<input type="range" min={0} max={1} step={0.05} value={it.fx} onChange={(e) => upd(it.key, { fx: Number(e.target.value) })} /></label>
                      <label className="grid gap-0.5">Foco vertical<input type="range" min={0} max={1} step={0.05} value={it.fy} onChange={(e) => upd(it.key, { fy: Number(e.target.value) })} /></label></>}
                </div></div>
              {warn.map((w, i) => <p key={i} className="text-warning">{w}</p>)}
              <div className="flex items-center justify-between">
                <span className={it.status === "enviado" ? "text-success" : it.status === "erro" ? "text-danger" : "text-muted"}>{it.status === "erro" ? it.error : it.status === "enviando" ? "Enviando…" : it.status === "enviado" ? "Enviada" : "Pronta"}</span>
                <span className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => download(it, idx)} aria-label="Baixar convertida"><Download className="size-4" /></Button>
                  <Button size="sm" variant="ghost" onClick={() => setItems((c) => c.filter((x) => x.key !== it.key))} aria-label="Remover da fila"><Trash2 className="size-4" /></Button></span></div>
            </div>); })}</div>)}
      </div>
    </div>
  );
}

export function PhotoGallery({ photos, urls, canEdit }: { photos: { id: string; file_name: string; is_cover: boolean; alt_text: string | null; width: number; height: number; storage_path: string }[]; urls: Record<string, string>; canEdit: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<string | null>(null);
  const act = async (id: string, p: () => Promise<{ ok: boolean; error?: string; message?: string }>) => {
    setBusy(id); const r = await p(); setBusy(null);
    if (r.ok) { if (r.message) toast.success(r.message); router.refresh(); } else toast.error(r.error ?? "Falha");
  };
  if (!photos.length) return <p className="text-[13px] text-muted">Nenhuma foto. Use a ferramenta de fotografias para converter e enviar no padrão 1000×1000.</p>;
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{photos.map((p, i) => (
      <figure key={p.id} className={`grid gap-1 rounded-md border p-1.5 text-[11px] ${p.is_cover ? "border-primary" : "border-border"}`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- URL assinada temporária do armazenamento privado */}
        {urls[p.storage_path] ? <img src={urls[p.storage_path]} alt={p.alt_text ?? p.file_name} className="aspect-square w-full rounded bg-white object-contain" loading="lazy" /> : <div className="aspect-square rounded bg-surface-2" />}
        <figcaption className="truncate" title={p.file_name}>{p.is_cover && "★ "}{p.file_name}</figcaption>
        {canEdit && <><Input defaultValue={p.alt_text ?? ""} placeholder="Texto alternativo (acessibilidade e SEO)" aria-label="Texto alternativo" className="h-7 text-[11px]"
          onBlur={(e) => { if (e.target.value !== (p.alt_text ?? "")) void act(p.id, () => saveAlt(p.id, e.target.value)); }} />
          <div className="flex justify-between">
            <Button size="sm" variant="ghost" disabled={busy === p.id || p.is_cover} onClick={() => act(p.id, () => setCover(p.id))} aria-label="Definir como capa"><Star className="size-3.5" /></Button>
            <Button size="sm" variant="ghost" disabled={busy === p.id || i === 0} onClick={() => act(p.id, () => movePhoto(p.id, -1))} aria-label="Mover para antes"><ArrowUp className="size-3.5" /></Button>
            <Button size="sm" variant="ghost" disabled={busy === p.id || i === photos.length - 1} onClick={() => act(p.id, () => movePhoto(p.id, 1))} aria-label="Mover para depois"><ArrowDown className="size-3.5" /></Button>
            <Button size="sm" variant="ghost" disabled={busy === p.id} onClick={() => act(p.id, () => deletePhoto(p.id))} aria-label="Excluir foto"><Trash2 className="size-3.5" /></Button>
          </div></>}
      </figure>))}</div>
  );
}
