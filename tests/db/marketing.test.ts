import { describe, it, expect, beforeAll } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { createTestDb, createUser, asUser } from "./setup";

let db: PGlite;
let owner: string, mkt: string, seller: string;
let org: string, unit: string, kyly: string, product: string, camp: string;
type Row = Record<string, any>;
const q1 = async (tx: Transaction, sql: string, p: unknown[] = []) => (await tx.query<Row>(sql, p)).rows[0]!;
const asOwner = <T>(fn: (tx: Transaction) => Promise<T>) => asUser(db, owner, fn);
const asMkt = <T>(fn: (tx: Transaction) => Promise<T>) => asUser(db, mkt, fn);

beforeAll(async () => {
  db = await createTestDb();
  owner = await createUser(db, "dona@mkt.test", "Dona");
  mkt = await createUser(db, "mkt@mkt.test", "Marketing");
  seller = await createUser(db, "vend@mkt.test", "Vendedora");
  org = await asOwner(async (tx) => (await q1(tx, `select public.create_organization('Bambolê Marketing') id`)).id);
  await asOwner(async (tx) => {
    await tx.query(`select public.add_member($1, $2, 'marketing')`, [org, mkt]);
    await tx.query(`select public.add_member($1, $2, 'vendedor')`, [org, seller]);
    unit = (await q1(tx, `select id from units where org_id = $1`, [org])).id;
    kyly = (await q1(tx, `select id from brands where org_id = $1 and name = 'Kyly'`, [org])).id;
    product = (await q1(tx, `insert into products (org_id, sku, name, brand_id, cost_price, sale_price, created_at)
      values ($1, 'KY-9', 'Jaqueta', $2, 60, 150, now() - interval '200 days') returning id`, [org, kyly])).id;
    await tx.query(`insert into stock_levels (product_id, unit_id, org_id, quantity) values ($1, $2, $3, 8)`, [product, unit, org]);
  });
});

describe("campanhas: estágios e aprovação", () => {
  it("marketing cria campanha como ideia; não consegue agendar sem aprovação", async () => {
    camp = await asMkt(async (tx) => (await q1(tx, `insert into campaigns (org_id, name, starts_on, ends_on, objective, budget, revenue_goal)
      values ($1, 'Natal Bambolê', current_date, current_date + 20, 'Vender presentes', 1500, 20000) returning id`, [org])).id);
    const c = await asMkt((tx) => q1(tx, `select stage, status, approval_status from campaigns where id = $1`, [camp]));
    expect(c).toEqual({ stage: "ideia", status: "planejada", approval_status: "pendente" });
    await expect(asMkt((tx) => tx.query(`update campaigns set stage = 'agendada' where id = $1`, [camp]))).rejects.toThrow(/aprovada antes/);
  });

  it("marketing não aprova; dona aprova e a campanha pode ir ao ar (status ativa)", async () => {
    await expect(asMkt((tx) => tx.query(`update campaigns set approval_status = 'aprovada' where id = $1`, [camp]))).rejects.toThrow(/permissão de aprovação/);
    await asOwner((tx) => tx.query(`update campaigns set approval_status = 'aprovada' where id = $1`, [camp]));
    await asMkt((tx) => tx.query(`update campaigns set stage = 'em_andamento' where id = $1`, [camp]));
    const c = await asOwner((tx) => q1(tx, `select status, approved_by is not null as ok from campaigns where id = $1`, [camp]));
    expect(c).toEqual({ status: "ativa", ok: true });
  });

  it("vendedora não vê o marketing", async () => {
    const n = await asUser(db, seller, async (tx) => (await q1(tx, `select count(*)::int n from creative_pieces`)).n);
    expect(n).toBe(0);
    await expect(asUser(db, seller, (tx) => tx.query(`insert into creative_pieces (org_id, kind, title, content) values ($1, 'headline', 'x', 'y')`, [org]))).rejects.toThrow(/row-level/);
  });
});

describe("nada é publicado sem aprovação", () => {
  it("post não pode ir de produção para publicado; só depois de aprovado", async () => {
    const p = await asMkt(async (tx) => (await q1(tx, `insert into editorial_posts (org_id, scheduled_at, channel, format, title, status)
      values ($1, now() + interval '1 day', 'instagram', 'reels', 'Look de Natal', 'producao') returning id`, [org])).id);
    await expect(asMkt((tx) => tx.query(`update editorial_posts set status = 'publicado' where id = $1`, [p]))).rejects.toThrow(/aprovado antes/);
    await expect(asMkt((tx) => tx.query(`update editorial_posts set status = 'aprovado' where id = $1`, [p]))).rejects.toThrow(/permissão de aprovação/);
    await asOwner((tx) => tx.query(`update editorial_posts set status = 'aprovado' where id = $1`, [p]));
    await asMkt((tx) => tx.query(`update editorial_posts set status = 'publicado', published_url = 'https://instagram.com/p/x' where id = $1`, [p]));
    const r = await asOwner((tx) => q1(tx, `select status from editorial_posts where id = $1`, [p]));
    expect(r.status).toBe("publicado");
  });

  it("mensagem do Grupo VIP só pode ser marcada como enviada depois de aprovada", async () => {
    const v = await asMkt(async (tx) => (await q1(tx, `insert into vip_messages (org_id, planned_at, kind, title, content, offer_valid_until)
      values ($1, now(), 'oferta', 'Pré-venda VIP', 'Texto', current_date + 3) returning id`, [org])).id);
    await expect(asMkt((tx) => tx.query(`update vip_messages set status = 'enviado' where id = $1`, [v]))).rejects.toThrow(/aprovado antes/);
  });

  it("peça criada por IA nasce como rascunho e não pode nascer aprovada por quem não aprova", async () => {
    await expect(asMkt((tx) => tx.query(`insert into creative_pieces (org_id, kind, title, content, source, status) values ($1, 'copy_instagram', 'Copy', 'texto', 'ia', 'aprovado')`, [org])))
      .rejects.toThrow(/permissão de aprovação/);
    const r = await asMkt((tx) => q1(tx, `insert into creative_pieces (org_id, kind, title, content, source) values ($1, 'copy_instagram', 'Copy', 'texto', 'ia') returning status`, [org]));
    expect(r.status).toBe("rascunho");
  });
});

describe("resultados e radar", () => {
  it("resultado da campanha soma vendas marcadas, tráfego e influenciadoras", async () => {
    await asOwner(async (tx) => {
      await tx.query(`select public.register_sale($1::jsonb)`, [JSON.stringify({ org_id: org, unit_id: unit, payment_method: "pix", campaign_id: camp,
        items: [{ description: "Vestido", quantity: 2, unit_price: 200, unit_cost: 80 }] })]);
      const ad = (await q1(tx, `insert into ad_campaigns (org_id, campaign_id, name, platform) values ($1, $2, 'Natal Meta', 'meta') returning id`, [org, camp])).id;
      await tx.query(`insert into ad_results (org_id, ad_campaign_id, period_start, period_end, spend, clicks, impressions, conversions, revenue) values ($1, $2, current_date, current_date, 300, 120, 10000, 2, 400)`, [org, ad]);
      const inf = (await q1(tx, `insert into influencers (org_id, name, instagram) values ($1, 'Mãe Blogueira', '@mae') returning id`, [org])).id;
      await tx.query(`insert into influencer_partnerships (org_id, influencer_id, campaign_id, kind, status, fee, barter_value) values ($1, $2, $3, 'mista', 'fechada', 500, 250)`, [org, inf, camp]);
    });
    const r = await asOwner(async (tx) => (await q1(tx, `select public.get_campaign_results($1) r`, [camp])).r);
    expect(Number(r.faturamento)).toBe(400);
    expect(Number(r.gasto_trafego)).toBe(300);
    expect(Number(r.custo_influenciadoras)).toBe(750);
    expect(Number(r.investimento_considerado)).toBe(1500); // verba planejada é maior que o gasto lançado
    expect(Number(r.margem_contribuicao)).toBe(240);        // 400 − 160 de custo (PIX sem taxa)
    expect(Number(r.resultado_apos_marketing)).toBe(-1260);
  });

  it("radar aponta estoque parado com desconto máximo que preserva a margem mínima", async () => {
    const r = await asOwner(async (tx) => (await q1(tx, `select public.get_marketing_radar($1) r`, [org])).r);
    const item = r.estoque_parado.find((x: Row) => x.sku === "KY-9");
    expect(item).toBeTruthy();
    expect(Number(item.margem_pct)).toBe(60);
    // margem mínima padrão 35%: 1 − 60 / (150 × 0,65) = 38,5%
    expect(Number(item.desconto_maximo_pct)).toBe(38.5);
    expect(r.campanhas_vigentes.map((c: Row) => c.name)).toContain("Natal Bambolê");
  });

  it("visão geral conta aprovações pendentes e investimento do mês", async () => {
    const o = await asOwner(async (tx) => (await q1(tx, `select public.get_marketing_overview($1) o`, [org])).o);
    expect(Number(o.investimento_mes.trafego)).toBe(300);
    expect(o.campanhas_ativas.length).toBe(1);
    expect(Number(o.receita_atribuida_mes)).toBe(400);
  });
});
