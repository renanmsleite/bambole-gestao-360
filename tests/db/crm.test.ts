import { describe, it, expect, beforeAll } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { createTestDb, createUser, asUser } from "./setup";

let db: PGlite;
let owner: string, admin: string, seller: string;
let org: string, unit: string, kyly: string, maria: string, joana: string;
type Row = Record<string, any>;
const q1 = async (tx: Transaction, sql: string, p: unknown[] = []) => (await tx.query<Row>(sql, p)).rows[0]!;
const qa = async (tx: Transaction, sql: string, p: unknown[] = []) => (await tx.query<Row>(sql, p)).rows;
const asOwner = <T>(fn: (tx: Transaction) => Promise<T>) => asUser(db, owner, fn);
const sale = (tx: Transaction, body: Row) => q1(tx, `select public.register_sale($1::jsonb) id`, [JSON.stringify({ org_id: org, unit_id: unit, payment_method: "pix", ...body })]).then((r) => r.id as string);

beforeAll(async () => {
  db = await createTestDb();
  owner = await createUser(db, "dona@crm.test", "Dona");
  admin = await createUser(db, "adm@crm.test", "Admin");
  seller = await createUser(db, "vend@crm.test", "Vendedora");
  org = await asOwner(async (tx) => (await q1(tx, `select public.create_organization('Bambolê CRM') id`)).id);
  await asOwner(async (tx) => {
    await tx.query(`select public.add_member($1, $2, 'administrador')`, [org, admin]);
    await tx.query(`select public.add_member($1, $2, 'vendedor')`, [org, seller]);
    unit = (await q1(tx, `select id from units where org_id = $1`, [org])).id;
    kyly = (await q1(tx, `select id from brands where org_id = $1 and name = 'Kyly'`, [org])).id;
    maria = (await q1(tx, `insert into customers (org_id, name, phone) values ($1, 'Maria Souza', '(16) 99999-0001') returning id`, [org])).id;
    joana = (await q1(tx, `insert into customers (org_id, name, phone, email) values ($1, 'Joana Lima', '16 98888-0002', 'joana@x.com') returning id`, [org])).id;
  });
});

describe("pós-venda e fidelidade na venda", () => {
  it("venda com cliente gera tarefas de agradecimento e satisfação (sem duplicar)", async () => {
    const s = await asOwner((tx) => sale(tx, { customer_id: maria, items: [{ description: "Body", brand_id: kyly, size: "P", quantity: 2, unit_price: 50, unit_cost: 20 }] }));
    const t = await asOwner((tx) => qa(tx, `select kind from crm_tasks where sale_id = $1 order by kind`, [s]));
    expect(t.map((x) => x.kind)).toEqual(["agradecimento", "satisfacao"]);
  });

  it("programa em rascunho não acumula; administrador não ativa; dona ativa e passa a acumular", async () => {
    await asUser(db, admin, (tx) => tx.query(`insert into loyalty_programs (org_id, points_enabled, points_per_real, cashback_enabled, cashback_pct) values ($1, true, 1, true, 5)`, [org]));
    await asOwner((tx) => sale(tx, { customer_id: joana, items: [{ description: "Vestido", quantity: 1, unit_price: 100 }] }));
    let n = await asOwner(async (tx) => (await q1(tx, `select count(*)::int n from loyalty_ledger where customer_id = $1`, [joana])).n);
    expect(n).toBe(0);
    await expect(asUser(db, admin, (tx) => tx.query(`update loyalty_programs set status = 'ativo' where org_id = $1`, [org]))).rejects.toThrow(/proprietários/);
    await asOwner((tx) => tx.query(`update loyalty_programs set status = 'ativo' where org_id = $1`, [org]));
    const s2 = await asOwner((tx) => sale(tx, { customer_id: joana, items: [{ description: "Conjunto", quantity: 1, unit_price: 200 }] }));
    const b = await asOwner(async (tx) => (await q1(tx, `select public.loyalty_balance($1) b`, [joana])).b);
    expect(b).toMatchObject({ pontos: 200, cashback: 10 });
    await asOwner((tx) => tx.query(`select public.cancel_sale($1, 'teste')`, [s2]));
    const b2 = await asOwner(async (tx) => (await q1(tx, `select public.loyalty_balance($1) b`, [joana])).b);
    expect(b2).toMatchObject({ pontos: 0, cashback: 0 });
  });

  it("alterar regra financeira de programa ativo sem ser proprietário volta para aprovação", async () => {
    await asUser(db, admin, (tx) => tx.query(`update loyalty_programs set cashback_pct = 10 where org_id = $1`, [org]));
    const p = await asOwner((tx) => q1(tx, `select status from loyalty_programs where org_id = $1`, [org]));
    expect(p.status).toBe("aguardando_aprovacao");
    await asOwner((tx) => tx.query(`update loyalty_programs set status = 'ativo' where org_id = $1`, [org]));
  });

  it("resgate não passa do saldo; cupom só ativa com proprietário", async () => {
    await asOwner((tx) => sale(tx, { customer_id: joana, items: [{ description: "Saia", quantity: 1, unit_price: 100 }] }));
    await expect(asOwner((tx) => tx.query(`select public.redeem_loyalty($1, 'cashback_uso', 50)`, [joana]))).rejects.toThrow(/insuficiente/);
    // v0.16.0: cashback só é usado dentro de uma venda (cashback.test.ts); uso avulso é bloqueado
    await expect(asOwner((tx) => tx.query(`select public.redeem_loyalty($1, 'cashback_uso', 5)`, [joana]))).rejects.toThrow(/registro da venda/);
    const b = await asOwner(async (tx) => (await q1(tx, `select public.loyalty_balance($1) b`, [joana])).b);
    expect(Number(b.cashback)).toBe(10);   // duas compras de R$ 100 a 5%, saldo intacto
    await expect(asUser(db, admin, (tx) => tx.query(`insert into loyalty_coupons (org_id, code, kind, value, valid_from, valid_until, status) values ($1, 'VIP10', 'percentual', 10, current_date, current_date + 30, 'ativo')`, [org])))
      .rejects.toThrow(/proprietários/);
  });
});

describe("LGPD", () => {
  it("dado de criança exige consentimento do responsável e não aceita dia de nascimento", async () => {
    await expect(asOwner((tx) => tx.query(`insert into customer_children (org_id, customer_id, guardian_consent) values ($1, $2, false)`, [org, maria]))).rejects.toThrow(/check/);
    await expect(asOwner((tx) => tx.query(`insert into customer_children (org_id, customer_id, guardian_consent, birth_month) values ($1, $2, true, '2023-05-14')`, [org, maria]))).rejects.toThrow(/check/);
    await asOwner((tx) => tx.query(`insert into customer_children (org_id, customer_id, guardian_consent, birth_month, current_size) values ($1, $2, true, '2023-05-01', '2')`, [org, maria]));
  });

  it("consentimento é registro imutável e o último registro define o status", async () => {
    await asOwner((tx) => tx.query(`insert into customer_consents (org_id, customer_id, channel, granted, source) values ($1, $2, 'whatsapp', true, 'loja')`, [org, maria]));
    let c = await asOwner((tx) => q1(tx, `select marketing_consent from customers where id = $1`, [maria]));
    expect(c.marketing_consent).toBe(true);
    await asOwner((tx) => tx.query(`insert into customer_consents (org_id, customer_id, channel, granted, source) values ($1, $2, 'whatsapp', false, 'whatsapp')`, [org, maria]));
    c = await asOwner((tx) => q1(tx, `select marketing_consent from customers where id = $1`, [maria]));
    expect(c.marketing_consent).toBe(false);
    const n = await asOwner(async (tx) => (await tx.query(`update customer_consents set granted = true where customer_id = $1`, [maria])).affectedRows);
    expect(n).toBe(0);
  });

  it("anonimizar remove dados da criança e preferências", async () => {
    const x = await asOwner(async (tx) => (await q1(tx, `insert into customers (org_id, name, phone, usual_sizes) values ($1, 'Teste LGPD', '11 90000-0000', '{4}') returning id`, [org])).id);
    await asOwner((tx) => tx.query(`insert into customer_children (org_id, customer_id, guardian_consent) values ($1, $2, true)`, [org, x]));
    await asOwner((tx) => tx.query(`select public.anonymize_customer($1)`, [x]));
    const r = await asOwner((tx) => q1(tx, `select name, phone, usual_sizes, (select count(*)::int from customer_children where customer_id = $1) kids from customers where id = $1`, [x]));
    expect(r).toEqual({ name: "Cliente anonimizado", phone: null, usual_sizes: [], kids: 0 });
  });
});

describe("métricas, segmentos e oportunidades", () => {
  it("ficha calcula total, compras, ticket, marcas, tamanhos e segmentos", async () => {
    const st = await asOwner((tx) => q1(tx, `select * from public.crm_customer_stats($1) where customer_id = $2`, [org, maria]));
    expect(st.orders).toBe(1);
    expect(Number(st.total_spent)).toBe(100);
    expect(st.top_brands[0].nome).toBe("Kyly");
    expect(st.top_sizes[0].nome).toBe("P");
    expect(st.segments).toEqual(expect.arrayContaining(["novos", "potenciais"]));
    expect(st.rfm_segment).toBeTruthy();
  });

  it("cruza oportunidades com estoque real: novidade da marca no tamanho que compra", async () => {
    await asOwner(async (tx) => {
      // compra antiga de tamanho P (6 meses) para gerar upgrade
      await tx.query(`select public.import_sales($1, $2, $3::jsonb)`, [org, unit, JSON.stringify([{ external_id: "OLD-1", sold_at: new Date(Date.now() - 200 * 864e5).toISOString(),
        customer_name: "Maria Souza", customer_phone: "(16) 99999-0001", payment_method: "pix", items: [{ description: "Macacão", brand_name: "Kyly", size: "P", quantity: 1, unit_price: 80 }] }])]);
      const p = (await q1(tx, `insert into products (org_id, sku, name, brand_id, size, cost_price, sale_price) values ($1, 'KY-P', 'Body Kyly P', $2, 'P', 20, 60) returning id`, [org, kyly])).id;
      await tx.query(`insert into stock_levels (product_id, unit_id, org_id, quantity) values ($1, $2, $3, 5)`, [p, unit, org]);
    });
    const o = await asOwner(async (tx) => (await q1(tx, `select public.get_crm_opportunities($1) o`, [org])).o);
    const mine = o.oportunidades.filter((x: Row) => x.customer_id === maria);
    expect(mine.map((x: Row) => x.kind)).toEqual(expect.arrayContaining(["novidades"]));
    const nov = mine.find((x: Row) => x.kind === "novidades");
    expect(nov.produtos[0].sku).toBe("KY-P");
    expect(o.estoque_disponivel).toBe(true);
  });

  it("fila diária cria tarefas uma única vez por dia", async () => {
    const n1 = await asOwner(async (tx) => (await q1(tx, `select public.generate_crm_queue($1) n`, [org])).n);
    const n2 = await asOwner(async (tx) => (await q1(tx, `select public.generate_crm_queue($1) n`, [org])).n);
    expect(n1).toBeGreaterThan(0);
    expect(n2).toBe(0);
  });
});

describe("importação de clientes", () => {
  it("deduplica por telefone (com ou sem 55) e e-mail; mescla só campos vazios; registra consentimento explícito", async () => {
    const r = await asOwner(async (tx) => (await q1(tx, `select public.import_customers($1, $2::jsonb, 'mesclar', 'base.xlsx') r`, [org, JSON.stringify([
      { name: "Maria S.", phone: "5516999990001", city: "Jaboticabal", consent: "true" },
      { name: "Joana", email: "JOANA@x.com", city: "Taquaritinga" },
      { name: "Nova Cliente", phone: "16977770003", brands: ["Kyly"], sizes: ["4"], consent: "false" },
      { name: "X", phone: "1" },
    ])])).r);
    expect(r).toMatchObject({ criados: 1, mesclados: 2 });
    expect(r.erros.length).toBe(1);
    const m = await asOwner((tx) => q1(tx, `select name, city, marketing_consent from customers where id = $1`, [maria]));
    expect(m).toEqual({ name: "Maria Souza", city: "Jaboticabal", marketing_consent: true });
    const nova = await asOwner((tx) => q1(tx, `select usual_sizes, preferred_brand_ids = array[$2::uuid] as brand, marketing_consent from customers where name = 'Nova Cliente' and org_id = $1`, [org, kyly]));
    expect(nova).toEqual({ usual_sizes: ["4"], brand: true, marketing_consent: false });
  });

  it("vendedora não importa clientes", async () => {
    await expect(asUser(db, seller, (tx) => tx.query(`select public.import_customers($1, '[]'::jsonb)`, [org]))).rejects.toThrow(/Sem permissão/);
  });
});
