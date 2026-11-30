import { describe, it, expect, beforeAll } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { createTestDb, createUser, asUser } from "./setup";

let db: PGlite;
let owner: string, seller: string;
let org: string, unit: string, kyly: string, product: string, loja: string, whats: string, ecom: string, ana: string;
type Row = Record<string, any>;
const q1 = async (tx: Transaction, sql: string, p: unknown[] = []) => (await tx.query<Row>(sql, p)).rows[0]!;
const qa = async (tx: Transaction, sql: string, p: unknown[] = []) => (await tx.query<Row>(sql, p)).rows;
const asOwner = <T>(fn: (tx: Transaction) => Promise<T>) => asUser(db, owner, fn);
const sale = (tx: Transaction, body: Row) =>
  q1(tx, `select public.register_sale($1::jsonb) id`, [JSON.stringify({ org_id: org, unit_id: unit, ...body })]).then((r) => r.id as string);
const ret = (tx: Transaction, body: Row) => q1(tx, `select public.register_return($1::jsonb) id`, [JSON.stringify(body)]).then((r) => r.id as string);
const stock = async () => asOwner(async (tx) => Number((await q1(tx, `select coalesce(sum(quantity), 0)::int q from stock_levels where product_id = $1`, [product])).q));

beforeAll(async () => {
  db = await createTestDb();
  owner = await createUser(db, "dona@comercial.test", "Dona");
  seller = await createUser(db, "vend@comercial.test", "Vendedora");
  org = await asOwner(async (tx) => (await q1(tx, `select public.create_organization('Bambolê Comercial') id`)).id);
  await asOwner(async (tx) => {
    await tx.query(`select public.add_member($1, $2, 'vendedor')`, [org, seller]);
    unit = (await q1(tx, `select id from units where org_id = $1`, [org])).id;
    kyly = (await q1(tx, `select id from brands where org_id = $1 and name = 'Kyly'`, [org])).id;
    loja = (await q1(tx, `select id from sales_channels where org_id = $1 and name = 'Loja física'`, [org])).id;
    whats = (await q1(tx, `select id from sales_channels where org_id = $1 and name = 'WhatsApp'`, [org])).id;
    ecom = (await q1(tx, `select id from sales_channels where org_id = $1 and name = 'E-commerce'`, [org])).id;
    product = (await q1(tx, `insert into products (org_id, sku, name, brand_id, size, cost_price, sale_price, category)
      values ($1, 'KY-001-4', 'Conjunto moletom 4', $2, '4', 45, 129.9, 'Conjuntos') returning id`, [org, kyly])).id;
    await tx.query(`insert into stock_levels (product_id, unit_id, org_id, quantity) values ($1, $2, $3, 10)`, [product, unit, org]);
    ana = (await q1(tx, `insert into sellers (org_id, name) values ($1, 'Ana') returning id`, [org])).id;
  });
});

describe("canais", () => {
  it("classifica os canais padrão em loja física, WhatsApp, e-commerce e outros", async () => {
    const rows = await asOwner((tx) => qa(tx, `select name, kind from sales_channels where org_id = $1 order by sort_order`, [org]));
    expect(Object.fromEntries(rows.map((r) => [r.name, r.kind]))).toEqual({
      "Loja física": "loja_fisica", WhatsApp: "whatsapp", "Grupo VIP": "whatsapp", Instagram: "outro", "E-commerce": "ecommerce",
    });
  });
});

describe("registro de venda → financeiro e estoque", () => {
  let cash: string;
  it("venda em PIX com produto: recebido no financeiro, baixa no estoque, preço de tabela e custo do produto", async () => {
    const before = await stock();
    cash = await asOwner((tx) => sale(tx, { channel_id: loja, salesperson_id: ana, payment_method: "pix", discount: 19.8,
      items: [{ product_id: product, quantity: 2, unit_price: 119.9 }] }));
    const r = await asOwner((tx) => q1(tx, `select total::float, stock_applied, salesperson_id from sales where id = $1`, [cash]));
    expect(r).toMatchObject({ total: 220, stock_applied: true, salesperson_id: ana });
    const it = await asOwner((tx) => q1(tx, `select list_price::float, unit_cost::float, category, brand_id from sale_items where sale_id = $1`, [cash]));
    expect(it).toEqual({ list_price: 129.9, unit_cost: 45, category: "Conjuntos", brand_id: kyly });
    const fe = await asOwner((tx) => qa(tx, `select status, amount::float from financial_entries where sale_id = $1`, [cash]));
    expect(fe).toEqual([{ status: "pago", amount: 220 }]);
    expect(await stock()).toBe(before - 2);
    const mv = await asOwner((tx) => qa(tx, `select quantity, reason from stock_movements where product_id = $1 and ref_type = 'sale_item'`, [product]));
    expect(mv).toEqual([{ quantity: -2, reason: "venda" }]);
  });

  it("crédito em 3x gera 3 recebíveis e nenhum lançamento duplicado", async () => {
    const id = await asOwner((tx) => sale(tx, { channel_id: whats, payment_method: "cartao_credito", installments: 3,
      items: [{ description: "Vestido", brand_id: kyly, quantity: 1, unit_price: 300, unit_cost: 120 }] }));
    const n = await asOwner(async (tx) => (await q1(tx, `select count(*)::int n, sum(amount + fee_amount)::float t from financial_entries where sale_id = $1`, [id])));
    expect(n).toEqual({ n: 3, t: 300 });
  });

  it("ninguém insere venda direto na tabela (pularia financeiro e estoque)", async () => {
    await expect(asOwner((tx) => tx.query(`insert into sales (org_id, unit_id, payment_method, subtotal) values ($1, $2, 'pix', 10)`, [org, unit])))
      .rejects.toThrow(/row-level security/);
  });

  describe("devolução e troca", () => {
    it("devolução parcial: valor com desconto rateado, reembolso no financeiro e peça de volta ao estoque", async () => {
      const item = await asOwner(async (tx) => (await q1(tx, `select id from sale_items where sale_id = $1`, [cash])).id);
      const before = await stock();
      const r = await asOwner((tx) => ret(tx, { sale_id: cash, kind: "devolucao", reason: "Tamanho errado", refund_amount: 110, refund_method: "pix",
        items: [{ sale_item_id: item, quantity: 1, restock: true }] }));
      // 1 × 119,90 × (220 / 239,80) = 110,00
      const row = await asOwner((tx) => q1(tx, `select value::float, refund_amount::float, credit_amount::float from sale_returns where id = $1`, [r]));
      expect(row).toEqual({ value: 110, refund_amount: 110, credit_amount: 0 });
      const fe = await asOwner((tx) => q1(tx, `select kind, status, amount::float from financial_entries where sale_return_id = $1`, [r]));
      expect(fe).toEqual({ kind: "pagar", status: "pago", amount: 110 });
      expect(await stock()).toBe(before + 1);
    });

    it("não deixa devolver mais do que foi vendido", async () => {
      const item = await asOwner(async (tx) => (await q1(tx, `select id from sale_items where sale_id = $1`, [cash])).id);
      await expect(asOwner((tx) => ret(tx, { sale_id: cash, items: [{ sale_item_id: item, quantity: 2 }] }))).rejects.toThrow(/máximo 1/);
    });

    it("troca vira vale; nova venda usa o vale e o financeiro recebe só a diferença; saldo não pode ser excedido", async () => {
      const s = await asOwner((tx) => sale(tx, { channel_id: loja, payment_method: "dinheiro", items: [{ description: "Body", quantity: 1, unit_price: 80 }] }));
      const item = await asOwner(async (tx) => (await q1(tx, `select id from sale_items where sale_id = $1`, [s])).id);
      const t = await asOwner((tx) => ret(tx, { sale_id: s, kind: "troca", items: [{ sale_item_id: item, quantity: 1 }] }));
      const credits = await asOwner((tx) => qa(tx, `select balance::float from open_store_credits($1) where return_id = $2`, [org, t]));
      expect(credits).toEqual([{ balance: 80 }]);
      const n = await asOwner((tx) => sale(tx, { channel_id: loja, payment_method: "pix", credit_return_id: t, credit_used: 80,
        items: [{ description: "Macacão", quantity: 1, unit_price: 100 }] }));
      const fe = await asOwner((tx) => qa(tx, `select amount::float from financial_entries where sale_id = $1`, [n]));
      expect(fe).toEqual([{ amount: 20 }]);
      await expect(asOwner((tx) => sale(tx, { payment_method: "pix", credit_return_id: t, credit_used: 1, items: [{ description: "Meia", quantity: 1, unit_price: 10 }] })))
        .rejects.toThrow(/insuficiente/);
    });
  });

  describe("cancelamento", () => {
    it("venda com devolução não pode ser cancelada", async () => {
      await expect(asOwner((tx) => tx.query(`select public.cancel_sale($1, 'teste')`, [cash]))).rejects.toThrow(/devolução ou troca/);
    });

    it("vendedora não cancela; dona cancela: estorno do valor recebido e estoque devolvido", async () => {
      const id = await asOwner((tx) => sale(tx, { channel_id: loja, payment_method: "dinheiro", items: [{ product_id: product, quantity: 1, unit_price: 129.9 }] }));
      await expect(asUser(db, seller, (tx) => tx.query(`select public.cancel_sale($1, 'desistiu')`, [id]))).rejects.toThrow(/Sem permissão/);
      const before = await stock();
      await asOwner((tx) => tx.query(`select public.cancel_sale($1, 'Cliente desistiu')`, [id]));
      const s = await asOwner((tx) => q1(tx, `select status, cancelled_reason from sales where id = $1`, [id]));
      expect(s).toEqual({ status: "cancelada", cancelled_reason: "Cliente desistiu" });
      const fe = await asOwner((tx) => qa(tx, `select kind, status, amount::float from financial_entries where sale_id = $1 order by kind`, [id]));
      expect(fe).toEqual([{ kind: "pagar", status: "pago", amount: 129.9 }, { kind: "receber", status: "pago", amount: 129.9 }]);
      expect(await stock()).toBe(before + 1);
      await expect(asOwner((tx) => tx.query(`select public.cancel_sale($1, 'de novo')`, [id]))).rejects.toThrow(/já está cancelada/);
    });

    it("DRE: devolução entra como dedução e estornos não contam duas vezes", async () => {
      const d = await asOwner((tx) => q1(tx, `select public.dre_period($1, null, current_date - 1, current_date + 1, 'competencia') d`, [org]));
      // devoluções = 110 (devolução) + 80 (troca); estorno de cancelamento fora (a venda já saiu da receita)
      expect(Number(d.d.devolucoes)).toBe(190);
      expect(Number(d.d.impostos)).toBe(0);
      const c = await asOwner((tx) => q1(tx, `select public.dre_period($1, null, current_date - 1, current_date + 1, 'caixa') d`, [org]));
      // caixa: reembolso 110 + estorno 129,90
      expect(Number(c.d.devolucoes)).toBeCloseTo(239.9, 2);
    });
  });
});

describe("importação de vendas do ERP", () => {
  const lot = () => [
    { external_id: "NF-1", sold_at: new Date().toISOString(), time_known: false, seller_name: "Bia", channel_name: "Loja", campaign_name: "Black Friday",
      payment_method: "pix", items: [{ description: "Pijama", brand_name: "Lupo", category: "Pijamas", quantity: 2, unit_price: 70, unit_cost: 30 }] },
    { external_id: "NF-2", sold_at: new Date().toISOString(), payment_method: "pix", items: [{ description: "Erro", quantity: 0, unit_price: 10 }] },
  ];
  it("importa, cria vendedor, liga ao canal pelo tipo, avisa campanha inexistente e registra erro sem derrubar o lote", async () => {
    const r = await asOwner(async (tx) => (await q1(tx, `select public.import_sales($1, $2, $3::jsonb, '{"file_name":"erp.xlsx"}'::jsonb) r`, [org, unit, JSON.stringify(lot())])).r);
    expect(r.created).toBe(1);
    expect(r.errors.map((e: Row) => e.level).sort()).toEqual(["aviso", "erro"]);
    const s = await asOwner((tx) => q1(tx, `select s.source, s.time_known, s.finance_generated, sl.name seller, c.name channel
      from sales s join sellers sl on sl.id = s.salesperson_id join sales_channels c on c.id = s.channel_id where s.external_id = 'NF-1'`));
    expect(s).toEqual({ source: "importacao", time_known: false, finance_generated: false, seller: "Bia", channel: "Loja física" });
    const fe = await asOwner(async (tx) => (await q1(tx, `select count(*)::int n from financial_entries e join sales s on s.id = e.sale_id where s.external_id = 'NF-1'`)).n);
    expect(fe).toBe(0);
  });

  it("reimportar o mesmo arquivo não duplica vendas", async () => {
    const r = await asOwner(async (tx) => (await q1(tx, `select public.import_sales($1, $2, $3::jsonb) r`, [org, unit, JSON.stringify(lot().slice(0, 1))])).r);
    expect(r).toMatchObject({ created: 0, skipped: 1 });
  });

  it("vendedora não importa", async () => {
    await expect(asUser(db, seller, (tx) => tx.query(`select public.import_sales($1, $2, '[]'::jsonb)`, [org, unit]))).rejects.toThrow(/Sem permissão/);
  });
});

describe("metas e calendário", () => {
  it("meta mensal geral é espelhada para a Central; vendedora não cria metas", async () => {
    await asOwner((tx) => tx.query(`insert into commercial_goals (org_id, period_type, period_start, dimension, amount)
      values ($1, 'mes', date_trunc('month', current_date)::date, 'geral', 100000)`, [org]));
    const g = await asOwner((tx) => q1(tx, `select amount::float from sales_goals where org_id = $1 and month = date_trunc('month', current_date)::date`, [org]));
    expect(g.amount).toBe(100000);
    await expect(asUser(db, seller, (tx) => tx.query(`insert into commercial_goals (org_id, period_type, period_start, dimension, amount)
      values ($1, 'dia', current_date, 'geral', 3000)`, [org]))).rejects.toThrow(/row-level security/);
  });

  it("meta por vendedor exige o vendedor e mede só as vendas dele", async () => {
    await expect(asOwner((tx) => tx.query(`insert into commercial_goals (org_id, period_type, period_start, dimension, amount)
      values ($1, 'mes', date_trunc('month', current_date)::date, 'vendedor', 5000)`, [org]))).rejects.toThrow(/check/);
    await asOwner((tx) => tx.query(`insert into commercial_goals (org_id, period_type, period_start, dimension, seller_id, amount)
      values ($1, 'mes', date_trunc('month', current_date)::date, 'vendedor', $2, 5000)`, [org, ana]));
    const p = await asOwner(async (tx) => (await q1(tx, `select public.get_goals_progress($1, current_date, current_date) p`, [org])).p);
    const anaGoal = p.find((x: Row) => x.dimension === "vendedor");
    expect(Number(anaGoal.realizado)).toBe(220);
  });

  it("calendário: feriado fechado sai da conta, domingo especial entra", async () => {
    await asOwner(async (tx) => {
      await tx.query(`update organizations set working_weekdays = '{1,2,3,4,5,6}' where id = $1`, [org]);
      await tx.query(`insert into business_calendar (org_id, day, is_open, description) values ($1, '2026-12-25', false, 'Natal'), ($1, '2026-12-20', true, 'Domingo de Natal')`, [org]);
    });
    const n = await asOwner(async (tx) => (await q1(tx, `select count(*)::int n from open_days($1, null, '2026-12-01', '2026-12-31')`, [org])).n);
    // dezembro/2026: 27 dias de seg a sáb − Natal (sex) + domingo 20 = 27
    expect(n).toBe(27);
  });
});

describe("indicadores", () => {
  it("dashboard: faturamento líquido de devoluções, canais e conversão com fluxo registrado", async () => {
    await asOwner((tx) => tx.query(`insert into store_traffic (org_id, unit_id, day, attendances) values ($1, $2, (now() at time zone 'America/Sao_Paulo')::date, 20)`, [org, unit]));
    const o = await asOwner(async (tx) => (await q1(tx, `select public.get_commercial_overview($1) o`, [org])).o);
    const h = o.hoje;
    expect(Number(h.devolucoes)).toBe(190);
    expect(Number(h.faturamento)).toBeCloseTo(Number(h.bruto) - 190, 2);
    expect(Number(h.taxa_conversao)).toBeCloseTo((100 * h.vendas) / 20, 1);
    expect(o.canais.map((c: Row) => c.kind)).toEqual(["loja_fisica", "whatsapp", "ecommerce", "outro"]);
    expect(Number(o.meta_mes)).toBe(100000);
  });

  it("indisponível quando faltam dados: sem fluxo não há conversão", async () => {
    const w = await asOwner(async (tx) => (await q1(tx, `select public.sales_window($1, null, current_date - 400, current_date - 300) w`, [org])).w);
    expect(w.taxa_conversao).toBeNull();
    expect(w.indisponivel.conversao).toMatch(/atendimentos/);
    expect(w.margem_contribuicao).toBeNull();
  });

  it("inteligência traz marcas, categorias e vendedores com dados reais", async () => {
    const i = await asOwner(async (tx) => (await q1(tx, `select public.get_commercial_intelligence($1) i`, [org])).i);
    expect(i.marcas.map((m: Row) => m.nome)).toContain("Kyly");
    expect(i.categorias.map((c: Row) => c.nome)).toContain("Pijamas");
    expect(i.vendedores.map((v: Row) => v.nome)).toEqual(expect.arrayContaining(["Ana", "Bia"]));
  });
});
