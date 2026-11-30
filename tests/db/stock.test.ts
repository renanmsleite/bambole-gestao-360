import { describe, it, expect, beforeAll } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { createTestDb, createUser, asUser } from "./setup";

let db: PGlite;
let owner: string, seller: string, fin: string;
let org: string, loja: string, deposito: string, kyly: string, lupo: string, supplier: string;
let body4: string, body6: string, meia: string;
type Row = Record<string, any>;
const q1 = async (tx: Transaction, sql: string, p: unknown[] = []) => (await tx.query<Row>(sql, p)).rows[0]!;
const qa = async (tx: Transaction, sql: string, p: unknown[] = []) => (await tx.query<Row>(sql, p)).rows;
const asOwner = <T>(fn: (tx: Transaction) => Promise<T>) => asUser(db, owner, fn);
const op = (tx: Transaction, body: Row) => q1(tx, `select public.register_stock_operation($1::jsonb) id`, [JSON.stringify({ org_id: org, unit_id: loja, ...body })]).then((r) => r.id as string);
const level = (product: string, unit = loja) => asOwner(async (tx) => Number((await q1(tx, `select coalesce((select quantity from stock_levels where product_id = $1 and unit_id = $2), 0) q`, [product, unit])).q));
const ledger = (product: string) => asOwner(async (tx) => Number((await q1(tx, `select coalesce(sum(quantity), 0)::int q from stock_movements where product_id = $1`, [product])).q));
const total = (product: string) => asOwner(async (tx) => Number((await q1(tx, `select coalesce(sum(quantity), 0)::int q from stock_levels where product_id = $1`, [product])).q));
const cost = (product: string) => asOwner(async (tx) => Number((await q1(tx, `select cost_price from products where id = $1`, [product])).cost_price));

beforeAll(async () => {
  db = await createTestDb();
  owner = await createUser(db, "dona@estoque.test", "Dona");
  seller = await createUser(db, "vend@estoque.test", "Vendedora");
  fin = await createUser(db, "fin@estoque.test", "Financeiro");
  org = await asOwner(async (tx) => (await q1(tx, `select public.create_organization('Bambolê Estoque') id`)).id);
  await asOwner(async (tx) => {
    await tx.query(`select public.add_member($1, $2, 'vendedor')`, [org, seller]);
    await tx.query(`select public.add_member($1, $2, 'financeiro')`, [org, fin]);
    loja = (await q1(tx, `select id from units where org_id = $1`, [org])).id;
    deposito = (await q1(tx, `insert into units (org_id, name) values ($1, 'Depósito') returning id`, [org])).id;
    kyly = (await q1(tx, `select id from brands where org_id = $1 and name = 'Kyly'`, [org])).id;
    lupo = (await q1(tx, `select id from brands where org_id = $1 and name = 'Lupo'`, [org])).id;
    supplier = (await q1(tx, `insert into suppliers (org_id, name) values ($1, 'Kyly Indústria') returning id`, [org])).id;
    const p = (sku: string, size: string, brand: string, c: number | null, price: number, model = "BODY-01") =>
      q1(tx, `insert into products (org_id, sku, name, brand_id, size, cost_price, sale_price, model_code, category) values ($1, $2, $3, $4, $5, $6, $7, $8, 'Bodies') returning id`,
        [org, sku, "Body manga longa", brand, size, c, price, model]).then((r) => r.id as string);
    body4 = await p("BD-4", "4", kyly, null, 80);
    body6 = await p("BD-6", "6", kyly, null, 80);
    meia = await p("MEIA-P", "P", lupo, null, 30, "MEIA-01");
  });
});

describe("movimentações rastreáveis e custo médio", () => {
  it("entradas com custo calculam o custo médio ponderado e registram saldo após cada movimento", async () => {
    await asOwner((tx) => op(tx, { kind: "entrada", reason: "compra_avulsa", document: "NF 10", supplier_id: supplier, items: [{ product_id: body4, quantity: 10, unit_cost: 30 }] }));
    await asOwner((tx) => op(tx, { kind: "entrada", reason: "compra_avulsa", items: [{ product_id: body4, quantity: 10, unit_cost: 40 }] }));
    expect(await cost(body4)).toBe(35);
    expect(await level(body4)).toBe(20);
    const mv = await asOwner((tx) => qa(tx, `select quantity, balance_after, unit_cost::float, reason from stock_movements where product_id = $1 order by created_at, balance_after`, [body4]));
    expect(mv).toEqual([{ quantity: 10, balance_after: 10, unit_cost: 30, reason: "entrada" }, { quantity: 10, balance_after: 20, unit_cost: 40, reason: "entrada" }]);
    const opRow = await asOwner((tx) => q1(tx, `select document, items_count, created_by is not null as who from stock_operations where document = 'NF 10'`));
    expect(opRow).toEqual({ document: "NF 10", items_count: 1, who: true });
  });

  it("saída exige motivo e não deixa o saldo ficar negativo", async () => {
    await expect(asOwner((tx) => op(tx, { kind: "saida", items: [{ product_id: body4, quantity: 1 }] }))).rejects.toThrow(/motivo/);
    await expect(asOwner((tx) => op(tx, { kind: "saida", reason: "avaria", items: [{ product_id: body4, quantity: 21 }] }))).rejects.toThrow(/insuficiente/);
    await asOwner((tx) => op(tx, { kind: "saida", reason: "avaria", items: [{ product_id: body4, quantity: 1 }] }));
    expect(await level(body4)).toBe(19);
    expect(await cost(body4)).toBe(35);
  });

  it("reserva reduz o disponível e bloqueia saída e nova reserva acima do disponível", async () => {
    await asUser(db, seller, (tx) => tx.query(`insert into stock_reservations (org_id, unit_id, product_id, quantity, expires_on) values ($1, $2, $3, 15, current_date + 3)`, [org, loja, body4]));
    const a = await asOwner((tx) => q1(tx, `select quantity, reserved, available from v_stock_availability where product_id = $1 and unit_id = $2`, [body4, loja]));
    expect(a).toEqual({ quantity: 19, reserved: 15, available: 4 });
    await expect(asUser(db, seller, (tx) => tx.query(`insert into stock_reservations (org_id, unit_id, product_id, quantity, expires_on) values ($1, $2, $3, 5, current_date + 3)`, [org, loja, body4])))
      .rejects.toThrow(/Disponível: 4/);
    await expect(asOwner((tx) => op(tx, { kind: "transferencia", to_unit_id: deposito, items: [{ product_id: body4, quantity: 5 }] }))).rejects.toThrow(/insuficiente/);
    await asOwner((tx) => tx.query(`update stock_reservations set status = 'cancelada' where product_id = $1`, [body4]));
  });

  it("transferência tira de uma unidade e põe na outra, sem alterar o total nem o custo", async () => {
    await asOwner((tx) => op(tx, { kind: "transferencia", to_unit_id: deposito, items: [{ product_id: body4, quantity: 5 }] }));
    expect([await level(body4), await level(body4, deposito), await total(body4)]).toEqual([14, 5, 19]);
    expect(await cost(body4)).toBe(35);
    await expect(asOwner((tx) => op(tx, { kind: "transferencia", to_unit_id: loja, items: [{ product_id: body4, quantity: 1 }] }))).rejects.toThrow(/destino/);
  });

  it("troca devolve uma peça e retira outra; devolução ao fornecedor baixa estoque", async () => {
    await asOwner((tx) => op(tx, { kind: "entrada", reason: "compra_avulsa", items: [{ product_id: body6, quantity: 3, unit_cost: 36 }] }));
    await asOwner((tx) => op(tx, { kind: "troca", items: [{ product_id: body4, product_out_id: body6, quantity: 1 }] }));
    expect([await level(body4), await level(body6)]).toEqual([15, 2]);
    await asOwner((tx) => op(tx, { kind: "devolucao_fornecedor", supplier_id: supplier, document: "NF dev 5", items: [{ product_id: body6, quantity: 1 }] }));
    expect(await level(body6)).toBe(1);
  });

  it("ajuste exige permissão específica; vendedora não ajusta", async () => {
    await expect(asUser(db, seller, (tx) => op(tx, { kind: "ajuste", reason: "contagem", items: [{ product_id: body4, new_quantity: 50 }] }))).rejects.toThrow(/permissão/);
    await asOwner((tx) => op(tx, { kind: "ajuste", reason: "Peça achada no provador", items: [{ product_id: body4, new_quantity: 16 }] }));
    expect(await level(body4)).toBe(16);
  });

  it("alteração direta de saldo vira movimento de ajuste (nada sem rastro)", async () => {
    await asOwner((tx) => tx.query(`update stock_levels set quantity = quantity - 1 where product_id = $1 and unit_id = $2`, [body4, loja]));
    const m = await asOwner((tx) => q1(tx, `select quantity, reason, ref_type from stock_movements where product_id = $1 order by created_at desc, balance_after asc limit 1`, [body4]));
    expect(m).toEqual({ quantity: -1, reason: "ajuste", ref_type: "saldo_direto" });
  });

  it("integridade: em todo produto, a soma do livro = soma dos saldos", async () => {
    for (const p of [body4, body6, meia]) expect(await ledger(p)).toBe(await total(p));
  });
});

describe("vendas, devoluções e cancelamentos no livro", () => {
  it("venda baixa, devolução com reposição devolve, cancelamento estorna o restante; livro continua íntegro", async () => {
    const before = await level(body4);
    const sale = await asOwner(async (tx) => (await q1(tx, `select public.register_sale($1::jsonb) id`, [JSON.stringify({ org_id: org, unit_id: loja, payment_method: "pix",
      items: [{ product_id: body4, quantity: 3, unit_price: 80 }] })])).id);
    expect(await level(body4)).toBe(before - 3);
    const item = await asOwner(async (tx) => (await q1(tx, `select id, unit_cost::float c from sale_items where sale_id = $1`, [sale])));
    expect(item.c).toBe(35);
    await asOwner((tx) => tx.query(`select public.register_return($1::jsonb)`, [JSON.stringify({ sale_id: sale, kind: "devolucao", reason: "Tamanho", refund_amount: 0, items: [{ sale_item_id: item.id, quantity: 1, restock: true }] })]));
    expect(await level(body4)).toBe(before - 2);
    expect(await ledger(body4)).toBe(await total(body4));
    const reasons = await asOwner((tx) => qa(tx, `select reason, quantity from stock_movements where ref_id in (select id from sale_items where sale_id = $1) or ref_id in (select id from sale_returns where sale_id = $1) order by created_at`, [sale]));
    expect(reasons.map((r) => `${r.reason}:${r.quantity}`)).toEqual(["venda:-3", "devolucao:1"]);
    const sale2 = await asOwner(async (tx) => (await q1(tx, `select public.register_sale($1::jsonb) id`, [JSON.stringify({ org_id: org, unit_id: loja, payment_method: "pix",
      items: [{ product_id: body4, quantity: 2, unit_price: 80 }] })])).id);
    await asOwner((tx) => tx.query(`select public.cancel_sale($1, 'teste')`, [sale2]));
    expect(await level(body4)).toBe(before - 2);
    expect(await ledger(body4)).toBe(await total(body4));
  });

  it("recebimento de compra entra pelo núcleo com o custo líquido do pedido", async () => {
    await asOwner(async (tx) => {
      const po = (await q1(tx, `select public.save_purchase_order($1::jsonb) id`, [JSON.stringify({ org_id: org, supplier_id: supplier, unit_id: loja, order_date: "2026-11-01",
        payment_days: [30], payment_base: "pedido", items: [{ brand_id: lupo, product_id: meia, description: "Meia", size: "P", quantity: 10, unit_cost: 12, discount_pct: 0 }] })])).id;
      await tx.query(`select public.approve_purchase_order($1, 'ok')`, [po]);
      const it = (await q1(tx, `select id from purchase_order_items where po_id = $1`, [po])).id;
      await tx.query(`select public.register_delivery($1::jsonb)`, [JSON.stringify({ po_id: po, items: [{ po_item_id: it, quantity: 10 }] })]);
    });
    const m = await asOwner((tx) => q1(tx, `select reason, quantity, unit_cost::float, ref_type from stock_movements where product_id = $1 and reason = 'recebimento_compra'`, [meia]));
    expect(m).toEqual({ reason: "recebimento_compra", quantity: 10, unit_cost: 12, ref_type: "delivery" });
    expect(await cost(meia)).toBe(12);
  });
});

describe("inventário", () => {
  it("fecha preservando venda feita depois da contagem e aplica sobras e faltas", async () => {
    const id = await asOwner(async (tx) => (await q1(tx, `select public.open_stock_count($1, $2, 'Inventário Kyly', $3) id`, [org, loja, kyly])).id);
    await expect(asOwner((tx) => tx.query(`select public.open_stock_count($1, $2, 'Outro')`, [org, loja]))).rejects.toThrow(/aberto/);
    const sys4 = await level(body4);
    await asOwner((tx) => tx.query(`select public.count_stock_item($1, $2, $3)`, [id, body4, sys4 - 2]));   // faltam 2
    await asOwner((tx) => tx.query(`select public.count_stock_item($1, $2, 2)`, [id, body6]));             // sistema 1 → sobra 1
    // venda depois da contagem do body4
    await asOwner((tx) => tx.query(`select public.register_sale($1::jsonb)`, [JSON.stringify({ org_id: org, unit_id: loja, payment_method: "pix", items: [{ product_id: body4, quantity: 1, unit_price: 80 }] })]));
    await expect(asUser(db, seller, (tx) => tx.query(`select public.close_stock_count($1)`, [id]))).rejects.toThrow(/permissão/);
    const r = await asOwner(async (tx) => (await q1(tx, `select public.close_stock_count($1) r`, [id])).r);
    expect(r).toMatchObject({ itens_ajustados: 2, sobras: 1, faltas: 2 });
    expect(await level(body4)).toBe(sys4 - 2 - 1);
    expect(await level(body6)).toBe(2);
    expect(await ledger(body4)).toBe(await total(body4));
  });
});

describe("importação sem duplicidade", () => {
  it("identifica por id externo, código de barras e SKU; cria marca; define saldo com ajuste rastreado", async () => {
    const rows = [
      { sku: "BD-4", barcode: "7890000000044", name: "Body manga longa", brand: "Kyly", quantity: 20, price: 85 },
      { external_id: "ERP-77", sku: "VEST-2", barcode: "7890000000077", name: "Vestido", brand: "Marca Nova", size: "2", cost: 50, price: 149.9, quantity: 4, model_code: "VEST-01" },
      { sku: "", name: "Sem código" },
    ];
    const r = await asOwner(async (tx) => (await q1(tx, `select public.import_products($1, $2, $3::jsonb, 'criar_atualizar', 'definir', 'erp', 'base.xlsx') r`, [org, loja, JSON.stringify(rows)])).r);
    expect(r).toMatchObject({ criados: 1, atualizados: 1 });
    expect(r.erros.length).toBe(1);
    expect(r.avisos[0].aviso).toMatch(/Marca criada/);
    expect(await level(body4)).toBe(20);
    const again = await asOwner(async (tx) => (await q1(tx, `select public.import_products($1, $2, $3::jsonb, 'criar_atualizar', 'definir', 'erp') r`,
      [org, loja, JSON.stringify([{ external_id: "ERP-77", name: "Vestido floral", quantity: 4 }, { barcode: "7890000000044", quantity: 20 }])])).r);
    expect(again).toMatchObject({ criados: 0, atualizados: 2, movimentados: 0 });
    const n = await asOwner(async (tx) => (await q1(tx, `select count(*)::int n from products where org_id = $1 and sku = 'VEST-2'`, [org])).n);
    expect(n).toBe(1);
    expect(await cost((await asOwner((tx) => q1(tx, `select id from products where sku = 'VEST-2'`))).id)).toBe(50);
  });

  it("vendedora não importa", async () => {
    await expect(asUser(db, seller, (tx) => tx.query(`select public.import_products($1, $2, '[]'::jsonb)`, [org, loja]))).rejects.toThrow(/permissão/);
  });
});

describe("indicadores, marcas e inteligência", () => {
  it("painel calcula peças, custo, venda, margem potencial, idade, ABC e grade incompleta", async () => {
    await asOwner((tx) => op(tx, { kind: "saida", reason: "brinde", items: [{ product_id: body6, quantity: 2 }] }));
    const o = await asOwner(async (tx) => (await q1(tx, `select public.get_stock_overview($1) o`, [org])).o);
    expect(o.pecas).toBeGreaterThan(0);
    expect(Number(o.custo_total)).toBeGreaterThan(0);
    expect(o.margem_potencial_pct).not.toBeNull();
    expect(o.idade[0].faixa).toBe("Até 30 dias");
    expect(o.abc.map((a: Row) => a.classe)).toContain("A");
    const g = o.grades_incompletas.find((x: Row) => x.model_code === "BODY-01");
    expect(g.faltando).toEqual(["6"]);
    expect(g.com_estoque).toEqual(["4"]);
  });

  it("vendedora vê quantidades mas não custos", async () => {
    const o = await asUser(db, seller, async (tx) => (await q1(tx, `select public.get_stock_overview($1) o`, [org])).o);
    expect(o.custo_total).toBeNull();
    expect(o.pecas).toBeGreaterThan(0);
  });

  it("análise por marca traz todas as marcas cadastradas, inclusive sem estoque", async () => {
    const b = await asOwner(async (tx) => (await q1(tx, `select public.get_stock_brands($1) b`, [org])).b);
    const names = b.map((x: Row) => x.marca);
    for (const n of ["Mini&Co", "Milon", "Pulla Bulla", "Ogochi", "Kyly", "Gabriela Aquarela", "Lupo"]) expect(names).toContain(n);
    const k = b.find((x: Row) => x.marca === "Kyly");
    expect(k.vendidas_90).toBeGreaterThan(0);
    expect(Number(k.faturamento_12m)).toBeGreaterThan(0);
  });

  it("liquidação calcula o desconto máximo que preserva a margem de contribuição", async () => {
    await asOwner(async (tx) => {
      await tx.query(`update organizations set stock_variable_cost_pct = 10, marketing_min_margin_pct = 30 where id = $1`, [org]);
      const p = (await q1(tx, `insert into products (org_id, sku, name, brand_id, cost_price, sale_price, created_at, first_entry_on) values ($1, 'OLD-1', 'Jaqueta antiga', $2, 30, 120, now() - interval '200 days', current_date - 200) returning id`, [org, kyly])).id;
      await tx.query(`insert into stock_levels (product_id, unit_id, org_id, quantity) values ($1, $2, $3, 4)`, [p, loja, org]);
      await tx.query(`update stock_movements set created_at = now() - interval '200 days' where product_id = $1`, [p]);
      const q = (await q1(tx, `insert into products (org_id, sku, name, brand_id, cost_price, sale_price, created_at, first_entry_on) values ($1, 'OLD-2', 'Casaco sem margem', $2, 70, 100, now() - interval '200 days', current_date - 200) returning id`, [org, kyly])).id;
      await tx.query(`insert into stock_levels (product_id, unit_id, org_id, quantity) values ($1, $2, $3, 2)`, [q, loja, org]);
    });
    const i = await asOwner(async (tx) => (await q1(tx, `select public.get_stock_intelligence($1) i`, [org])).i);
    const j = i.liquidacao.find((x: Row) => x.sku === "OLD-1");
    // 1 − 30 ÷ (120 × (1 − 0,10 − 0,30)) = 58,3%; sugerido limitado a 40% (mais de 180 dias)
    expect(Number(j.desconto_maximo_pct)).toBe(58.3);
    expect(Number(j.desconto_sugerido_pct)).toBe(40);
    const c = i.liquidacao.find((x: Row) => x.sku === "OLD-2");
    expect(Number(c.desconto_sugerido_pct)).toBe(0);
    expect(c.alerta).toMatch(/não comporta/);
    expect(i.parametros.custos_variaveis).toEqual({ pct: 10, origem: "configuracao" });
  });

  it("produto com histórico não pode ser excluído", async () => {
    await expect(asOwner((tx) => tx.query(`delete from products where id = $1`, [body4]))).rejects.toThrow(/inative/);
  });
});
