import { describe, it, expect, beforeAll } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { createTestDb, createUser, asUser } from "./setup";

let db: PGlite;
let owner: string, owner2: string, adm: string, fin: string, org: string, unit: string, partnerA: string, partnerB: string;
type Row = Record<string, any>;
const q1 = async (tx: Transaction, sql: string, p: unknown[] = []) => (await tx.query<Row>(sql, p)).rows[0]!;
const as = <T>(u: string, fn: (tx: Transaction) => Promise<T>) => asUser(db, u, fn);
const count = (u: string, sql: string, p: unknown[] = []) => as(u, async (tx) => (await q1(tx, `select count(*)::int n from (${sql}) x`, p)).n as number);
const raw = async (sql: string, p: unknown[] = []) => (await db.query<Row>(sql, p)).rows;

beforeAll(async () => {
  db = await createTestDb();
  owner = await createUser(db, "dona@soc.test", "Dona");
  owner2 = await createUser(db, "socio2@soc.test", "Sócio 2");
  adm = await createUser(db, "adm@soc.test", "Adm");
  fin = await createUser(db, "fin@soc.test", "Fin");
  org = await as(owner, async (tx) => (await q1(tx, `select public.create_organization('Bambolê Sócios') id`)).id);
  await as(owner, async (tx) => {
    for (const [u, r] of [[owner2, "proprietario"], [adm, "administrador"], [fin, "financeiro"]]) await tx.query(`select public.add_member($1, $2, $3)`, [org, u, r]);
    unit = (await q1(tx, `select id from units where org_id = $1`, [org])).id;
    partnerA = (await q1(tx, `insert into partners (org_id, name, user_id, share_pct) values ($1, 'Dona', $2, 60) returning id`, [org, owner])).id;
    partnerB = (await q1(tx, `insert into partners (org_id, name, share_pct) values ($1, 'Sócio 2', 40) returning id`, [org])).id;
  });
});

describe("Espaço dos Sócios: acesso", () => {
  it("só o proprietário autorizado entra; outro proprietário, administrador e financeiro não", async () => {
    expect(await as(owner, async (tx) => (await q1(tx, `select public.is_partner($1) ok`, [org])).ok)).toBe(true);
    expect(await as(owner2, async (tx) => (await q1(tx, `select public.is_partner($1) ok`, [org])).ok)).toBe(false);
    for (const u of [owner2, adm, fin]) {
      expect(await count(u, `select 1 from partners`)).toBe(0);
      expect(await count(u, `select 1 from growth_stages`)).toBe(0);
      await expect(as(u, (tx) => tx.query(`select public.get_partner_panel($1, '2026-11-01', '2026-11-30')`, [org]))).rejects.toThrow(/sócios autorizados/);
      await expect(as(u, (tx) => tx.query(`insert into decision_log (org_id, title, decided_on) values ($1, 'Teste', '2026-11-01')`, [org]))).rejects.toThrow(/row-level security/);
    }
    expect(await count(owner, `select 1 from partners`)).toBe(2);
    expect(await count(owner, `select 1 from growth_stages`)).toBe(6);
  });

  it("override na matriz de permissões não abre o módulo", async () => {
    await raw(`insert into member_permissions (org_id, user_id, permission_key, can_view, can_create, can_edit, can_delete) values ($1, $2, 'socios', true, true, true, true)`, [org, adm]).catch(() => undefined);
    expect(await count(adm, `select 1 from partners`)).toBe(0);
  });

  it("sócio autoriza outro proprietário; não autoriza quem não é proprietário; não remove o último", async () => {
    await expect(as(owner, (tx) => tx.query(`select public.partner_authorize($1, $2)`, [org, adm]))).rejects.toThrow(/Só proprietários/);
    await expect(as(owner2, (tx) => tx.query(`select public.partner_authorize($1, $2)`, [org, owner2]))).rejects.toThrow(/sócios autorizados/);
    await as(owner, (tx) => tx.query(`select public.partner_authorize($1, $2)`, [org, owner2]));
    expect(await count(owner2, `select 1 from partners`)).toBe(2);
    await as(owner2, (tx) => tx.query(`select public.partner_revoke($1, $2)`, [org, owner2]));
    expect(await count(owner2, `select 1 from partners`)).toBe(0);
    await expect(as(owner, (tx) => tx.query(`select public.partner_revoke($1, $2)`, [org, owner]))).rejects.toThrow(/último sócio/);
    expect(await count(owner, `select 1 from partner_audit where table_name = 'partner_access'`)).toBe(2);
  });

  it("perder o papel de proprietário corta o acesso na hora", async () => {
    await as(owner, (tx) => tx.query(`select public.partner_authorize($1, $2)`, [org, owner2]));
    await raw(`update memberships set role = 'administrador' where org_id = $1 and user_id = $2`, [org, owner2]);
    expect(await count(owner2, `select 1 from partners`)).toBe(0);
    await raw(`update memberships set role = 'proprietario' where org_id = $1 and user_id = $2`, [org, owner2]);
    expect(await count(owner2, `select 1 from partners`)).toBe(2);
  });

  it("auditoria do módulo é invisível para administradores", async () => {
    expect(await count(owner, `select 1 from partner_audit where table_name = 'partners'`)).toBeGreaterThan(0);
    expect(await count(adm, `select 1 from partner_audit`)).toBe(0);
  });
});

describe("Espaço dos Sócios: dados", () => {
  it("participações não passam de 100%", async () => {
    await expect(as(owner, (tx) => tx.query(`insert into partners (org_id, name, share_pct) values ($1, 'Terceiro', 10)`, [org]))).rejects.toThrow(/100%/);
  });

  it("movimentações dos sócios ficam fora do resultado operacional; pró-labore é separado", async () => {
    // Venda de 1.000 em novembro, despesa operacional (aluguel) de 300
    await as(owner, async (tx) => {
      await tx.query(`select public.register_sale($1::jsonb)`, [JSON.stringify({ org_id: org, unit_id: unit, payment_method: "pix", sold_at: "2026-11-10T12:00:00-03:00", items: [{ description: "Vestido", quantity: 2, unit_price: 500 }] })]);
      const rent = (await q1(tx, `select id from financial_categories where org_id = $1 and name = 'Aluguel e condomínio'`, [org])).id;
      await tx.query(`insert into financial_entries (org_id, kind, description, category_id, amount, due_date, competence_date) values ($1, 'pagar', 'Aluguel', $2, 300, '2026-11-10', '2026-11-10')`, [org, rent]);
      await tx.query(`select public.partner_register_movement($1, $2, 'pro_labore', 200, '2026-11-05', null, true, false, null)`, [org, partnerA]);
      await tx.query(`select public.partner_register_movement($1, $2, 'retirada', 150, '2026-11-20', 'Retirada', true, false, null)`, [org, partnerA]);
      await tx.query(`select public.partner_register_movement($1, $2, 'aporte', 500, '2026-11-02', 'Aporte', true, false, null)`, [org, partnerB]);
      await tx.query(`select public.partner_register_movement($1, $2, 'distribuicao', 80, '2026-11-25', null, false, false, null)`, [org, partnerB]);
    });
    const panel = await as(owner, async (tx) => (await q1(tx, `select public.get_partner_panel($1, '2026-11-01', '2026-11-30') p`, [org])).p);
    expect(Number(panel.metricas.faturamento)).toBe(1000);
    // operacional sem remuneração dos sócios: 1000 - 300 (aluguel); pró-labore e retirada não entram
    expect(Number(panel.metricas.resultado_operacional)).toBe(700);
    expect(Number(panel.metricas.resultado_operacional_pos_prolabore)).toBe(500);
    expect(Number(panel.metricas.pro_labore_dre)).toBe(200);
    expect(panel.socios).toMatchObject({ aportes: 500, retiradas: 150, pro_labore: 200, distribuicoes: 80, sem_socio: 0 });
    expect(Number(panel.socios.saldo_socios)).toBe(500 - 150 - 200 - 80);
    const a = panel.socios.por_socio.find((x: Row) => x.nome === "Dona");
    expect(Number(a.saidas)).toBe(350);
    expect(panel.serie).toHaveLength(12);
    // títulos criados no Financeiro com categorias próprias de sócios
    expect(await count(owner, `select 1 from financial_entries e join financial_categories c on c.id = e.category_id where c.partner_kind is not null`)).toBe(3);
  });

  it("título lançado direto no Financeiro em categoria de sócio aparece no painel (sem sócio)", async () => {
    await as(owner, async (tx) => {
      const cat = (await q1(tx, `select id from financial_categories where org_id = $1 and dre_group = 'retirada_socios' and name = 'Retirada de sócios'`, [org])).id;
      await tx.query(`insert into financial_entries (org_id, kind, description, category_id, amount, due_date, competence_date) values ($1, 'pagar', 'Retirada avulsa', $2, 40, '2026-11-28', '2026-11-28')`, [org, cat]);
    });
    const f = await as(owner, async (tx) => (await q1(tx, `select public.partner_owner_flows($1, '2026-11-01', '2026-11-30') f`, [org])).f);
    expect(Number(f.retiradas)).toBe(190);
    expect(Number(f.sem_socio)).toBe(40);
  });

  it("movimentação vinculada a título não pode ser apagada aqui", async () => {
    const before = await count(owner, `select 1 from partner_movements`);
    await as(owner, (tx) => tx.query(`delete from partner_movements where financial_entry_id is not null`));
    expect(await count(owner, `select 1 from partner_movements`)).toBe(before);
    await as(owner, (tx) => tx.query(`delete from partner_movements where financial_entry_id is null`));
    expect(await count(owner, `select 1 from partner_movements`)).toBe(before - 1);
  });

  it("posição patrimonial soma caixa, estoque, bens e desconta obrigações", async () => {
    const p = await as(owner, async (tx) => {
      await tx.query(`insert into business_assets (org_id, name, category, current_value) values ($1, 'Mobiliário da loja', 'mobiliario', 20000)`, [org]);
      return (await q1(tx, `insert into products (org_id, sku, name, cost_price, sale_price) values ($1, 'P1', 'Peça', 10, 30) returning id`, [org])).id;
    });
    await raw(`select public.apply_stock($1, $2, $3, 7, 'entrada', null, null)`, [org, unit, p]);
    const pos = await as(owner, async (tx) => (await q1(tx, `select public.partner_balance_position($1, '2026-12-01') p`, [org])).p);
    expect(Number(pos.estoque_custo)).toBe(70);
    expect(Number(pos.bens_cadastrados)).toBe(20000);
    // a pagar pendentes: aluguel 300 + pró-labore 200 + retirada 150 + avulsa 40 ; a receber: aporte 500
    expect(Number(pos.a_pagar)).toBe(690);
    expect(Number(pos.a_receber)).toBe(500);
    expect(Number(pos.patrimonio_liquido)).toBe(Number(pos.caixa) + 500 + 70 + 20000 - 690);
  });

  it("jornada de crescimento, decisões e simulações", async () => {
    const g = await as(owner, async (tx) => (await q1(tx, `select public.get_growth_status($1) g`, [org])).g);
    expect(g.meses).toHaveLength(6);
    expect(g.proxima_etapa.revenue_target).toBe(50000);
    await expect(as(owner, (tx) => tx.query(`insert into decision_log (org_id, title, decided_on, outcome) values ($1, 'Abrir e-commerce', '2026-11-01', 'acertou')`, [org]))).rejects.toThrow(/check/);
    const d = await as(owner, async (tx) => q1(tx, `insert into decision_log (org_id, title, decided_on, review_on, investment) values ($1, 'Abrir e-commerce', '2026-11-01', '2026-11-20', 5000) returning id, reviewed_at`, [org]));
    expect(d.reviewed_at).toBeNull();
    const r = await as(owner, async (tx) => q1(tx, `update decision_log set outcome = 'parcial', actual_result = 'Vendeu metade do previsto' where id = $1 returning reviewed_at`, [d.id]));
    expect(r.reviewed_at).not.toBeNull();
    await expect(as(owner, (tx) => tx.query(`insert into expansion_simulations (org_id, kind, title, inputs) values ($1, 'marketing', 'Teste', '{"base":{}}')`, [org]))).rejects.toThrow(/check/);
    await as(owner, (tx) => tx.query(`insert into expansion_simulations (org_id, kind, title, inputs) values ($1, 'marketing', 'Teste', '{"pessimista":{},"base":{},"otimista":{}}')`, [org]));
    await expect(as(owner, (tx) => tx.query(`insert into strategic_goals (org_id, period_type, period_start, title, target_value) values ($1, 'trimestral', '2026-02-01', 'Meta', 100)`, [org]))).rejects.toThrow(/check/);
    await as(owner, (tx) => tx.query(`insert into strategic_goals (org_id, period_type, period_start, title, target_value) values ($1, 'trimestral', '2026-10-01', 'Meta T4', 150000)`, [org]));
  });

  it("empresa nova: primeiro proprietário vira sócio autorizado e ganha as 6 etapas", async () => {
    const u = await createUser(db, "nova@soc.test", "Nova");
    const o = await as(u, async (tx) => (await q1(tx, `select public.create_organization('Outra') id`)).id);
    expect(await as(u, async (tx) => (await q1(tx, `select public.is_partner($1) ok`, [o])).ok)).toBe(true);
    expect(await count(u, `select 1 from growth_stages`)).toBe(6);
    expect(await count(owner, `select 1 from growth_stages where org_id = $1`, [o])).toBe(0);
  });
});
