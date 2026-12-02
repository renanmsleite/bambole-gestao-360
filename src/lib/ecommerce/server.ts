import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { openToken, sealToken } from "@/lib/integrations/crypto";
import {
  couponToTray, matchLocal, normalizeCategory, normalizeCoupon, normalizeOrder, normalizeProduct, normalizeVariant, parseList, parseTokenResponse,
  trackingToTray, TRAY_MIN_INTERVAL_MS, TRAY_PAGE_LIMIT,
} from "@/lib/ecommerce/tray";
import { slugify } from "@/lib/ecommerce/content";
import { todayISO } from "@/lib/format";

/** Credenciais do aplicativo Tray (somente servidor). */
export function trayAppConfig() {
  const key = process.env.TRAY_CONSUMER_KEY, secret = process.env.TRAY_CONSUMER_SECRET;
  return key && secret ? { key, secret } : null;
}

export class TrayError extends Error { constructor(message: string, public status = 0) { super(message); } }

let lastCall = 0;
async function throttle() {
  const wait = lastCall + TRAY_MIN_INTERVAL_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCall = Date.now();
}

type Conn = { org_id: string; api_address: string; status: string; token_expires_at: string | null; refresh_expires_at: string | null; store_id: string | null };

/** Cliente autenticado para uma empresa. Renova o token quando falta pouco para expirar e tenta de novo uma vez após 401. */
export async function trayClient(orgId: string) {
  const admin = createAdminClient();
  if (!admin) throw new TrayError("Service role do Supabase ausente no servidor.");
  const { data: conn } = await admin.from("ecommerce_connections").select("org_id, api_address, status, token_expires_at, refresh_expires_at, store_id").eq("org_id", orgId).maybeSingle();
  if (!conn || !conn.api_address || conn.status === "desconectado") throw new TrayError("Loja virtual não conectada.");
  const c = conn as Conn;
  const { data: stored } = await admin.from("ecommerce_credentials").select("access_token, refresh_token").eq("org_id", orgId).maybeSingle();
  if (!stored) throw new TrayError("Credenciais ausentes. Conecte a loja novamente.");
  let cred: { access_token: string; refresh_token: string | null };
  try { cred = { access_token: openToken(stored.access_token) ?? "", refresh_token: openToken(stored.refresh_token) }; }
  catch (e) { throw new TrayError((e as Error).message); }

  const refresh = async () => {
    if (!cred?.refresh_token) throw new TrayError("Sem refresh token. Conecte a loja novamente.");
    await throttle();
    const r = await fetch(`${c.api_address}/auth?refresh_token=${encodeURIComponent(cred.refresh_token)}`, { cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    const t = parseTokenResponse(j as Record<string, unknown>);
    if (!r.ok || !t) {
      await admin.from("ecommerce_connections").update({ status: "expirado", last_error: `Renovação do token falhou (${r.status}).` }).eq("org_id", orgId);
      throw new TrayError("O acesso à Tray expirou. Conecte a loja novamente.", r.status);
    }
    await admin.from("ecommerce_credentials").update({ access_token: sealToken(t.access_token), refresh_token: sealToken(t.refresh_token ?? cred.refresh_token), updated_at: new Date().toISOString() }).eq("org_id", orgId);
    await admin.from("ecommerce_connections").update({ status: "conectado", token_expires_at: t.expires_at, refresh_expires_at: t.refresh_expires_at ?? c.refresh_expires_at, last_error: null }).eq("org_id", orgId);
    cred = { access_token: t.access_token, refresh_token: t.refresh_token ?? cred.refresh_token };
  };
  if (c.token_expires_at && Date.parse(c.token_expires_at) < Date.now() + 5 * 60_000) await refresh();

  async function call<T = Record<string, unknown>>(method: "GET" | "PUT" | "POST", path: string, params: Record<string, string | number> = {}, body?: unknown, retried = false): Promise<T> {
    await throttle();
    const u = new URL(`${c.api_address}${path.startsWith("/") ? path : `/${path}`}`);
    u.searchParams.set("access_token", cred!.access_token);
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, String(v));
    const r = await fetch(u, { method, cache: "no-store", headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 401 && !retried) { await refresh(); return call<T>(method, path, params, body, true); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = (j as Record<string, unknown>).message ?? (j as Record<string, unknown>).causes ?? r.statusText;
      throw new TrayError(`Tray ${method} ${path}: ${r.status} ${typeof msg === "string" ? msg : JSON.stringify(msg)}`.slice(0, 400), r.status);
    }
    return j as T;
  }
  async function* paginate(path: string, listKey: string, itemKey: string, params: Record<string, string | number> = {}, maxPages = 20) {
    for (let page = 1; page <= maxPages; page++) {
      const j = await call("GET", path, { ...params, limit: TRAY_PAGE_LIMIT, page });
      const l = parseList(j, listKey, itemKey);
      for (const it of l.items) yield it as Record<string, unknown>;
      if (l.items.length < TRAY_PAGE_LIMIT || page * TRAY_PAGE_LIMIT >= l.total) break;
    }
  }
  return { admin, conn: c, call, paginate };
}

async function run<T extends Record<string, unknown>>(admin: SupabaseClient, orgId: string, kind: string, userId: string | null, fn: () => Promise<T>) {
  const { data: r } = await admin.from("ecommerce_sync_runs").insert({ org_id: orgId, kind, triggered_by: userId }).select("id").single();
  try {
    const stats = await fn();
    const partial = Number(stats.erros ?? 0) > 0;
    await admin.from("ecommerce_sync_runs").update({ status: partial ? "parcial" : "ok", finished_at: new Date().toISOString(), stats }).eq("id", r!.id);
    return { ok: true as const, stats };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await admin.from("ecommerce_sync_runs").update({ status: "erro", finished_at: new Date().toISOString(), error: msg.slice(0, 500) }).eq("id", r!.id);
    await admin.from("ecommerce_connections").update({ last_error: msg.slice(0, 300) }).eq("org_id", orgId);
    return { ok: false as const, error: msg };
  }
}

/** Importa/atualiza um pedido pela visão completa. */
export async function importOrder(orgId: string, externalId: string, client?: Awaited<ReturnType<typeof trayClient>>) {
  const t = client ?? await trayClient(orgId);
  const j = await t.call("GET", `/orders/${encodeURIComponent(externalId)}/complete`);
  const n = normalizeOrder(j);
  if (!n) throw new TrayError(`Pedido ${externalId} sem dados.`);
  const { data, error } = await t.admin.rpc("ecommerce_upsert_order", { p_org: orgId, p_order: n.order, p_items: n.items });
  if (error) throw new TrayError(error.message);
  return data as { id: string; itens_sem_vinculo: number; estoque: string };
}

/** Pedidos alterados desde a última sincronização (padrão: 30 dias), até 200 por execução. */
export async function syncOrders(orgId: string, userId: string | null = null, sinceDays?: number) {
  const t = await trayClient(orgId);
  return run(t.admin, orgId, "pedidos", userId, async () => {
    const { data: last } = await t.admin.from("ecommerce_connections").select("last_order_sync_at").eq("org_id", orgId).single();
    const since = sinceDays ? new Date(Date.now() - sinceDays * 86_400_000)
      : last?.last_order_sync_at ? new Date(Date.parse(last.last_order_sync_at as string) - 86_400_000) : new Date(Date.now() - 30 * 86_400_000);
    const from = since.toISOString().slice(0, 10);
    let n = 0, erros = 0, semVinculo = 0, baixados = 0;
    for await (const o of t.paginate("/orders", "Orders", "Order", { modified: `${from},${todayISO()} 23:59:59`, sort: "id_desc" }, 4)) {
      try { const r = await importOrder(orgId, String(o.id), t); n++; semVinculo += r.itens_sem_vinculo; if (r.estoque === "baixado") baixados++; } catch { erros++; }
    }
    await t.admin.from("ecommerce_connections").update({ last_order_sync_at: new Date().toISOString() }).eq("org_id", orgId);
    return { pedidos: n, itens_sem_vinculo: semVinculo, baixas_de_estoque: baixados, erros, desde: from };
  });
}

/** Publica na Tray o saldo da unidade configurada (menos a reserva), só onde mudou. */
export async function pushStock(orgId: string, userId: string | null = null) {
  const t = await trayClient(orgId);
  return run(t.admin, orgId, "estoque", userId, async () => {
    const { data, error } = await t.admin.rpc("ecommerce_stock_to_push", { p_org: orgId });
    if (error) throw new TrayError(error.message);
    let ok = 0, erros = 0;
    for (const v of (data ?? []) as { product_id: string; tray_variant_id: string | null; tray_product_id: string | null; stock: number }[]) {
      try {
        if (v.tray_variant_id) await t.call("PUT", `/products/variants/${v.tray_variant_id}`, {}, { Variant: { stock: v.stock } });
        else await t.call("PUT", `/products/${v.tray_product_id}`, {}, { Product: { stock: v.stock } });
        await t.admin.from("ecommerce_product_variants").update({ last_pushed_stock: v.stock, last_pushed_at: new Date().toISOString() }).eq("product_id", v.product_id);
        ok++;
      } catch { erros++; }
    }
    await t.admin.from("ecommerce_connections").update({ last_stock_push_at: new Date().toISOString() }).eq("org_id", orgId);
    return { atualizados: ok, erros };
  });
}

/** Lê produtos e variações da Tray e vincula aos produtos locais por referência (SKU) ou EAN. Não altera nada na Tray. */
export async function importCatalog(orgId: string, userId: string | null = null) {
  const t = await trayClient(orgId);
  return run(t.admin, orgId, "catalogo", userId, async () => {
    const { data: local } = await t.admin.from("products").select("id, sku, barcode, model_code, name").eq("org_id", orgId);
    const products = new Map<string, ReturnType<typeof normalizeProduct>>();
    for await (const p of t.paginate("/products", "Products", "Product", {}, 20)) { const n = normalizeProduct(p); if (n) products.set(n.id, n); }
    const variants: NonNullable<ReturnType<typeof normalizeVariant>>[] = [];
    for await (const v of t.paginate("/products/variants", "Variants", "Variant", {}, 40)) { const n = normalizeVariant(v); if (n) variants.push(n); }
    let vinculados = 0, sem = 0;
    const ensureListing = async (tp: NonNullable<ReturnType<typeof normalizeProduct>>) => {
      const { data: ex } = await t.admin.from("ecommerce_products").select("id").eq("org_id", orgId).eq("tray_product_id", tp.id).maybeSingle();
      if (ex) return ex.id as string;
      const { data } = await t.admin.from("ecommerce_products").upsert({ org_id: orgId, group_key: `tray:${tp.id}`, title: (tp.name || `Produto ${tp.id}`).slice(0, 150), tray_product_id: tp.id, status: "publicado" },
        { onConflict: "org_id,group_key" }).select("id").single();
      return data!.id as string;
    };
    const link = async (localId: string, listing: string, ref: string, variantId: string | null) => {
      await t.admin.from("product_external_refs").upsert({ org_id: orgId, product_id: localId, source: "tray", external_id: ref }, { onConflict: "org_id,source,external_id" });
      await t.admin.from("ecommerce_product_variants").upsert({ product_id: localId, ecommerce_product_id: listing, org_id: orgId, tray_variant_id: variantId }, { onConflict: "product_id" });
      vinculados++;
    };
    const withVariants = new Set(variants.map((v) => v.product_id));
    for (const v of variants) {
      const id = matchLocal(v, local ?? []);
      const tp = products.get(v.product_id);
      if (!id || !tp) { sem++; continue; }
      await link(id, await ensureListing(tp), `v:${v.id}`, v.id);
    }
    for (const tp of products.values()) {
      if (!tp || withVariants.has(tp.id)) continue;
      const id = matchLocal(tp, local ?? []);
      if (!id) { sem++; continue; }
      await link(id, await ensureListing(tp), `p:${tp.id}`, null);
    }
    return { produtos_tray: products.size, variacoes_tray: variants.length, vinculados, sem_correspondencia: sem };
  });
}

export async function importCategories(orgId: string, userId: string | null = null) {
  const t = await trayClient(orgId);
  return run(t.admin, orgId, "categorias", userId, async () => {
    const rows: NonNullable<ReturnType<typeof normalizeCategory>>[] = [];
    for await (const c of t.paginate("/categories", "Categories", "Category", {}, 10)) { const n = normalizeCategory(c); if (n) rows.push(n); }
    for (const c of rows) {
      const { data: ex } = await t.admin.from("ecommerce_categories").select("id").eq("org_id", orgId).eq("tray_category_id", c.tray_category_id).maybeSingle();
      if (ex) await t.admin.from("ecommerce_categories").update({ name: c.name }).eq("id", ex.id);
      else await t.admin.from("ecommerce_categories").insert({ org_id: orgId, name: c.name, slug: `${slugify(c.name) || "categoria"}-${c.tray_category_id}`, description: c.description, tray_category_id: c.tray_category_id });
    }
    for (const c of rows.filter((x) => x.tray_parent_id)) {
      const { data: parent } = await t.admin.from("ecommerce_categories").select("id").eq("org_id", orgId).eq("tray_category_id", c.tray_parent_id!).maybeSingle();
      if (parent) await t.admin.from("ecommerce_categories").update({ parent_id: parent.id }).eq("org_id", orgId).eq("tray_category_id", c.tray_category_id);
    }
    return { categorias: rows.length };
  });
}

export async function importCoupons(orgId: string, userId: string | null = null) {
  const t = await trayClient(orgId);
  return run(t.admin, orgId, "cupons", userId, async () => {
    let n = 0;
    for await (const c of t.paginate("/discount_coupons", "DiscountCoupons", "DiscountCoupon", {}, 10)) {
      const x = normalizeCoupon(c); if (!x) continue;
      await t.admin.from("ecommerce_coupons").upsert({ org_id: orgId, ...x }, { onConflict: "org_id,code" }); n++;
    }
    return { cupons: n };
  });
}

/** A listagem /carts da Tray devolve apenas o session_id; o carrinho vira "convertido" quando um pedido chega com a mesma sessão. */
export async function importCarts(orgId: string, userId: string | null = null) {
  const t = await trayClient(orgId);
  return run(t.admin, orgId, "carrinhos", userId, async () => {
    let n = 0;
    const now = new Date().toISOString();
    for await (const c of t.paginate("/carts", "Carts", "Cart", {}, 10)) {
      const sid = String(c.session_id ?? "").trim(); if (!sid) continue;
      const { data: ex } = await t.admin.from("ecommerce_carts").select("id").eq("org_id", orgId).eq("session_id", sid).maybeSingle();
      if (!ex) { await t.admin.from("ecommerce_carts").insert({ org_id: orgId, session_id: sid, first_seen_at: now, last_seen_at: now }); n++; }
    }
    const { data: conv } = await t.admin.from("ecommerce_orders").select("id, session_id").eq("org_id", orgId).not("session_id", "is", null);
    for (const o of conv ?? []) await t.admin.from("ecommerce_carts").update({ converted_order_id: o.id }).eq("org_id", orgId).eq("session_id", o.session_id).is("converted_order_id", null);
    return { novos_carrinhos: n };
  });
}

export async function publishCoupon(orgId: string, couponId: string) {
  const t = await trayClient(orgId);
  const { data: c } = await t.admin.from("ecommerce_coupons").select("*").eq("id", couponId).eq("org_id", orgId).single();
  if (!c) throw new TrayError("Cupom não encontrado.");
  const body = couponToTray({ ...c, value: Number(c.value), min_order_value: c.min_order_value === null ? null : Number(c.min_order_value) });
  const j = c.tray_coupon_id ? await t.call("PUT", `/discount_coupons/${c.tray_coupon_id}`, {}, body) : await t.call("POST", "/discount_coupons", {}, body);
  const id = String((j as Record<string, unknown>).id ?? c.tray_coupon_id ?? "");
  if (id) await t.admin.from("ecommerce_coupons").update({ tray_coupon_id: id }).eq("id", couponId);
  return id;
}

export async function pushTracking(orgId: string, orderId: string) {
  const t = await trayClient(orgId);
  const { data: o } = await t.admin.from("ecommerce_orders").select("external_id, tracking_code, tracking_url, shipped_at").eq("id", orderId).eq("org_id", orgId).single();
  if (!o) throw new TrayError("Pedido não encontrado.");
  if (!o.tracking_code && !o.tracking_url) throw new TrayError("Informe o código ou link de rastreio.");
  await t.call("PUT", `/orders/${o.external_id}`, {}, trackingToTray(o));
  await t.admin.from("ecommerce_orders").update({ tracking_pushed_at: new Date().toISOString() }).eq("id", orderId);
}

/** Envia nome, descrições e fotos (URLs temporárias) do anúncio para o produto já existente na Tray. */
export async function publishListing(orgId: string, listingId: string) {
  const t = await trayClient(orgId);
  const { data: l } = await t.admin.from("ecommerce_products").select("id, title, description, short_description, tray_product_id").eq("id", listingId).eq("org_id", orgId).single();
  if (!l?.tray_product_id) throw new TrayError("Este anúncio ainda não está vinculado a um produto da Tray. Importe o catálogo para vincular.");
  await t.call("PUT", `/products/${l.tray_product_id}`, {}, { Product: { name: l.title, description: l.description ?? "", description_small: l.short_description ?? "" } });
  const { data: photos } = await t.admin.from("ecommerce_photos").select("storage_path, is_cover, position").eq("ecommerce_product_id", listingId).eq("standard_ok", true).order("is_cover", { ascending: false }).order("position").limit(6);
  let fotos = 0;
  if (photos?.length) {
    const urls: Record<string, string> = {};
    for (const [i, p] of photos.entries()) {
      const { data: s } = await t.admin.storage.from("ecommerce-photos").createSignedUrl(p.storage_path, 900);
      if (s?.signedUrl) { urls[`picture_source_${i + 1}`] = s.signedUrl; fotos++; }
    }
    if (fotos) await t.call("POST", `/products/${l.tray_product_id}/images`, {}, { Images: urls });
  }
  await t.admin.from("ecommerce_products").update({ last_published_at: new Date().toISOString(), status: "publicado" }).eq("id", listingId);
  return { fotos };
}
