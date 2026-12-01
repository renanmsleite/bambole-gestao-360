import { describe, it, expect, beforeAll } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { createTestDb, createUser, asUser } from "./setup";

let db: PGlite;
let owner: string, adm: string, fin: string, mkt: string, vend: string, org: string, unit: string, pVest: string, pBody: string;
type Row = Record<string, any>;
const q1 = async (tx: Transaction, sql: string, p: unknown[] = []) => (await tx.query<Row>(sql, p)).rows[0]!;
const as = <T>(u: string, fn: (tx: Transaction) => Promise<T>) => asUser(db, u, fn);
const count = (u: string, sql: string, p: unknown[] = []) => as(u, async (tx) => (await q1(tx, `select count(*)::int n from (${sql}) x`, p)).n as number);
const raw = async (sql: string, p: unknown[] = []) => (await db.query<Row>(sql, p)).rows;
const stock = async (product: string) => (await raw(`select quantity from stock_levels where product_id = $1 and unit_id = $2`, [product, unit]))[0]?.quantity ?? 0;

beforeAll(async () => {
  db = await createTestDb();
  owner = await createUser(db, "dona@ec.test", "Dona");
  adm = await createUser(db, "adm@ec.test", "Adm");
  fin = await createUser(db, "fin@ec.test", "Fin");
  mkt = await createUser(db, "mkt@ec.test", "Mkt");
  vend = await createUser(db, "vend@ec.test", "Vend");
  org = await as(owner, async (tx) => (await q1(tx, `select public.create_organization('Bambolê EC') id`)).id);
  await as(owner, async (tx) => {
    for (const [u, r] of [[adm, "administrador"], [fin, "financeiro"], [mkt, "marketing"], [vend, "vendedor"]]) await tx.query(`select public.add_member($1, $2, $3)`, [org, u, r]);
    unit = (await q1(tx, `select id from units where org_id = $1`, [org])).id;
    pVest = (await q1(tx, `insert into products (org_id, sku, name, cost_price, sale_price, model_code, color, size) values ($1, 'VES-AZ-4', 'Vestido Azul', 40, 100, 'VES', 'Azul', '4') returning id`, [org])).id;
    pBody = (await q1(tx, `insert into products (org_id, sku, name, cost_price, sale_price) values ($1, 'BODY-1', 'Body Liso', 15, 50) returning id`, [org])).id;
    await tx.query(`insert into product_external_refs (org_id, product_id, source, external_id) values ($1, $2, 'tray', 'v:777')`, [org, pVest]);
    await tx.query(`select 1`);
    await tx.query(`insert into ecommerce_settings (org_id, stock_unit_id, stock_reserve, payment_fees) values ($1, $2, 1, '{"Pix": 1, "Cartão de crédito": 4.5}')`, [org, unit]);
  });
  await raw(`select public.apply_stock($1, $2, $3, 10, 'entrada', null, null)`, [org, unit, pVest]);
  await raw(`select public.apply_stock($1, $2, $3, 5, 'entrada', null, null)`, [org, unit, pBody]);
});

const order = (status: string, extra: Row = {}) => ({ external_id: "5001", session_id: "sess-1", status, ordered_at: "2026-11-20T14:00:00-03:00", customer_name: "Maria", customer_email: "MARIA@EX.COM",
  customer_state: "sp", subtotal: 250, discount: 10, shipping_charged: 20, total: 260, payment_method: "Pix", coupon_code: "natal10", ...extra });
const items = [{ external_product_id: "70", external_variant_id: "777", name: "Vestido Azul 4", sku: "X", quantity: 2, price: 100, cost_price: 0 },
  { external_product_id: "71", external_variant_id: "", name: "Body Liso", sku: "BODY-1", quantity: 1, price: 50 }, { external_product_id: "99", name: "Item sem cadastro", quantity: 1, price: 0 }];

describe("e-commerce: segurança da conexão", () => {
  it("tokens nunca são legíveis por usuários; funções de sincronização são só do servidor", async () => {
    await raw(`insert into ecommerce_credentials (org_id, access_token, refresh_token) values ($1, 'segredo', 'r')`, [org]);
    await raw(`insert into ecommerce_connections (org_id, status, store_id) values ($1, 'conectado', '123')`, [org]);
    expect(await count(owner, `select 1 from ecommerce_credentials`)).toBe(0);
    expect(await count(mkt, `select 1 from ecommerce_connections`)).toBe(1);
    expect(await count(vend, `select 1 from ecommerce_connections`)).toBe(0);
    await expect(as(owner, (tx) => tx.query(`select public.ecommerce_upsert_order($1, '{}'::jsonb, '[]'::jsonb)`, [org]))).rejects.toThrow(/permission denied/);
    await expect(as(owner, (tx) => tx.query(`update ecommerce_connections set status = 'desconectado'`))).resolves.toBeDefined();
    expect((await raw(`select status from ecommerce_connections where org_id = $1`, [org]))[0]!.status).toBe("conectado");
  });
});

describe("e-commerce: pedidos e estoque", () => {
  it("aguardando pagamento não mexe no estoque; pago baixa uma única vez; cancelado estorna", async () => {
    await raw(`insert into ecommerce_carts (org_id, session_id, first_seen_at, last_seen_at) values ($1, 'sess-1', '2026-11-20 10:00-03', '2026-11-20 10:00-03'), ($1, 'sess-2', '2026-11-19 10:00-03', '2026-11-19 10:00-03')`, [org]);
    let r = (await raw(`select public.ecommerce_upsert_order($1, $2::jsonb, $3::jsonb) r`, [org, JSON.stringify(order("AGUARDANDO PAGAMENTO")), JSON.stringify(items)]))[0]!.r;
    expect(r).toMatchObject({ itens_sem_vinculo: 1, estoque: "sem_alteracao" });
    expect(await stock(pVest)).toBe(10);
    r = (await raw(`select public.ecommerce_upsert_order($1, $2::jsonb, $3::jsonb) r`, [org, JSON.stringify(order("A ENVIAR")), JSON.stringify(items)]))[0]!.r;
    expect(r.estoque).toBe("baixado");
    expect([await stock(pVest), await stock(pBody)]).toEqual([8, 4]);
    r = (await raw(`select public.ecommerce_upsert_order($1, $2::jsonb, $3::jsonb) r`, [org, JSON.stringify(order("ENVIADO", { tracking_code: "BR123" })), JSON.stringify(items)]))[0]!.r;
    expect(r.estoque).toBe("sem_alteracao");
    expect(await stock(pVest)).toBe(8);
    const o = (await raw(`select status_group, customer_email, customer_state, coupon_code, payment_fee::float, tracking_code from ecommerce_orders where org_id = $1`, [org]))[0];
    expect(o).toEqual({ status_group: "enviado", customer_email: "maria@ex.com", customer_state: "SP", coupon_code: "NATAL10", payment_fee: 2.6, tracking_code: "BR123" });
    expect((await raw(`select converted_order_id is not null c from ecommerce_carts where session_id = 'sess-1'`))[0]!.c).toBe(true);
    const mov = await raw(`select count(*)::int n from stock_movements where ref_type = 'ecommerce_order' and reason = 'venda'`);
    expect(mov[0]!.n).toBe(2);
  });

  it("na tela, só custo real do frete e rastreio são editáveis", async () => {
    await expect(as(mkt, (tx) => tx.query(`update ecommerce_orders set total = 1 where org_id = $1`, [org]))).rejects.toThrow(/vêm da loja virtual/);
    await as(mkt, (tx) => tx.query(`update ecommerce_orders set shipping_cost = 18.5 where org_id = $1`, [org]));
    expect((await raw(`select shipping_cost::float c from ecommerce_orders where org_id = $1`, [org]))[0]!.c).toBe(18.5);
  });

  it("estoque a publicar desconta a reserva e só lista o que mudou", async () => {
    const ep = (await raw(`insert into ecommerce_products (org_id, group_key, title, tray_product_id) values ($1, 'VES', 'Vestido Azul', '70') returning id`, [org]))[0]!.id;
    await raw(`insert into ecommerce_product_variants (product_id, ecommerce_product_id, org_id, tray_variant_id) values ($1, $2, $3, '777')`, [pVest, ep, org]);
    let push = await raw(`select tray_variant_id, stock from ecommerce_stock_to_push($1)`, [org]);
    expect(push).toEqual([{ tray_variant_id: "777", stock: 7 }]);
    await raw(`update ecommerce_product_variants set last_pushed_stock = 7 where product_id = $1`, [pVest]);
    push = await raw(`select * from ecommerce_stock_to_push($1)`, [org]);
    expect(push).toHaveLength(0);
  });

  it("indicadores: faturamento, ticket, conversão, abandono, rentabilidade e mais vendidos", async () => {
    await as(mkt, (tx) => tx.query(`insert into ecommerce_traffic (org_id, day, sessions) values ($1, '2026-11-20', 50)`, [org]));
    const d = await as(mkt, async (tx) => (await q1(tx, `select get_ecommerce_dashboard($1, '2026-11-01', '2026-11-30') d`, [org])).d);
    expect(d).toMatchObject({ faturamento: 260, pedidos: 1, ticket_medio: 260, sessoes: 50, conversao: 2, carrinhos_abandonados: 1, carrinhos_convertidos: 1, abandono: 50,
      frete_custo: 18.5, taxas_pagamento: 2.6, cmv: 95, itens_sem_custo: 1, lucro_bruto: 143.9, rentabilidade_completa: false });
    expect(d.mais_vendidos[0]).toMatchObject({ nome: "Vestido Azul 4", qtd: 2, receita: 200 });
    await expect(as(vend, (tx) => tx.query(`select get_ecommerce_dashboard($1, '2026-11-01', '2026-11-30')`, [org]))).rejects.toThrow(/Sem permissão/);
  });

  it("cancelamento depois da baixa devolve o estoque", async () => {
    const r = (await raw(`select public.ecommerce_upsert_order($1, $2::jsonb, $3::jsonb) r`, [org, JSON.stringify(order("CANCELADO")), JSON.stringify(items)]))[0]!.r;
    expect(r.estoque).toBe("estornado");
    expect([await stock(pVest), await stock(pBody)]).toEqual([10, 5]);
  });

  it("fotos: padrão 1000x1000 calculado pelo banco; conteúdo exige permissão", async () => {
    const ep = (await raw(`select id from ecommerce_products where org_id = $1`, [org]))[0]!.id;
    await as(mkt, (tx) => tx.query(`insert into ecommerce_photos (org_id, ecommerce_product_id, storage_path, file_name, width, height) values ($1, $2, $3, 'a.jpg', 1000, 1000), ($1, $2, $4, 'b.jpg', 1200, 800)`,
      [org, ep, `${org}/a.jpg`, `${org}/b.jpg`]));
    expect((await raw(`select array_agg(standard_ok order by file_name) s from ecommerce_photos`))[0]!.s).toEqual([true, false]);
    await expect(as(vend, (tx) => tx.query(`insert into ecommerce_categories (org_id, name, slug) values ($1, 'Bebê', 'bebe')`, [org]))).rejects.toThrow(/row-level security/);
    await as(mkt, (tx) => tx.query(`insert into ecommerce_categories (org_id, name, slug) values ($1, 'Bebê', 'bebe')`, [org]));
  });
});

describe("Biblioteca: permissões efetivas", () => {
  let pub: string, contratos: string, sub: string, fPub: string, fContrato: string, fPriv: string;
  beforeAll(async () => {
    await as(adm, async (tx) => {
      pub = (await q1(tx, `insert into library_folders (org_id, name, department) values ($1, 'Marketing', 'marketing') returning id`, [org])).id;
      contratos = (await q1(tx, `insert into library_folders (org_id, name, restricted, allowed_roles) values ($1, 'Contratos', true, '{financeiro}') returning id`, [org])).id;
      sub = (await q1(tx, `insert into library_folders (org_id, parent_id, name) values ($1, $2, 'Fornecedores') returning id`, [org, contratos])).id;
      fContrato = (await q1(tx, `insert into library_files (org_id, folder_id, title, category) values ($1, $2, 'Contrato Kyly', 'contrato') returning id`, [org, sub])).id;
      fPub = (await q1(tx, `insert into library_files (org_id, folder_id, title, category, tags) values ($1, $2, 'Catálogo Verão', 'catalogo', '{Verão, Kyly ,kyly}') returning id`, [org, pub])).id;
      fPriv = (await q1(tx, `insert into library_files (org_id, folder_id, title, category, private, allowed_users) values ($1, $2, 'Briefing confidencial', 'documento', true, $3::uuid[]) returning id`, [org, pub, [mkt]])).id;
      for (const [f, n] of [[fContrato, "k.pdf"], [fPub, "cat.pdf"], [fPriv, "b.pdf"]]) await tx.query(`insert into library_file_versions (file_id, storage_path, file_name, size_bytes) values ($1, $2, $3, 100)`, [f, `${org}/${f}/1-${n}`, n]);
    });
  });

  it("pasta restrita (e subpastas) só para os perfis liberados e a gestão", async () => {
    expect(await count(vend, `select 1 from library_folders`)).toBe(1);
    expect(await count(fin, `select 1 from library_folders`)).toBe(3);
    expect(await count(vend, `select 1 from library_files where id = $1`, [fContrato])).toBe(0);
    expect(await count(fin, `select 1 from library_files where id = $1`, [fContrato])).toBe(1);
    expect(await count(vend, `select 1 from library_file_versions where file_id = $1`, [fContrato])).toBe(0);
    const p = `${org}/${fContrato}/1-k.pdf`;
    expect(await as(vend, async (tx) => (await q1(tx, `select public.library_path_readable($1) v`, [p])).v)).toBe(false);
    expect(await as(fin, async (tx) => (await q1(tx, `select public.library_path_readable($1) v`, [p])).v)).toBe(true);
  });

  it("arquivo privado: só responsável, pessoas liberadas e gestão", async () => {
    expect(await count(vend, `select 1 from library_files where id = $1`, [fPriv])).toBe(0);
    expect(await count(fin, `select 1 from library_files where id = $1`, [fPriv])).toBe(0);
    expect(await count(mkt, `select 1 from library_files where id = $1`, [fPriv])).toBe(1);
    expect(await count(owner, `select 1 from library_files where id = $1`, [fPriv])).toBe(1);
  });

  it("criar exige permissão; marketing não altera permissões de pasta alheia; ninguém cria ciclo", async () => {
    await expect(as(vend, (tx) => tx.query(`insert into library_files (org_id, folder_id, title, category) values ($1, $2, 'x', 'outro')`, [org, pub]))).rejects.toThrow(/row-level security/);
    await expect(as(mkt, (tx) => tx.query(`insert into library_files (org_id, folder_id, title, category) values ($1, $2, 'x', 'outro')`, [org, contratos]))).rejects.toThrow(/não tem acesso/);
    await as(mkt, (tx) => tx.query(`insert into library_files (org_id, folder_id, title, category) values ($1, $2, 'Arte Natal', 'arte')`, [org, pub]));
    await expect(as(adm, (tx) => tx.query(`update library_folders set parent_id = $1 where id = $2`, [sub, contratos]))).rejects.toThrow(/dentro dela mesma/);
  });

  it("versões numeradas, versão atual, restauração e histórico de alterações", async () => {
    await as(adm, (tx) => tx.query(`insert into library_file_versions (file_id, storage_path, file_name, size_bytes, note) values ($1, $2, 'cat-v2.pdf', 200, 'Preços atualizados')`, [fPub, `${org}/${fPub}/2-cat-v2.pdf`]));
    const f = (await raw(`select f.file_name, v.version_no from library_files f join library_file_versions v on v.id = f.current_version_id where f.id = $1`, [fPub]))[0];
    expect(f).toEqual({ file_name: "cat-v2.pdf", version_no: 2 });
    const v1 = (await raw(`select id from library_file_versions where file_id = $1 and version_no = 1`, [fPub]))[0]!.id;
    await as(adm, (tx) => tx.query(`select library_restore_version($1)`, [v1]));
    expect((await raw(`select file_name from library_files where id = $1`, [fPub]))[0]!.file_name).toBe("cat.pdf");
    await as(adm, (tx) => tx.query(`update library_files set title = 'Catálogo Verão 2027' where id = $1`, [fPub]));
    await as(adm, (tx) => tx.query(`update library_files set folder_id = $1 where id = $2`, [contratos, fPub]));
    await as(fin, (tx) => tx.query(`select library_log($1, 'baixado')`, [fPub]));
    const acts = (await raw(`select action from library_activity where file_id = $1 order by at, action`, [fPub])).map((r) => r.action);
    expect(acts).toEqual(expect.arrayContaining(["criado", "nova_versao", "versao_restaurada", "editado", "movido", "baixado"]));
    await expect(as(vend, (tx) => tx.query(`select library_log($1, 'baixado')`, [fPub]))).rejects.toThrow(/Sem acesso/);
    expect(await count(vend, `select 1 from library_activity where file_id = $1`, [fPub])).toBe(0);
  });

  it("busca sem acento e etiquetas normalizadas", async () => {
    const r = await as(fin, (tx) => tx.query<Row>(`select title, tags from library_files where search_norm like '%' || public.library_norm($1) || '%'`, ["catalogo verao"]));
    expect(r.rows).toEqual([{ title: "Catálogo Verão 2027", tags: ["kyly", "verão"] }]);
  });
});
