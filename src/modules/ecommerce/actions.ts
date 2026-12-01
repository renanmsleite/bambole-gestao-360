"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import sharp from "sharp";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { fromDbError, fromZod, type ActionResult } from "@/lib/actions";
import { parseBRL } from "@/lib/format";
import { slugify } from "@/lib/ecommerce/content";
import { importCarts, importCatalog, importCategories, importCoupons, publishCoupon, publishListing, pushStock, pushTracking, syncOrders } from "@/lib/ecommerce/server";

const done = <T,>(m: string, data?: T): ActionResult<T> => { revalidatePath("/ecommerce", "layout"); return { ok: true, message: m, data }; };
const txt = (max = 500) => z.string().trim().max(max).optional().transform((v) => v || null);
const uuidOpt = z.union([z.literal(""), z.uuid()]).optional().transform((v) => v || null);
const date = z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.")]).optional().transform((v) => v || null);
const bool = z.union([z.boolean(), z.literal("on"), z.literal("true"), z.literal("false"), z.literal("")]).optional().transform((v) => v === true || v === "on" || v === "true");
const money = z.union([z.string(), z.number()]).optional().transform((v) => (v === "" || v === undefined || v === null ? null : parseBRL(v)));
const int = (min: number, max: number) => z.union([z.string(), z.number()]).optional().transform((v, ctx) => {
  if (v === "" || v === undefined || v === null) return null;
  const n = Math.round(Number(String(v).replace(",", ".")));
  if (!Number.isFinite(n) || n < min || n > max) { ctx.addIssue({ code: "custom", message: `Use um valor entre ${min} e ${max}.` }); return z.NEVER; }
  return n;
});
const lines = z.union([z.string(), z.array(z.string())]).optional().transform((v) => (Array.isArray(v) ? v : (v ?? "").split("\n")).map((x) => x.trim()).filter(Boolean));
const uuids = z.union([z.string(), z.array(z.string())]).optional().transform((v) => (Array.isArray(v) ? v : v ? [v] : []).filter((x) => /^[0-9a-f-]{36}$/i.test(x)));

async function ctx() { const s = await getSession(); return { s, supabase: await createClient() }; }
async function upsert(table: string, row: Record<string, unknown>, id?: string, msg = "Salvo."): Promise<ActionResult<{ id: string }>> {
  const { supabase } = await ctx();
  const { data, error } = id ? await supabase.from(table).update(row).eq("id", id).select("id").single() : await supabase.from(table).insert(row).select("id").single();
  if (error) return fromDbError(error);
  return done(msg, { id: data.id as string });
}
async function remove(table: string, id: string, msg: string): Promise<ActionResult> {
  const { supabase } = await ctx();
  const { error, count } = await supabase.from(table).delete({ count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Sem permissão ou registro inexistente." };
  return done(msg);
}

// ------------------------------------------------------------------ integração
const settingsSchema = z.object({
  store_url: z.union([z.literal(""), z.url("Endereço inválido.").refine((u) => u.startsWith("https://"), "Use https://")]).optional().transform((v) => (v ? new URL(v).origin : null)),
  stock_unit_id: uuidOpt, stock_reserve: int(0, 100).transform((v) => v ?? 0), cart_abandon_hours: int(1, 168).transform((v) => v ?? 24), auto_stock_push: bool,
  paid_statuses: lines, shipped_statuses: lines, canceled_statuses: lines, payment_fees: lines,
});
export async function saveSettings(input: Record<string, unknown>): Promise<ActionResult<{ id: string }>> {
  const p = settingsSchema.safeParse(input); if (!p.success) return fromZod(p.error);
  const fees: Record<string, number> = {};
  for (const l of p.data.payment_fees) {
    const m = l.match(/^(.+?)\s*[=:]\s*([\d.,]+)\s*%?$/);
    if (!m) return { ok: false, error: `Taxa inválida: "${l}". Use "Forma de pagamento = 3,5".`, fieldErrors: { payment_fees: "Formato: Pix = 0,99" } };
    fees[m[1]!.trim()] = Number(m[2]!.replace(",", "."));
  }
  const up = (a: string[]) => a.map((x) => x.toUpperCase());
  const { s, supabase } = await ctx();
  const { error } = await supabase.from("ecommerce_settings").upsert({ org_id: s.org.id, store_url: p.data.store_url, stock_unit_id: p.data.stock_unit_id, stock_reserve: p.data.stock_reserve,
    cart_abandon_hours: p.data.cart_abandon_hours, auto_stock_push: p.data.auto_stock_push, payment_fees: fees,
    ...(p.data.paid_statuses.length ? { paid_statuses: up(p.data.paid_statuses) } : {}), ...(p.data.shipped_statuses.length ? { shipped_statuses: up(p.data.shipped_statuses) } : {}),
    ...(p.data.canceled_statuses.length ? { canceled_statuses: up(p.data.canceled_statuses) } : {}) }, { onConflict: "org_id" });
  if (error) return fromDbError(error);
  return done("Configurações salvas.", { id: s.org.id });
}

export async function disconnectStore(): Promise<ActionResult> {
  const { s } = await ctx();
  if (!can(s.permissions, "ecommerce.integracoes", "edit")) return { ok: false, error: "Sem permissão." };
  const admin = createAdminClient(); if (!admin) return { ok: false, error: "Service role ausente no servidor." };
  await admin.from("ecommerce_credentials").delete().eq("org_id", s.org.id);
  await admin.from("ecommerce_connections").update({ status: "desconectado", token_expires_at: null, refresh_expires_at: null }).eq("org_id", s.org.id);
  return done("Loja desconectada. Os dados já sincronizados foram mantidos.");
}

const SYNC = { pedidos: syncOrders, estoque: pushStock, catalogo: importCatalog, categorias: importCategories, cupons: importCoupons, carrinhos: importCarts } as const;
export async function runSync(kind: keyof typeof SYNC): Promise<ActionResult> {
  const { s } = await ctx();
  if (!can(s.permissions, "ecommerce.integracoes", "edit")) return { ok: false, error: "Sem permissão para sincronizar." };
  if (!(kind in SYNC)) return { ok: false, error: "Sincronização inválida." };
  try {
    const r = await SYNC[kind](s.org.id, s.user.id);
    if (!r.ok) return { ok: false, error: r.error };
    return done(`Concluído: ${Object.entries(r.stats).map(([k, v]) => `${k.replace(/_/g, " ")} ${v}`).join(" · ")}`);
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : "Falha na sincronização." }; }
}

// ------------------------------------------------------------------ anúncios
export async function createListing(productIds: string[]): Promise<ActionResult<{ id: string }>> {
  const ids = [...new Set(productIds)].filter((x) => /^[0-9a-f-]{36}$/i.test(x));
  if (!ids.length) return { ok: false, error: "Escolha ao menos um produto." };
  const { s, supabase } = await ctx();
  const { data: prods } = await supabase.from("products").select("id, name, model_code").eq("org_id", s.org.id).in("id", ids);
  if (!prods?.length) return { ok: false, error: "Produtos não encontrados." };
  const { data: taken } = await supabase.from("ecommerce_product_variants").select("product_id").in("product_id", ids);
  if (taken?.length) return { ok: false, error: `${taken.length} produto(s) já estão em outro anúncio.` };
  const models = [...new Set(prods.map((p) => p.model_code).filter(Boolean))];
  const key = models.length === 1 && prods.every((p) => p.model_code) ? `modelo:${models[0]}` : `produto:${prods[0]!.id}`;
  const names = prods.map((p) => p.name.split(/\s+/));
  const common: string[] = []; for (let i = 0; i < names[0]!.length; i++) { const w = names[0]![i]!; if (names.every((n) => n[i]?.toLowerCase() === w.toLowerCase())) common.push(w); else break; }
  const title = (common.join(" ") || prods[0]!.name).slice(0, 150);
  const r = await upsert("ecommerce_products", { org_id: s.org.id, group_key: key, title, slug: slugify(title) || null }, undefined, "Anúncio criado.");
  if (!r.ok || !r.data) return r;
  const { error } = await supabase.from("ecommerce_product_variants").insert(prods.map((p) => ({ product_id: p.id, ecommerce_product_id: r.data!.id, org_id: s.org.id })));
  if (error) return fromDbError(error);
  return r;
}
/** Agrupa automaticamente por modelo todos os produtos ativos que ainda não têm anúncio. */
export async function createListingsByModel(): Promise<ActionResult> {
  const { s, supabase } = await ctx();
  const [{ data: prods }, { data: taken }] = await Promise.all([
    supabase.from("products").select("id, model_code").eq("org_id", s.org.id).eq("active", true).not("model_code", "is", null).limit(5000),
    supabase.from("ecommerce_product_variants").select("product_id").eq("org_id", s.org.id)]);
  const used = new Set((taken ?? []).map((t) => t.product_id));
  const groups = new Map<string, string[]>();
  for (const p of prods ?? []) if (!used.has(p.id)) groups.set(p.model_code!, [...(groups.get(p.model_code!) ?? []), p.id]);
  let n = 0, fail = 0;
  for (const ids of groups.values()) { const r = await createListing(ids); if (r.ok) n++; else fail++; }
  return done(n ? `${n} anúncio(s) criado(s) a partir dos modelos${fail ? `; ${fail} com erro` : ""}.` : "Nenhum modelo novo para anunciar (os produtos precisam do campo Modelo preenchido).");
}
const listingSchema = z.object({
  title: z.string().trim().min(3, "Informe o nome.").max(150), slug: z.string().trim().optional().transform((v) => (v ? slugify(v) || null : null)),
  short_description: txt(300), description: txt(8000), seo_title: txt(70), meta_description: txt(160), keywords: lines.transform((a) => a.flatMap((x) => x.split(",")).map((x) => x.trim().toLowerCase()).filter(Boolean).slice(0, 15)),
  category_id: uuidOpt, status: z.enum(["rascunho", "revisao", "pronto", "publicado", "pausado"]).default("rascunho"), related_ids: uuids,
  features: lines.transform((a) => a.map((l) => { const i = l.indexOf(":"); return i > 0 ? { label: l.slice(0, i).trim().slice(0, 40), value: l.slice(i + 1).trim().slice(0, 120) } : null; }).filter(Boolean)),
});
export async function saveListing(input: Record<string, unknown>, id?: string) {
  const p = listingSchema.safeParse(input); if (!p.success) return fromZod(p.error);
  if (!id) return { ok: false as const, error: "Anúncio inválido." };
  return upsert("ecommerce_products", { ...p.data, related_ids: p.data.related_ids.filter((x) => x !== id) }, id, "Anúncio salvo.");
}
export async function deleteListing(id: string) { return remove("ecommerce_products", id, "Anúncio excluído (os produtos do estoque continuam)."); }
export async function addVariants(listingId: string, productIds: string[]): Promise<ActionResult> {
  const { s, supabase } = await ctx();
  const { error } = await supabase.from("ecommerce_product_variants").insert(productIds.map((p) => ({ product_id: p, ecommerce_product_id: listingId, org_id: s.org.id })));
  if (error) return fromDbError(error);
  return done("Produtos vinculados.");
}
export async function removeVariant(productId: string): Promise<ActionResult> {
  const { supabase } = await ctx();
  const { error } = await supabase.from("ecommerce_product_variants").delete().eq("product_id", productId);
  if (error) return fromDbError(error);
  return done("Produto desvinculado.");
}
export async function setTrayVariant(productId: string, trayVariantId: string): Promise<ActionResult> {
  const v = trayVariantId.trim();
  if (v && !/^\d{1,15}$/.test(v)) return { ok: false, error: "Use o código numérico da variação na Tray." };
  const { supabase } = await ctx();
  const { error } = await supabase.from("ecommerce_product_variants").update({ tray_variant_id: v || null, last_pushed_stock: null }).eq("product_id", productId);
  if (error) return fromDbError(error);
  return done("Vínculo com a Tray atualizado.");
}

const FIELD_MAP = { nome: "title", descricao: "description", titulo_seo: "seo_title", meta_description: "meta_description", caracteristicas: "features", relacionados: "related_ids" } as const;
export async function applySuggestion(suggestionId: string, fields: (keyof typeof FIELD_MAP)[]): Promise<ActionResult> {
  const { supabase } = await ctx();
  const { data: sug } = await supabase.from("ecommerce_ai_suggestions").select("ecommerce_product_id, content").eq("id", suggestionId).single();
  if (!sug) return { ok: false, error: "Sugestão não encontrada." };
  const c = sug.content as Record<string, unknown>;
  const row: Record<string, unknown> = {};
  for (const f of fields) if (f in FIELD_MAP && c[f] !== undefined && c[f] !== "") row[FIELD_MAP[f]] = f === "caracteristicas" ? (c[f] as { label: string; value: string }[]).map(({ label, value }) => ({ label, value })) : c[f];
  if (row.title) row.slug = slugify(String(row.title)) || null;
  if (!Object.keys(row).length) return { ok: false, error: "Escolha ao menos um campo com conteúdo." };
  const { error } = await supabase.from("ecommerce_products").update(row).eq("id", sug.ecommerce_product_id);
  if (error) return fromDbError(error);
  await supabase.from("ecommerce_ai_suggestions").update({ status: "aplicada" }).eq("id", suggestionId);
  return done(`${fields.length} campo(s) aplicado(s). Revise antes de publicar.`);
}
export async function discardSuggestion(id: string): Promise<ActionResult> {
  const { supabase } = await ctx();
  await supabase.from("ecommerce_ai_suggestions").update({ status: "descartada" }).eq("id", id);
  return done("Sugestão descartada.");
}
export async function publishListingAction(id: string): Promise<ActionResult> {
  const { s } = await ctx();
  if (!can(s.permissions, "ecommerce.integracoes", "edit")) return { ok: false, error: "Publicar na Tray exige a permissão de integração." };
  try { const r = await publishListing(s.org.id, id); return done(`Enviado à Tray: nome, descrições${r.fotos ? ` e ${r.fotos} foto(s)` : ""}.`); }
  catch (e) { return { ok: false, error: e instanceof Error ? e.message : "Falha ao publicar." }; }
}

// ------------------------------------------------------------------ fotos
export async function registerPhoto(input: { listingId: string; path: string; fileName: string; alt?: string }): Promise<ActionResult<{ id: string }>> {
  const { s, supabase } = await ctx();
  if (!input.path.startsWith(`${s.org.id}/${input.listingId}/`)) return { ok: false, error: "Caminho inválido." };
  const { data: file, error: dl } = await supabase.storage.from("ecommerce-photos").download(input.path);
  if (dl || !file) return { ok: false, error: "Arquivo não encontrado no armazenamento." };
  const buf = Buffer.from(await file.arrayBuffer());
  const meta = await sharp(buf).metadata().catch(() => null);
  if (!meta?.width || !meta.height) { await supabase.storage.from("ecommerce-photos").remove([input.path]); return { ok: false, error: "Arquivo não é uma imagem válida." }; }
  if (meta.width !== 1000 || meta.height !== 1000) {
    await supabase.storage.from("ecommerce-photos").remove([input.path]);
    return { ok: false, error: `A foto tem ${meta.width}×${meta.height}. Use a ferramenta para converter para 1000×1000.` };
  }
  const { count } = await supabase.from("ecommerce_photos").select("id", { count: "exact", head: true }).eq("ecommerce_product_id", input.listingId);
  const { data, error } = await supabase.from("ecommerce_photos").insert({ org_id: s.org.id, ecommerce_product_id: input.listingId, storage_path: input.path, file_name: input.fileName.slice(0, 120),
    width: meta.width, height: meta.height, size_bytes: buf.length, position: count ?? 0, is_cover: !count, alt_text: input.alt?.slice(0, 160) || null }).select("id").single();
  if (error) { await supabase.storage.from("ecommerce-photos").remove([input.path]); return fromDbError(error); }
  return done("Foto adicionada.", { id: data.id as string });
}
export async function setCover(photoId: string): Promise<ActionResult> {
  const { supabase } = await ctx();
  const { data: p } = await supabase.from("ecommerce_photos").select("ecommerce_product_id").eq("id", photoId).single();
  if (!p) return { ok: false, error: "Foto não encontrada." };
  await supabase.from("ecommerce_photos").update({ is_cover: false }).eq("ecommerce_product_id", p.ecommerce_product_id);
  const { error } = await supabase.from("ecommerce_photos").update({ is_cover: true }).eq("id", photoId);
  if (error) return fromDbError(error);
  return done("Capa definida.");
}
export async function movePhoto(photoId: string, dir: -1 | 1): Promise<ActionResult> {
  const { supabase } = await ctx();
  const { data: p } = await supabase.from("ecommerce_photos").select("ecommerce_product_id").eq("id", photoId).single();
  if (!p) return { ok: false, error: "Foto não encontrada." };
  const { data: all } = await supabase.from("ecommerce_photos").select("id").eq("ecommerce_product_id", p.ecommerce_product_id).order("position").order("created_at");
  const ids = (all ?? []).map((x) => x.id); const i = ids.indexOf(photoId), j = i + dir;
  if (i < 0 || j < 0 || j >= ids.length) return { ok: true, message: "" };
  [ids[i], ids[j]] = [ids[j]!, ids[i]!];
  for (const [k, id] of ids.entries()) await supabase.from("ecommerce_photos").update({ position: k }).eq("id", id);
  return done("Ordem atualizada.");
}
export async function saveAlt(photoId: string, alt: string): Promise<ActionResult> {
  const { supabase } = await ctx();
  const { error } = await supabase.from("ecommerce_photos").update({ alt_text: alt.trim().slice(0, 160) || null }).eq("id", photoId);
  if (error) return fromDbError(error);
  return done("Texto alternativo salvo.");
}
export async function deletePhoto(photoId: string): Promise<ActionResult> {
  const { supabase } = await ctx();
  const { data: p } = await supabase.from("ecommerce_photos").select("storage_path").eq("id", photoId).single();
  const r = await remove("ecommerce_photos", photoId, "Foto excluída.");
  if (r.ok && p) await supabase.storage.from("ecommerce-photos").remove([p.storage_path]);
  return r;
}
export async function photoUrls(paths: string[]): Promise<Record<string, string>> {
  const { supabase } = await ctx();
  if (!paths.length) return {};
  const { data } = await supabase.storage.from("ecommerce-photos").createSignedUrls(paths.slice(0, 200), 600);
  return Object.fromEntries((data ?? []).filter((d) => d.signedUrl && d.path).map((d) => [d.path as string, d.signedUrl as string]));
}

// ------------------------------------------------------------------ categorias
const catSchema = z.object({ name: z.string().trim().min(2, "Informe o nome.").max(80), slug: z.string().trim().optional(), parent_id: uuidOpt, description: txt(2000),
  seo_title: txt(70), meta_description: txt(160), position: int(0, 999).transform((v) => v ?? 0), active: bool });
export async function saveCategory(input: Record<string, unknown>, id?: string) {
  const p = catSchema.safeParse({ active: true, ...input }); if (!p.success) return fromZod(p.error);
  const { s } = await ctx();
  const slug = slugify(p.data.slug || p.data.name);
  if (!slug) return { ok: false as const, error: "Nome inválido para o endereço." };
  return upsert("ecommerce_categories", { ...p.data, slug, parent_id: p.data.parent_id === id ? null : p.data.parent_id, ...(id ? {} : { org_id: s.org.id }) }, id, "Categoria salva.");
}
export async function deleteCategory(id: string) { return remove("ecommerce_categories", id, "Categoria excluída."); }
/** Categorias do menu atual do site (observadas em voudebambole.com.br em 01/12/2026). */
export async function createSiteCategories(): Promise<ActionResult> {
  const names = ["Bebê", "Menina", "Menino", "Futebol", "Saída Maternidade", "Acessórios", "Brinquedos", "Unissex"];
  const { s, supabase } = await ctx();
  const { error } = await supabase.from("ecommerce_categories").upsert(names.map((n, i) => ({ org_id: s.org.id, name: n, slug: slugify(n), position: i })), { onConflict: "org_id,slug", ignoreDuplicates: true });
  if (error) return fromDbError(error);
  return done("Categorias do menu do site criadas. Importe da Tray depois de conectar para vincular os códigos.");
}

// ------------------------------------------------------------------ cupons
const couponSchema = z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,30}$/, "Use 3 a 30 letras, números, - ou _."), description: txt(200),
  kind: z.enum(["percentual", "valor", "frete_gratis"]), value: money.transform((v) => v ?? 0), min_order_value: money, starts_on: date, ends_on: date, usage_limit: int(1, 100000),
  active: bool, campaign_id: uuidOpt })
  .refine((c) => c.kind !== "percentual" || (c.value > 0 && c.value <= 100), { path: ["value"], message: "Percentual entre 0 e 100." })
  .refine((c) => c.kind === "frete_gratis" || c.value > 0, { path: ["value"], message: "Informe o valor do desconto." })
  .refine((c) => !c.ends_on || !c.starts_on || c.ends_on >= c.starts_on, { path: ["ends_on"], message: "O fim deve ser depois do início." });
export async function saveCoupon(input: Record<string, unknown>, id?: string) {
  const p = couponSchema.safeParse({ active: true, ...input }); if (!p.success) return fromZod(p.error);
  const { s } = await ctx(); return upsert("ecommerce_coupons", { ...p.data, ...(id ? {} : { org_id: s.org.id }) }, id, "Cupom salvo.");
}
export async function deleteCoupon(id: string) { return remove("ecommerce_coupons", id, "Cupom excluído daqui (na Tray, desative pelo painel)."); }
export async function publishCouponAction(id: string): Promise<ActionResult> {
  const { s } = await ctx();
  if (!can(s.permissions, "ecommerce.integracoes", "edit")) return { ok: false, error: "Publicar na Tray exige a permissão de integração." };
  try { await publishCoupon(s.org.id, id); return done("Cupom enviado à Tray."); } catch (e) { return { ok: false, error: e instanceof Error ? e.message : "Falha." }; }
}

// ------------------------------------------------------------------ pedidos, envios, carrinhos, tráfego
const shipSchema = z.object({ shipping_cost: money, tracking_code: txt(60), tracking_url: z.union([z.literal(""), z.url("Link inválido.")]).optional().transform((v) => v || null), shipped_at: date });
export async function saveShipping(input: Record<string, unknown>, id?: string) {
  const p = shipSchema.safeParse(input); if (!p.success) return fromZod(p.error);
  if (!id) return { ok: false as const, error: "Pedido inválido." };
  return upsert("ecommerce_orders", p.data, id, "Envio atualizado.");
}
export async function pushTrackingAction(orderId: string): Promise<ActionResult> {
  const { s } = await ctx();
  if (!can(s.permissions, "ecommerce.integracoes", "edit")) return { ok: false, error: "Sem permissão de integração." };
  try { await pushTracking(s.org.id, orderId); return done("Rastreio enviado à Tray (a loja avisa o cliente conforme a configuração dela)."); }
  catch (e) { return { ok: false, error: e instanceof Error ? e.message : "Falha." }; }
}
export async function markCartContacted(id: string): Promise<ActionResult> {
  const { s, supabase } = await ctx();
  const { error } = await supabase.from("ecommerce_carts").update({ contacted_at: new Date().toISOString(), contacted_by: s.user.id }).eq("id", id);
  if (error) return fromDbError(error);
  return done("Contato registrado.");
}
export async function saveTraffic(input: Record<string, unknown>): Promise<ActionResult<{ id: string }>> {
  const p = z.object({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe o dia."), sessions: int(0, 10_000_000).refine((v) => v !== null, "Informe as sessões."),
    source: z.enum(["manual", "google_analytics", "tray"]).default("manual") }).safeParse(input);
  if (!p.success) return fromZod(p.error);
  const { s, supabase } = await ctx();
  const { error } = await supabase.from("ecommerce_traffic").upsert({ org_id: s.org.id, ...p.data }, { onConflict: "org_id,day" });
  if (error) return fromDbError(error);
  return done("Sessões registradas.", { id: p.data.day });
}
