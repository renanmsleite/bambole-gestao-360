/**
 * Tray (Commerce Suite) — conversão dos formatos da API para o modelo interno.
 * Referência: developers.tray.com.br (API v1, `{api_address}` = `https://{loja}/web_api`).
 * - Autenticação: POST {api_address}/auth (consumer_key, consumer_secret, code);
 *   renovação: GET {api_address}/auth?refresh_token=...
 * - Todas as chamadas levam ?access_token=...; limite de 180 req/min e 10 mil/dia por loja.
 * - Listagens paginadas (limit até 50).
 * - Notificações: POST x-www-form-urlencoded com seller_id, scope_name, scope_id, act; responder 200.
 */

export const TRAY_PAGE_LIMIT = 50;
export const TRAY_MIN_INTERVAL_MS = 350; // ~170 req/min, abaixo do limite de 180

const str = (v: unknown): string | null => (v === null || v === undefined || v === "" ? null : String(v).trim() || null);
const num = (v: unknown): number => { const n = Number(String(v ?? "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };
const numOrNull = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null);

/** Datas da Tray vêm como "AAAA-MM-DD" + "HH:MM:SS" no horário de Brasília. */
export function trayDateTime(date: unknown, hour?: unknown): string | null {
  const d = str(date); if (!d || !/^\d{4}-\d{2}-\d{2}/.test(d) || d.startsWith("0000")) return null;
  const h = str(hour) && /^\d{2}:\d{2}(:\d{2})?$/.test(String(hour)) ? String(hour).padEnd(8, ":00").slice(0, 8) : d.length > 10 ? d.slice(11, 19) : "00:00:00";
  return `${d.slice(0, 10)}T${h}-03:00`;
}

export function buildAuthUrl(storeUrl: string, consumerKey: string, callback: string): string {
  const base = storeUrl.replace(/\/+$/, "");
  const u = new URL(`${base}/auth.php`);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("consumer_key", consumerKey);
  u.searchParams.set("callback", callback);
  return u.toString();
}
/** Normaliza o endereço da API retornado no callback (com ou sem protocolo/barra final). */
export function normalizeApiAddress(v: string): string | null {
  const t = v.trim().replace(/\/+$/, "");
  const withProto = /^https?:\/\//.test(t) ? t.replace(/^http:/, "https:") : `https://${t}`;
  try { const u = new URL(withProto); if (!u.pathname.endsWith("/web_api")) return null; return `${u.origin}${u.pathname}`; } catch { return null; }
}

export type TrayTokens = { access_token: string; refresh_token: string | null; expires_at: string | null; refresh_expires_at: string | null; store_id: string | null; api_host: string | null };
export function parseTokenResponse(j: Record<string, unknown>): TrayTokens | null {
  const at = str(j.access_token);
  if (!at) return null;
  const exp = (v: unknown) => { const s = str(v); return s && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s) ? `${s.replace(" ", "T")}-03:00` : null; };
  return { access_token: at, refresh_token: str(j.refresh_token), expires_at: exp(j.date_expiration_access_token), refresh_expires_at: exp(j.date_expiration_refresh_token),
    store_id: str(j.store_id), api_host: str(j.api_host) };
}

/** Extrai a lista e a paginação: {"paging":{total,page,limit},"Orders":[{"Order":{...}}]} */
export function parseList<T = Record<string, unknown>>(j: Record<string, unknown>, listKey: string, itemKey: string): { items: T[]; total: number; page: number; limit: number } {
  const list = (j[listKey] as Record<string, unknown>[] | undefined) ?? [];
  const paging = (j.paging as Record<string, unknown> | undefined) ?? {};
  return { items: list.map((x) => (x[itemKey] ?? x) as T), total: num(paging.total), page: num(paging.page) || 1, limit: num(paging.limit) || list.length };
}

export type NormalizedOrder = {
  order: { external_id: string; session_id: string | null; status: string; ordered_at: string; customer_name: string | null; customer_email: string | null; customer_city: string | null;
    customer_state: string | null; subtotal: number; discount: number; shipping_charged: number; total: number; payment_method: string | null; installments: number | null;
    coupon_code: string | null; shipment_method: string | null; tracking_code: string | null; tracking_url: string | null; shipped_at: string | null };
  items: { external_product_id: string | null; external_variant_id: string | null; name: string; sku: string | null; quantity: number; price: number; cost_price: number | null }[];
};

/**
 * Converte o pedido completo (GET /orders/:id/complete) no formato interno.
 * Minimização (LGPD): guarda nome, e-mail, cidade e UF; não guarda CPF, telefone nem endereço completo.
 */
export function normalizeOrder(raw: Record<string, unknown>): NormalizedOrder | null {
  const o = ((raw.Order as Record<string, unknown>) ?? raw);
  const id = str(o.id);
  if (!id) return null;
  const c = (o.Customer as Record<string, unknown>) ?? {};
  const addr = ((c.CustomerAddresses as Record<string, unknown>[] | undefined)?.[0]?.CustomerAddress as Record<string, unknown> | undefined) ?? (o.CustomerAddress as Record<string, unknown> | undefined) ?? {};
  const sold = (o.ProductsSold as Record<string, unknown>[] | undefined) ?? [];
  const payment = (o.Payment as Record<string, unknown>[] | undefined)?.[0]?.Payment as Record<string, unknown> | undefined;
  const coupon = o.DiscountCoupon as Record<string, unknown> | undefined;
  const items = sold.map((x) => (x.ProductsSold ?? x) as Record<string, unknown>).map((p) => ({
    external_product_id: str(p.product_id), external_variant_id: str(p.variant_id) === "0" ? null : str(p.variant_id),
    name: (str(p.name) ?? str(p.original_name) ?? "Item").slice(0, 200), sku: str(p.reference) ?? str(p.ean),
    quantity: Math.max(1, Math.round(num(p.quantity))), price: num(p.price), cost_price: numOrNull(p.cost_price) || null,
  }));
  return {
    order: {
      external_id: id, session_id: str(o.session_id), status: (str(o.status) ?? "DESCONHECIDO").toUpperCase(), ordered_at: trayDateTime(o.date, o.hour) ?? new Date().toISOString(),
      customer_name: str(c.name), customer_email: str(c.email)?.toLowerCase() ?? null, customer_city: str(addr.city) ?? str(c.city),
      customer_state: (str(addr.state) ?? str(c.state))?.toUpperCase().slice(0, 2) ?? null,
      subtotal: num(o.partial_total), discount: num(o.discount), shipping_charged: num(o.shipment_value), total: num(o.total),
      payment_method: str(o.payment_method) ?? str(o.payment_form) ?? str(payment?.method), installments: numOrNull(o.installment) ?? numOrNull(payment?.plots),
      coupon_code: str(coupon?.code) ?? str(o.discount_coupon), shipment_method: str(o.shipment),
      tracking_code: str(o.sending_code), tracking_url: str(o.tracking_url) && /^https?:\/\//.test(String(o.tracking_url)) ? String(o.tracking_url) : null,
      shipped_at: str(o.sending_date) && /^\d{4}-\d{2}-\d{2}$/.test(String(o.sending_date)) && !String(o.sending_date).startsWith("0000") ? String(o.sending_date) : null,
    },
    items,
  };
}

export type NormalizedCoupon = { tray_coupon_id: string; code: string; description: string | null; kind: "percentual" | "valor" | "frete_gratis"; value: number; min_order_value: number | null;
  starts_on: string | null; ends_on: string | null; usage_limit: number | null };
/** DiscountCoupon: type "%" ou "$"; frete grátis quando freight_application indica (ou valor zero com relação de frete). */
export function normalizeCoupon(raw: Record<string, unknown>): NormalizedCoupon | null {
  const c = ((raw.DiscountCoupon as Record<string, unknown>) ?? raw);
  const id = str(c.id), code = str(c.code)?.toUpperCase().replace(/[^A-Z0-9_-]/g, "");
  if (!id || !code || code.length < 3) return null;
  const type = str(c.type);
  const freeShipping = ["1", "true"].includes(String(c.freight_application ?? "").toLowerCase()) && num(c.value) === 0;
  const d = (v: unknown) => { const s = str(v); return s && /^\d{4}-\d{2}-\d{2}/.test(s) && !s.startsWith("0000") ? s.slice(0, 10) : null; };
  return { tray_coupon_id: id, code: code.slice(0, 30), description: str(c.description), kind: freeShipping ? "frete_gratis" : type === "%" ? "percentual" : "valor",
    value: num(c.value), min_order_value: numOrNull(c.value_start) || null, starts_on: d(c.starts_at), ends_on: d(c.ends_at), usage_limit: numOrNull(c.usage_counter_limit) || null };
}
/** Formato para POST/PUT /discount_coupons. */
export function couponToTray(c: { code: string; description: string | null; kind: string; value: number; min_order_value: number | null; starts_on: string | null; ends_on: string | null; usage_limit: number | null }) {
  return { DiscountCoupon: { code: c.code, description: c.description ?? c.code, type: c.kind === "percentual" ? "%" : "$", value: c.kind === "frete_gratis" ? 0 : c.value,
    starts_at: c.starts_on ?? undefined, ends_at: c.ends_on ?? undefined, value_start: c.min_order_value ?? undefined, usage_counter_limit: c.usage_limit ?? undefined,
    ...(c.kind === "frete_gratis" ? { freight_application: 1 } : {}) } };
}

export function normalizeCategory(raw: Record<string, unknown>) {
  const c = ((raw.Category as Record<string, unknown>) ?? raw);
  const id = str(c.id), name = str(c.name);
  if (!id || !name) return null;
  return { tray_category_id: id, tray_parent_id: str(c.parent_id) === "0" ? null : str(c.parent_id), name: name.slice(0, 80), description: str(c.small_description) };
}

export type TrayVariant = { id: string; product_id: string; reference: string | null; ean: string | null; stock: number };
export function normalizeVariant(raw: Record<string, unknown>): TrayVariant | null {
  const v = ((raw.Variant as Record<string, unknown>) ?? raw);
  const id = str(v.id), pid = str(v.product_id);
  if (!id || !pid) return null;
  return { id, product_id: pid, reference: str(v.reference), ean: str(v.ean), stock: Math.round(num(v.stock)) };
}
export type TrayProduct = { id: string; name: string; reference: string | null; ean: string | null; stock: number; has_variation: boolean; category_id: string | null };
export function normalizeProduct(raw: Record<string, unknown>): TrayProduct | null {
  const p = ((raw.Product as Record<string, unknown>) ?? raw);
  const id = str(p.id);
  if (!id) return null;
  return { id, name: str(p.name) ?? "", reference: str(p.reference), ean: str(p.ean), stock: Math.round(num(p.stock)),
    has_variation: num(p.has_variation) === 1 || ((p.Variant as unknown[] | undefined)?.length ?? 0) > 0, category_id: str(p.category_id) };
}

/** Corpo para atualização de envio do pedido (PUT /orders/:id): só campos de envio. */
export function trackingToTray(t: { tracking_code: string | null; tracking_url: string | null; shipped_at: string | null }) {
  const Order: Record<string, string> = {};
  if (t.tracking_code) Order.sending_code = t.tracking_code;
  if (t.tracking_url) Order.tracking_url = t.tracking_url;
  if (t.shipped_at) Order.sending_date = t.shipped_at;
  return { Order };
}

/** Notificação recebida no webhook (form-urlencoded). */
export function parseNotification(form: URLSearchParams) {
  const seller = form.get("seller_id"), scope = form.get("scope_name"), id = form.get("scope_id"), act = form.get("act");
  if (!seller || !scope || !id || !act) return null;
  return { seller_id: seller.trim(), scope_name: scope.trim().toLowerCase(), scope_id: id.trim(), act: act.trim().toLowerCase() };
}

/** Pareamento de variações da Tray com produtos locais: referência = SKU, depois EAN = código de barras. */
export function matchLocal(v: { reference: string | null; ean: string | null }, local: { id: string; sku: string | null; barcode: string | null }[]): string | null {
  const ref = v.reference?.trim().toUpperCase(), ean = v.ean?.trim();
  if (ref) { const m = local.filter((p) => p.sku?.toUpperCase() === ref); if (m.length === 1) return m[0]!.id; }
  if (ean) { const m = local.filter((p) => p.barcode === ean); if (m.length === 1) return m[0]!.id; }
  return null;
}
