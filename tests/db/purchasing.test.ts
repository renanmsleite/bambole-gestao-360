import { describe, it, expect, beforeAll } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { createTestDb, createUser, asUser } from "./setup";

let db: PGlite;
let owner: string, fin: string, seller: string;
let org: string, unit: string, supplier: string, kyly: string, product: string;
type Row = Record<string, any>;
const q1 = async (tx: Transaction, sql: string, p: unknown[] = []) => (await tx.query<Row>(sql, p)).rows[0]!;
const qa = async (tx: Transaction, sql: string, p: unknown[] = []) => (await tx.query<Row>(sql, p)).rows;
const asOwner = <T>(fn: (tx: Transaction) => Promise<T>) => asUser(db, owner, fn);
const savePo = (tx: Transaction, body: Row) => q1(tx, `select public.save_purchase_order($1::jsonb) id`, [JSON.stringify({ org_id: org, ...body })]).then((r) => r.id as string);

const baseOrder = () => ({
  supplier_id: supplier, unit_id: unit, order_date: "2026-11-01", expected_delivery_date: "2026-11-11",
  discount_amount: 50, freight: 30, payment_days: [30, 60, 90], payment_base: "entrega",
  items: [
    { brand_id: kyly, product_id: product, description: "Conjunto moletom", size: "4", quantity: 10, unit_cost: 50, discount_pct: 10, retail_price: 129.9 },
    { brand_id: kyly, description: "Conjunto moletom", size: "6", quantity: 10, unit_cost: 50, discount_pct: 10, retail_price: 129.9 },
  ],
});

beforeAll(async () => {
  db = await createTestDb();
  owner = await createUser(db, "dona@compras.test", "Dona");
  fin = await createUser(db, "fin@compras.test", "Financeiro");
  seller = await createUser(db, "vend@compras.test", "Vendedora");
  org = await asOwner(async (tx) => (await q1(tx, `select public.create_organization('Bambolê Compras') id`)).id);
  await asOwner(async (tx) => {
    await tx.query(`select public.add_member($1, $2, 'financeiro')`, [org, fin]);
    await tx.query(`select public.add_member($1, $2, 'vendedor')`, [org, seller]);
    unit = (await q1(tx, `select id from units where org_id = $1`, [org])).id;
    kyly = (await q1(tx, `select id from brands where org_id = $1 and name = 'Kyly'`, [org])).id;
    supplier = (await q1(tx, `insert into suppliers (org_id, name, legal_name, document, payment_days, min_order, regional_exclusivity)
      values ($1, 'Kyly Distribuidora', 'Kyly Indústria Têxtil Ltda', '12345678000199', '{30,60,90}', 3000, true) returning id`, [org])).id;
    await tx.query(`insert into supplier_brands (supplier_id, brand_id, org_id) values ($1, $2, $3)`, [supplier, kyly, org]);
    product = (await q1(tx, `insert into products (org_id, sku, name, brand_id, size, cost_price, sale_price) values ($1, 'KY-001-4', 'Conjunto moletom 4', $2, '4', 45, 129.9) returning id`, [org, kyly])).id;
  });
});

describe("pedido de compra", () => {
  let po: string;
  it("salva pedido com itens por tamanho, desconto, frete e numeração sequencial", async () => {
    po = await asOwner((tx) => savePo(tx, baseOrder()));
    const r = await asOwner((tx) => q1(tx, `select code, status, subtotal::float, total::float from purchase_orders where id = $1`, [po]));
    // 2 × 10 × 50 × 0,9 = 900; − 50 + 30 = 880
    expect(r).toEqual({ code: "PC-0001", status: "rascunho", subtotal: 900, total: 880 });
  });

  it("enviar para aprovação NÃO gera financeiro (nada é aprovado automaticamente)", async () => {
    await asOwner((tx) => tx.query(`select public.submit_purchase_order($1)`, [po]));
    const n = await asOwner(async (tx) => (await q1(tx, `select count(*)::int n from financial_entries where purchase_order_id = $1`, [po])).n);
    expect(n).toBe(0);
  });

  it("vendedor não vê nem cria pedidos; financeiro vê mas não aprova", async () => {
    const seen = await asUser(db, seller, async (tx) => (await q1(tx, `select count(*)::int n from purchase_orders`)).n);
    expect(seen).toBe(0);
    await expect(asUser(db, seller, (tx) => savePo(tx, baseOrder()))).rejects.toThrow(/Sem permissão/);
    const finSees = await asUser(db, fin, async (tx) => (await q1(tx, `select count(*)::int n from purchase_orders where id = $1`, [po])).n);
    expect(finSees).toBe(1);
    await expect(asUser(db, fin, (tx) => tx.query(`select public.approve_purchase_order($1)`, [po]))).rejects.toThrow(/aprovar/);
  });

  it("aprovação gera 3 contas a pagar (30/60/90 da previsão de entrega) somando o total, uma única vez", async () => {
    const n = await asOwner(async (tx) => (await q1(tx, `select public.approve_purchase_order($1, 'ok') n`, [po])).n);
    expect(n).toBe(3);
    const rows = await asOwner((tx) => qa(tx, `select e.amount::float, e.due_date::text, e.supplier_id, c.dre_group, e.status
      from financial_entries e left join financial_categories c on c.id = e.category_id where e.purchase_order_id = $1 order by e.installment_number`, [po]));
    expect(rows.map((r) => r.amount)).toEqual([293.33, 293.33, 293.34]);
    expect(rows.map((r) => r.due_date)).toEqual(["2026-12-11", "2027-01-10", "2027-02-09"]);
    expect(rows.every((r) => r.supplier_id === supplier && r.dre_group === "custo_mercadoria")).toBe(true);
    await expect(asOwner((tx) => tx.query(`select public.approve_purchase_order($1)`, [po]))).rejects.toThrow(/já está aprovado/);
  });

  it("índice único impede duplicar parcela do mesmo pedido", async () => {
    await expect(asOwner((tx) => tx.query(`insert into financial_entries (org_id, kind, description, amount, due_date, competence_date, purchase_order_id, installment_number)
      values ($1, 'pagar', 'duplicada', 10, '2026-12-01', '2026-12-01', $2, 1)`, [org, po]))).rejects.toThrow(/duplicate|unique/);
  });

  it("pedido aprovado não pode ser editado", async () => {
    await expect(asOwner((tx) => savePo(tx, { ...baseOrder(), id: po }))).rejects.toThrow(/já aprovado/);
    await expect(asOwner((tx) => tx.query(`update purchase_orders set freight = 999 where id = $1`, [po]))).rejects.toThrow(/não pode ser alterado/);
    await expect(asOwner((tx) => tx.query(`update purchase_order_items set quantity = 99 where po_id = $1`, [po]))).rejects.toThrow(/não podem ser alterados/);
  });

  it("entrega parcial: atualiza recebido, entra no estoque, sinaliza divergência de NF e recalcula vencimentos pela entrega real", async () => {
    const items = await asOwner((tx) => qa(tx, `select id, size from purchase_order_items where po_id = $1 order by size`, [po]));
    await asOwner((tx) => tx.query(`select public.register_delivery($1::jsonb)`, [JSON.stringify({
      po_id: po, delivery_date: "2026-11-20", invoice_number: "NF 991", invoice_amount: 600,
      items: [{ po_item_id: items[0]!.id, quantity: 10, damaged: 1 }, { po_item_id: items[1]!.id, quantity: 4 }] })]));
    const r = await asOwner((tx) => q1(tx, `select
        (select status from purchase_orders where id = $1) po_status,
        (select quantity from stock_levels where product_id = $2) stock,
        (select status from deliveries where po_id = $1) del_status,
        (select received_value::float from deliveries where po_id = $1) received,
        (select array_agg(due_date::text order by installment_number) from financial_entries where purchase_order_id = $1) dues`, [po, product]));
    expect(r.po_status).toBe("parcialmente_recebido");
    expect(r.stock).toBe(9);                 // 10 recebidas − 1 avariada
    expect(r.received).toBe(630);            // 14 × 45
    expect(r.del_status).toBe("com_divergencia");
    expect(r.dues).toEqual(["2026-12-20", "2027-01-19", "2027-02-18"]);
    await expect(asOwner((tx) => tx.query(`select public.register_delivery($1::jsonb)`, [JSON.stringify({
      po_id: po, items: [{ po_item_id: items[1]!.id, quantity: 7 }] })]))).rejects.toThrow(/maior que a pendente/);
  });

  it("pedido com entrega não pode ser cancelado", async () => {
    await expect(asOwner((tx) => tx.query(`select public.cancel_purchase_order($1, 'teste')`, [po]))).rejects.toThrow(/entregas/);
  });
});

describe("cancelamento", () => {
  it("cancela pedido aprovado sem pagamentos e cancela as contas a pagar; com pagamento é bloqueado", async () => {
    const a = await asOwner(async (tx) => { const id = await savePo(tx, baseOrder()); await tx.query(`select public.approve_purchase_order($1)`, [id]); return id; });
    await asOwner((tx) => tx.query(`select public.cancel_purchase_order($1, 'coleção adiada')`, [a]));
    const st = await asOwner((tx) => qa(tx, `select status from financial_entries where purchase_order_id = $1`, [a]));
    expect(st.every((x) => x.status === "cancelado")).toBe(true);

    const b = await asOwner(async (tx) => { const id = await savePo(tx, baseOrder()); await tx.query(`select public.approve_purchase_order($1)`, [id]); return id; });
    await asOwner(async (tx) => {
      const e = await q1(tx, `select id from financial_entries where purchase_order_id = $1 and installment_number = 1`, [b]);
      await tx.query(`select public.register_payment($1, '2026-11-25', 50)`, [e.id]);
    });
    await expect(asOwner((tx) => tx.query(`select public.cancel_purchase_order($1, 'x')`, [b]))).rejects.toThrow(/pagamentos vinculados/);
  });
});

describe("indicadores por fornecedor", () => {
  beforeAll(async () => {
    await asOwner((tx) => tx.query(`select public.register_sale($1::jsonb)`, [JSON.stringify({
      org_id: org, unit_id: unit, sold_at: "2026-11-15T10:00:00-03:00", payment_method: "pix",
      items: [{ brand_id: kyly, description: "Conjunto", quantity: 4, unit_price: 129.9, unit_cost: 45 },
              { description: "Outra marca", quantity: 1, unit_price: 100, unit_cost: 40 }] })]));
  });

  it("calcula comprado, vendido, margem, participação, giro, prazo médio e aberto; sinaliza o que falta", async () => {
    const r = await asOwner(async (tx) => (await q1(tx, `select public.get_supplier_metrics($1, '2026-11-01', '2026-11-30', $2) m`, [org, supplier])).m);
    const s = r.suppliers[0];
    expect(Number(s.total_vendido)).toBeCloseTo(519.6, 2);
    expect(Number(s.cmv)).toBe(180);
    expect(Number(s.margem_contribuicao)).toBeCloseTo(339.6, 2);
    expect(Number(s.participacao_faturamento)).toBeCloseTo((519.6 / 619.6) * 100, 1);
    expect(Number(s.estoque_custo)).toBe(405);           // 9 × 45
    expect(s.giro_estoque).not.toBeNull();
    expect(Number(s.rentabilidade_pct)).toBeGreaterThan(0);
    expect(Number(s.total_comprado)).toBe(880 * 2);      // pedido recebido parcialmente + pedido com pagamento (o cancelado não conta)
    expect(Number(s.valor_em_aberto)).toBeGreaterThan(0);
    expect(Number(s.prazo_medio_pagamento)).toBeGreaterThan(30);
    expect(s.indisponivel).toEqual({});
  });

  it("fornecedor sem marcas vinculadas tem vendas indisponíveis (null), não zero", async () => {
    const other = await asOwner(async (tx) => (await q1(tx, `insert into suppliers (org_id, name) values ($1, 'Sem Marca Ltda') returning id`, [org])).id);
    const r = await asOwner(async (tx) => (await q1(tx, `select public.get_supplier_metrics($1, '2026-11-01', '2026-11-30', $2) m`, [org, other])).m);
    const s = r.suppliers[0];
    expect(s.total_vendido).toBeNull();
    expect(s.indisponivel.vendas).toMatch(/Vincule as marcas/);
    expect(s.indisponivel.estoque).toMatch(/Estoque/);
  });
});

describe("Open to Buy", () => {
  it("usa a meta, estoque, pedidos pendentes e capacidade de caixa; avisa quando falta base", async () => {
    await asOwner((tx) => tx.query(`insert into sales_goals (org_id, month, amount) values ($1, date_trunc('month', current_date)::date, 30000)`, [org]));
    const o = await asOwner(async (tx) => (await q1(tx, `select public.get_open_to_buy($1, null, 1) o`, [org])).o);
    expect(Number(o.vendas_previstas)).toBe(30000);
    // A origem do CMV depende do relógio: com vendas nos 3 meses fechados anteriores, usa o histórico.
    const hist = await asOwner(async (tx) => (await q1(tx, `select count(*)::int n from sales where org_id = $1 and status = 'concluida'
      and sold_at >= date_trunc('month', current_date) - interval '3 months' and sold_at < date_trunc('month', current_date)`, [org])).n);
    expect(o.cmv_fonte).toBe(hist > 0 ? "historico" : "parametro");
    const custo = hist > 0 ? 30000 * Number(o.cmv_pct) / 100 : 15000;   // parâmetro padrão: 50%; cmv_pct vem arredondado a 0,1 ponto
    expect(Math.abs(Number(o.vendas_previstas_custo) - custo)).toBeLessThanOrEqual(hist > 0 ? 15 : 0);
    expect(Number(o.estoque_final_desejado)).toBeCloseTo(Number(o.vendas_previstas_custo) * 2, 1);   // 2 meses de cobertura
    expect(Number(o.estoque_atual_custo)).toBe(405);
    const expected = Number(o.vendas_previstas_custo) + Number(o.estoque_final_desejado) - 405 - Number(o.pedidos_pendentes);
    expect(Number(o.otb_mercadoria)).toBeCloseTo(expected, 2);
    expect(o.capacidade_financeira).not.toBeNull();
    expect(Number(o.otb_final)).toBeLessThanOrEqual(Number(o.otb_mercadoria));
    if (hist === 0) expect(o.avisos.join(" ")).toMatch(/CMV estimado/);
  });

  it("vendedor não acessa o OTB", async () => {
    await expect(asUser(db, seller, (tx) => tx.query(`select public.get_open_to_buy($1)`, [org]))).rejects.toThrow(/Sem permissão/);
  });
});
