import { describe, it, expect, beforeAll } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { createTestDb, createUser, asUser } from "./setup";

let db: PGlite;
let owner: string, adm: string, seller: string, fin: string, org: string, unit: string;
type Row = Record<string, any>;
const q1 = async (tx: Transaction, sql: string, p: unknown[] = []) => (await tx.query<Row>(sql, p)).rows[0]!;
const as = <T>(u: string, fn: (tx: Transaction) => Promise<T>) => asUser(db, u, fn);
const rows = (u: string, sql: string, p: unknown[] = []) => as(u, async (tx) => (await tx.query<Row>(sql, p)).rows);
const raw = async (sql: string, p: unknown[] = []) => (await db.query<Row>(sql, p)).rows;
const today = async () => (await raw(`select (now() at time zone 'America/Sao_Paulo')::date::text d`))[0]!.d as string;

beforeAll(async () => {
  db = await createTestDb();
  owner = await createUser(db, "dona@ia.test", "Dona");
  adm = await createUser(db, "adm@ia.test", "Adm");
  seller = await createUser(db, "vend@ia.test", "Vendedora");
  fin = await createUser(db, "fin@ia.test", "Financeiro");
  org = await as(owner, async (tx) => (await q1(tx, `select public.create_organization('Bambolê IA') id`)).id);
  await as(owner, async (tx) => {
    for (const [u, r] of [[adm, "administrador"], [seller, "vendedor"], [fin, "financeiro"]]) await tx.query(`select public.add_member($1, $2, $3)`, [org, u, r]);
    unit = (await q1(tx, `select id from units where org_id = $1`, [org])).id;
  });
});

describe("Inteligência: configurações, custos e registro de uso", () => {
  it("empresa nova recebe configurações; só quem tem ia.configuracoes edita", async () => {
    expect((await rows(seller, `select monthly_budget_usd from ai_settings`))[0]!.monthly_budget_usd).toBe("25.00");
    await as(seller, (tx) => tx.query(`update ai_settings set monthly_budget_usd = 999`));
    expect((await rows(owner, `select monthly_budget_usd from ai_settings`))[0]!.monthly_budget_usd).toBe("25.00");
    await as(adm, (tx) => tx.query(`update ai_settings set monthly_budget_usd = 1, user_daily_limit = 2`));
    expect((await rows(owner, `select monthly_budget_usd from ai_settings`))[0]!.monthly_budget_usd).toBe("1.00");
  });

  it("orçamento mensal e limite diário por pessoa bloqueiam novas consultas", async () => {
    const b0 = await as(seller, async (tx) => (await q1(tx, `select public.ai_budget($1) b`, [org])).b);
    expect(b0.allowed).toBe(true);
    // o registro é feito pelo servidor (service_role) — v0.15.0
    for (let i = 0; i < 2; i++) await raw(`insert into ai_usage (org_id, user_id, feature, status, cost_usd) values ($1, $2, 'assistente', 'ok', 0.01)`, [org, seller]);
    const b1 = await as(seller, async (tx) => (await q1(tx, `select public.ai_budget($1) b`, [org])).b);
    expect(b1.allowed).toBe(false);
    expect(b1.reason).toMatch(/limite diário/);
    expect((await as(adm, async (tx) => (await q1(tx, `select public.ai_budget($1) b`, [org])).b)).allowed).toBe(true);
    await raw(`insert into ai_usage (org_id, user_id, feature, status, cost_usd) values ($1, $2, 'conselho', 'ok', 1.5)`, [org, adm]);
    const b2 = await as(adm, async (tx) => (await q1(tx, `select public.ai_budget($1) b`, [org])).b);
    expect(b2.allowed).toBe(false);
    expect(b2.reason).toMatch(/orçamento mensal/);
    await as(adm, (tx) => tx.query(`update ai_settings set monthly_budget_usd = 25, user_daily_limit = 40`));
  });

  it("registro de uso: cada um vê o seu; gestão vê todos; usuário não grava consumo (nem o próprio)", async () => {
    expect((await rows(seller, `select * from ai_usage`)).length).toBe(2);
    expect((await rows(adm, `select * from ai_usage`)).length).toBe(3);
    await expect(as(seller, (tx) => tx.query(`insert into ai_usage (org_id, user_id, feature, status) values ($1, $2, 'assistente', 'ok')`, [org, adm]))).rejects.toThrow(/row-level security/);
    await expect(as(seller, (tx) => tx.query(`insert into ai_usage (org_id, user_id, feature, status) values ($1, auth.uid(), 'assistente', 'ok')`, [org]))).rejects.toThrow(/row-level security/);
  });
});

describe("Inteligência: conversas, conselho e memória", () => {
  it("conversas são privadas de cada pessoa", async () => {
    const c = await as(seller, async (tx) => {
      const r = await q1(tx, `insert into ai_conversations (org_id, specialist, title) values ($1, 'diretor_comercial', 'Meta') returning id`, [org]);
      await tx.query(`insert into ai_messages (conversation_id, org_id, role, content) values ($1, $2, 'user', 'Quanto preciso vender hoje?')`, [r.id, org]);
      return r.id as string;
    });
    expect((await rows(seller, `select * from ai_messages`)).length).toBe(1);
    expect((await rows(owner, `select * from ai_conversations`)).length).toBe(0);
    expect((await rows(owner, `select * from ai_messages`)).length).toBe(0);
    await expect(as(owner, (tx) => tx.query(`insert into ai_messages (conversation_id, org_id, role, content) values ($1, $2, 'user', 'x')`, [c, org]))).rejects.toThrow(/row-level security/);
  });

  it("conselho exige permissão própria e a sessão só é vista por quem pediu", async () => {
    await expect(as(seller, (tx) => tx.query(`insert into ai_council_sessions (org_id, problem_key, problem, specialists) values ($1, 'caixa', 'Caixa apertado', '{diretor_financeiro}')`, [org]))).rejects.toThrow(/row-level security/);
    await as(adm, (tx) => tx.query(`insert into ai_council_sessions (org_id, problem_key, problem, specialists) values ($1, 'caixa', 'Caixa apertado', '{diretor_financeiro}')`, [org]));
    expect((await rows(adm, `select * from ai_council_sessions`)).length).toBe(1);
    expect((await rows(owner, `select * from ai_council_sessions`)).length).toBe(0);
  });

  it("memória empresarial: leitura para quem usa a IA, edição só com ia.memoria, itens restritos ocultos", async () => {
    expect((await rows(seller, `select * from knowledge_entries`)).length).toBe(3);
    await expect(as(seller, (tx) => tx.query(`insert into knowledge_entries (org_id, category, title, content) values ($1, 'marcas', 'Marca X', 'Teste')`, [org]))).rejects.toThrow(/row-level security/);
    await as(adm, (tx) => tx.query(`insert into knowledge_entries (org_id, category, title, content, restricted) values ($1, 'estrategias', 'Plano 2027', 'Abrir segunda loja', true)`, [org]));
    expect((await rows(seller, `select * from knowledge_entries`)).length).toBe(3);
    expect((await rows(adm, `select * from knowledge_entries`)).length).toBe(4);
    const r = await as(adm, async (tx) => q1(tx, `update knowledge_entries set status = 'desatualizado' where title = 'Plano 2027' returning updated_by`));
    expect(r.updated_by).toBe(adm);
    await as(seller, (tx) => tx.query(`delete from knowledge_entries`));
    expect((await rows(adm, `select * from knowledge_entries`)).length).toBe(4);
  });

  it("tarefa pode nascer de uma recomendação da IA", async () => {
    await as(owner, (tx) => tx.query(`insert into tasks (org_id, title, source, module, priority) values ($1, 'Ligar para fornecedor', 'ia', 'ia', 'alta')`, [org]));
    expect((await rows(owner, `select * from tasks where source = 'ia'`)).length).toBe(1);
  });
});

describe("Inteligência: alertas proativos e relatórios", () => {
  it("regras disparam com dados reais, respeitam o módulo de quem vê e se resolvem sozinhas", async () => {
    const t = await today();
    let supplier = "", entry = "";
    await as(owner, async (tx) => {
      supplier = (await q1(tx, `insert into suppliers (org_id, name) values ($1, 'Fornecedora A') returning id`, [org])).id;
      entry = (await q1(tx, `insert into financial_entries (org_id, kind, description, supplier_id, amount, due_date, competence_date) values ($1, 'pagar', 'Boleto coleção', $2, 1200, $3::date - 10, $3::date - 40) returning id`, [org, supplier, t])).id;
      await tx.query(`insert into tasks (org_id, title, due_date, priority) values ($1, 'Vitrine de verão', $2::date - 3, 'media')`, [org, t]);
      await tx.query(`insert into financial_accounts (org_id, name, type, opening_balance) values ($1, 'Caixa', 'caixa', 500)`, [org]);
    });
    const r = await as(owner, async (tx) => (await q1(tx, `select public.ai_refresh_alerts($1) r`, [org])).r);
    expect(r.abertos).toBeGreaterThanOrEqual(3);
    const ownerRules = (await rows(owner, `select rule, severity from ai_alerts where status = 'aberto'`)).map((x) => x.rule);
    expect(ownerRules).toEqual(expect.arrayContaining(["fornecedores_vencidos", "tarefas_atrasadas", "caixa_insuficiente"]));
    const sellerRules = (await rows(seller, `select rule from ai_alerts`)).map((x) => x.rule);
    expect(sellerRules).not.toContain("fornecedores_vencidos");
    expect(sellerRules).not.toContain("caixa_insuficiente");
    // Só o estado pode mudar
    await expect(as(owner, (tx) => tx.query(`update ai_alerts set title = 'x' where rule = 'tarefas_atrasadas'`))).rejects.toThrow(/estado do alerta/);
    const ig = await as(owner, async (tx) => q1(tx, `update ai_alerts set status = 'ignorado' where rule = 'tarefas_atrasadas' returning resolved_by`));
    expect(ig.resolved_by).toBe(owner);
    // Condição some → resolvido automaticamente
    await raw(`update financial_entries set status = 'pago', paid_amount = amount, paid_at = $2 where id = $1`, [entry, t]);
    await as(owner, (tx) => tx.query(`select public.ai_refresh_alerts($1)`, [org]));
    const st = await rows(owner, `select rule, status from ai_alerts`);
    expect(st.find((x) => x.rule === "fornecedores_vencidos")!.status).toBe("resolvido");
    expect(st.find((x) => x.rule === "tarefas_atrasadas")!.status).toBe("ignorado");
  });

  it("estoque parado e insuficiente", async () => {
    await as(owner, async (tx) => {
      const p = (await q1(tx, `insert into products (org_id, sku, name, cost_price, sale_price) values ($1, 'PAR1', 'Macacão parado', 40, 99) returning id`, [org])).id;
      await tx.query(`update products set created_at = now() - interval '200 days' where id = $1`, [p]);
    });
    const p = (await raw(`select id from products where sku = 'PAR1'`))[0]!.id;
    await raw(`select public.apply_stock($1, $2, $3, 5, 'entrada', null, null)`, [org, unit, p]);
    await as(owner, (tx) => tx.query(`select public.ai_refresh_alerts($1)`, [org]));
    const a = (await rows(owner, `select data from ai_alerts where rule = 'estoque_parado'`))[0]!;
    expect(Number(a.data.capital_custo)).toBe(200);
    expect((await rows(seller, `select 1 from ai_alerts where rule = 'estoque_parado'`)).length).toBe((await rows(seller, `select public.has_perm($1, 'estoque', 'view') ok`, [org]))[0]!.ok ? 1 : 0);
  });

  it("relatório diário: meta do dia pelos dias de funcionamento restantes; exige ia.relatorios", async () => {
    const t = await today();
    await as(owner, (tx) => tx.query(`insert into sales_goals (org_id, month, amount) values ($1, date_trunc('month', $2::date)::date, 30000)`, [org, t]));
    const f = await as(owner, async (tx) => (await q1(tx, `select public.ai_report_facts($1, 'diario', null) f`, [org])).f);
    expect(f.tipo).toBe("diario");
    expect(Number(f.comercial.meta_mes)).toBe(30000);
    expect(f.comercial.dias_restantes).toBeGreaterThan(0);
    expect(Number(f.comercial.meta_do_dia)).toBeCloseTo((30000 - Number(f.comercial.mes_ate_ontem)) / f.comercial.dias_restantes, 1);
    expect(Number(f.financeiro.saldo_contas)).toBe(500);
    expect(Array.isArray(f.alertas)).toBe(true);
    await expect(as(seller, (tx) => tx.query(`select public.ai_report_facts($1, 'diario', null)`, [org]))).rejects.toThrow(/Sem permissão/);
    expect((await as(fin, async (tx) => (await q1(tx, `select public.ai_report_facts($1, 'semanal', null) f`, [org])).f)).tipo).toBe("semanal");
  });

  it("relatório semanal cobre a semana anterior completa", async () => {
    const f = await as(owner, async (tx) => (await q1(tx, `select public.ai_report_facts($1, 'semanal', '2026-12-02') f`, [org])).f);
    expect(f.inicio).toBe("2026-11-23");
    expect(f.fim).toBe("2026-11-29");
    expect(f.vendas.por_dia).toHaveLength(7);
    await as(owner, (tx) => tx.query(`insert into ai_reports (org_id, kind, period_start, period_end, facts) values ($1, 'semanal', '2026-11-23', '2026-11-29', $2)`, [org, JSON.stringify(f)]));
    expect((await rows(seller, `select * from ai_reports`)).length).toBe(0);
    expect((await rows(fin, `select * from ai_reports`)).length).toBe(1);
  });

  it("funções internas de cálculo não ficam expostas", async () => {
    await expect(as(owner, (tx) => tx.query(`select public.ai_cash_balance($1, current_date)`, [org]))).rejects.toThrow(/permission denied/);
  });
});
