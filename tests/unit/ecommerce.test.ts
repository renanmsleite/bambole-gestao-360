import { describe, it, expect } from "vitest";
import { buildAuthUrl, couponToTray, matchLocal, normalizeApiAddress, normalizeCategory, normalizeCoupon, normalizeOrder, parseList, parseNotification, parseTokenResponse, trackingToTray, trayDateTime } from "@/lib/ecommerce/tray";
import { buildFacts, commonPrefix, guardSuggestion, ruleSuggestion, slugify, sortSizes, stripUnsupported, unsupportedClaims } from "@/lib/ecommerce/content";
import { fitRect, imageSize, photoFileName, qualityWarnings } from "@/lib/ecommerce/image";

describe("Tray: autenticação e listas", () => {
  it("monta a URL de autorização e normaliza o endereço da API", () => {
    expect(buildAuthUrl("https://www.voudebambole.com.br/", "ck", "https://app.test/api/cb")).toBe("https://www.voudebambole.com.br/auth.php?response_type=code&consumer_key=ck&callback=https%3A%2F%2Fapp.test%2Fapi%2Fcb");
    expect(normalizeApiAddress("www.voudebambole.com.br/web_api/")).toBe("https://www.voudebambole.com.br/web_api");
    expect(normalizeApiAddress("http://loja.commercesuite.com.br/web_api")).toBe("https://loja.commercesuite.com.br/web_api");
    expect(normalizeApiAddress("https://evil.test/outra")).toBeNull();
  });
  it("lê a resposta de token com expirações em horário de Brasília", () => {
    expect(parseTokenResponse({ code: 200, access_token: "AT", refresh_token: "RT", date_expiration_access_token: "2026-12-01 13:00:00", date_expiration_refresh_token: "2026-12-31 10:00:00", store_id: "391250", api_host: "https://x/web_api" }))
      .toEqual({ access_token: "AT", refresh_token: "RT", expires_at: "2026-12-01T13:00:00-03:00", refresh_expires_at: "2026-12-31T10:00:00-03:00", store_id: "391250", api_host: "https://x/web_api" });
    expect(parseTokenResponse({ code: 401, message: "Erro" })).toBeNull();
  });
  it("lista paginada e notificação", () => {
    const l = parseList({ paging: { total: 120, page: 2, limit: 50 }, Orders: [{ Order: { id: "1" } }, { Order: { id: "2" } }] }, "Orders", "Order");
    expect(l).toEqual({ items: [{ id: "1" }, { id: "2" }], total: 120, page: 2, limit: 50 });
    expect(parseNotification(new URLSearchParams("seller_id=391250&scope_name=Order&scope_id=5001&act=update&app_code=x"))).toEqual({ seller_id: "391250", scope_name: "order", scope_id: "5001", act: "update" });
    expect(parseNotification(new URLSearchParams("seller_id=1"))).toBeNull();
    expect(trayDateTime("2026-11-20", "14:05:00")).toBe("2026-11-20T14:05:00-03:00");
    expect(trayDateTime("0000-00-00")).toBeNull();
  });
});

describe("Tray: pedido completo", () => {
  const raw = { Order: { id: "5001", status: "a enviar", date: "2026-11-20", hour: "14:05:00", session_id: "abc", partial_total: "250.00", discount: "10.00", shipment_value: "20.00", total: "260.00",
    payment_method: "Pix", installment: "1", shipment: "Correios PAC", sending_code: "", sending_date: "0000-00-00", discount_coupon: "natal10",
    Customer: { name: "Maria Silva", email: "MARIA@EX.COM", cpf: "52998224725", cellphone: "16999990000", CustomerAddresses: [{ CustomerAddress: { city: "Jaboticabal", state: "sp", address: "Rua X" } }] },
    ProductsSold: [{ ProductsSold: { product_id: "70", variant_id: "777", name: "Vestido Azul 4", reference: "VES-AZ-4", quantity: "2", price: "100.00", cost_price: "0.00" } },
      { ProductsSold: { product_id: "71", variant_id: "0", name: "Body", ean: "789", quantity: "1", price: "50.00", cost_price: "15.00" } }] } };
  it("converte valores e itens e não guarda CPF, telefone nem endereço", () => {
    const n = normalizeOrder(raw)!;
    expect(n.order).toMatchObject({ external_id: "5001", status: "A ENVIAR", ordered_at: "2026-11-20T14:05:00-03:00", customer_email: "maria@ex.com", customer_city: "Jaboticabal", customer_state: "SP",
      subtotal: 250, discount: 10, shipping_charged: 20, total: 260, payment_method: "Pix", installments: 1, coupon_code: "natal10", tracking_code: null, shipped_at: null });
    expect(n.items).toEqual([
      { external_product_id: "70", external_variant_id: "777", name: "Vestido Azul 4", sku: "VES-AZ-4", quantity: 2, price: 100, cost_price: null },
      { external_product_id: "71", external_variant_id: null, name: "Body", sku: "789", quantity: 1, price: 50, cost_price: 15 }]);
    const s = JSON.stringify(n);
    for (const pii of ["52998224725", "16999990000", "Rua X"]) expect(s).not.toContain(pii);
  });
});

describe("Tray: cupons, categorias, envio e pareamento", () => {
  it("cupons nos dois sentidos", () => {
    expect(normalizeCoupon({ DiscountCoupon: { id: "9", code: "natal 10", type: "%", value: "10.00", starts_at: "2026-12-01", ends_at: "0000-00-00", value_start: "100.00", usage_counter_limit: "0" } }))
      .toEqual({ tray_coupon_id: "9", code: "NATAL10", description: null, kind: "percentual", value: 10, min_order_value: 100, starts_on: "2026-12-01", ends_on: null, usage_limit: null });
    expect(couponToTray({ code: "FRETE", description: null, kind: "frete_gratis", value: 5, min_order_value: null, starts_on: null, ends_on: "2026-12-31", usage_limit: 50 }).DiscountCoupon)
      .toMatchObject({ code: "FRETE", type: "$", value: 0, ends_at: "2026-12-31", usage_counter_limit: 50, freight_application: 1 });
  });
  it("categoria, rastreio e pareamento por SKU/EAN sem ambiguidade", () => {
    expect(normalizeCategory({ Category: { id: "3", parent_id: "0", name: "Bebê" } })).toEqual({ tray_category_id: "3", tray_parent_id: null, name: "Bebê", description: null });
    expect(trackingToTray({ tracking_code: "BR1", tracking_url: null, shipped_at: "2026-11-21" })).toEqual({ Order: { sending_code: "BR1", sending_date: "2026-11-21" } });
    const local = [{ id: "a", sku: "VES-AZ-4", barcode: null }, { id: "b", sku: "X", barcode: "789" }, { id: "c", sku: "DUP", barcode: null }, { id: "d", sku: "dup", barcode: null }];
    expect(matchLocal({ reference: "ves-az-4", ean: null }, local)).toBe("a");
    expect(matchLocal({ reference: null, ean: "789" }, local)).toBe("b");
    expect(matchLocal({ reference: "DUP", ean: null }, local)).toBeNull();
  });
});

describe("conteúdo com IA: nada além do cadastro", () => {
  const facts = buildFacts({ names: ["Vestido Floral Azul 4", "Vestido Floral Rosa 6"], brand: "Kyly", category: "Menina", colors: ["Azul", "Rosa", "Azul"], sizes: ["6", "4", "RN"], description: "Vestido com babado na barra." });
  it("monta os fatos a partir do cadastro", () => {
    expect(facts).toEqual({ nome: "Vestido Floral", marca: "Kyly", categoria: "Menina", cores: "Azul, Rosa", tamanhos: "RN, 4, 6", descricao_cadastrada: "Vestido com babado na barra." });
    expect(commonPrefix(["Body Liso"])).toBe("Body Liso");
    expect(sortSizes(["G", "P", "10", "2", "M"])).toEqual(["P", "M", "G", "2", "10"]);
  });
  it("detecta e remove composição, tecido e medidas inventados", () => {
    expect(unsupportedClaims("Feito em 100% algodão, com 45 cm de comprimento.", facts)).toEqual(expect.arrayContaining(["algodão", "100%", "45 cm"]));
    expect(unsupportedClaims("Vestido com babado na barra, da Kyly.", facts)).toEqual([]);
    expect(stripUnsupported("Lindo vestido da Kyly. Tecido em malha macia. Tem babado na barra.", facts))
      .toEqual({ text: "Lindo vestido da Kyly. Tem babado na barra.", removed: ["Tecido em malha macia."] });
  });
  it("a checagem final descarta características sem fonte e relacionados fora do catálogo", () => {
    const g = guardSuggestion({ nome: "Vestido Floral Kyly", descricao: "Vestido da Kyly em algodão orgânico. Disponível em Azul e Rosa.", titulo_seo: "Vestido Floral Kyly | Menina | Bambolê Moda Infantil Jaboticabal SP",
      meta_description: "Vestido Floral Kyly.", caracteristicas: [{ label: "Marca", value: "Kyly", fonte: "marca" }, { label: "Composição", value: "100% algodão", fonte: "composicao" }, { label: "Cor", value: "Verde", fonte: "cores" }],
      relacionados: ["p1", "inventado"] }, facts, ["p1", "p2"]);
    expect(g.content.descricao).toBe("Disponível em Azul e Rosa.");
    expect(g.content.caracteristicas).toEqual([{ label: "Marca", value: "Kyly", fonte: "marca" }]);
    expect(g.content.relacionados).toEqual(["p1"]);
    expect(g.content.titulo_seo.length).toBeLessThanOrEqual(65);
    expect(g.warnings.join(" ")).toMatch(/algodão/);
    expect(g.warnings.join(" ")).toMatch(/Composição/);
  });
  it("sem IA, o texto por regras usa só os fatos e passa na checagem", () => {
    const r = ruleSuggestion(facts, ["p1"]);
    expect(r.nome).toBe("Vestido Floral Kyly");
    expect(unsupportedClaims(r.descricao + " " + r.meta_description, facts)).toEqual([]);
    expect(guardSuggestion(r, facts, ["p1"]).warnings).toEqual([]);
    expect(slugify("Vestido Floral — Kyly!")).toBe("vestido-floral-kyly");
  });
});

describe("fotos 1000x1000", () => {
  it("encaixa com margem ou preenche com foco", () => {
    expect(fitRect(2000, 1000, "contain")).toEqual({ sx: 0, sy: 0, sw: 2000, sh: 1000, dx: 40, dy: 270, dw: 920, dh: 460 });
    expect(fitRect(2000, 1000, "cover", 0.5)).toEqual({ sx: 500, sy: 0, sw: 1000, sh: 1000, dx: 0, dy: 0, dw: 1000, dh: 1000 });
    expect(fitRect(2000, 1000, "cover", 0)).toMatchObject({ sx: 0 });
    expect(fitRect(2000, 1000, "cover", 1)).toMatchObject({ sx: 1000 });
  });
  it("nome padronizado e avisos de qualidade", () => {
    expect(photoFileName("Vestido Floral", "Azul Bebê", 3)).toBe("vestido-floral-azul-bebe-03.jpg");
    expect(qualityWarnings(600, 900, 1000)[0]).toMatch(/Resolução baixa/);
    expect(qualityWarnings(3000, 1000, 1000)[0]).toMatch(/alongada/);
  });
  it("lê dimensões de PNG e JPEG pelo cabeçalho", () => {
    const png = new Uint8Array(32); png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]); png.set([0, 0, 3, 0xe8], 16); png.set([0, 0, 3, 0xe8], 20);
    expect(imageSize(png)).toEqual({ width: 1000, height: 1000, type: "png" });
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x03, 0xe8, 0x03, 0xe8, 0x03, 0, 0, 0, 0, 0, 0]);
    expect(imageSize(jpg)).toEqual({ width: 1000, height: 1000, type: "jpeg" });
    expect(imageSize(new Uint8Array([1, 2, 3]))).toBeNull();
  });
});
