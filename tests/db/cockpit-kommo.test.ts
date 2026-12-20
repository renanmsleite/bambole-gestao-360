import { describe, it, expect, beforeAll } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { createTestDb, createUser, asUser } from "./setup";

let db: PGlite;
let owner: string, other: string, org: string, org2: string;
type Row = Record<string, any>;
const q1 = async (tx: Transaction, sql: string, p: unknown[] = []) => (await tx.query<Row>(sql, p)).rows[0]!;
const as = <T>(u: string, fn: (tx: Transaction) => Promise<T>) => asUser(db, u, fn);
const rows = (u: string, sql: string, p: unknown[] = []) => as(u, async (tx) => (await tx.query<Row>(sql, p)).rows);
const raw = async (sql: string, p: unknown[] = []) => (await db.query<Row>(sql, p)).rows;

beforeAll(async () => {
  db = await createTestDb();
  owner = await createUser(db, "dona@kommo.test", "Dona");
  other = await createUser(db, "outra@kommo.test", "Outra loja");
  org = await as(owner, async (tx) => (await q1(tx, `select public.create_organization('Bambolê Kommo') id`)).id);
  org2 = await as(other, async (tx) => (await q1(tx, `select public.create_organization('Outra Loja') id`)).id);
});

describe("Cockpit: espelho do Kommo e conversas do Meta", () => {
  it("aceita o provedor kommo e guarda conversas nos resultados de anúncio, sem mexer nos dados existentes", async () => {
    await as(owner, (tx) => tx.query(`insert into integration_connections (org_id, provider, config) values ($1, 'kommo', '{"subdomain":"bambole"}')`, [org]));
    const camp = (await raw(`insert into ad_campaigns (org_id, name, platform) values ($1, 'Natal', 'meta') returning id`, [org]))[0]!.id;
    await raw(`insert into ad_results (org_id, ad_campaign_id, period_start, period_end, spend) values ($1, $2, '2026-12-01', '2026-12-01', 50)`, [org, camp]);
    const r = (await raw(`select conversations from ad_results where ad_campaign_id = $1`, [camp]))[0]!;
    expect(r.conversations).toBeNull(); // sem dado, não zero
  });

  it("isolamento por organização e escrita só pelo servidor", async () => {
    await raw(`insert into kommo_stages (org_id, status_id, pipeline_id, pipeline_name, name, sort, kind) values ($1, 10, 1, 'Vendas', 'Entrada', 0, 'entrada')`, [org]);
    await raw(`insert into kommo_leads (org_id, lead_id, name, price, status_id) values ($1, 5, 'Maria', 120, 142)`, [org]);
    await raw(`insert into kommo_tasks (org_id, task_id, lead_id, text) values ($1, 9, 5, 'Retornar')`, [org]);
    for (const t of ["kommo_stages", "kommo_leads", "kommo_tasks"]) {
      expect((await rows(owner, `select * from ${t}`)).length).toBe(1);
      expect((await rows(other, `select * from ${t}`)).length).toBe(0);
    }
    await expect(as(owner, (tx) => tx.query(`insert into kommo_leads (org_id, lead_id) values ($1, 6)`, [org]))).rejects.toThrow(/row-level security|permission denied/);
    await expect(as(other, (tx) => tx.query(`insert into kommo_leads (org_id, lead_id) values ($1, 7)`, [org2]))).rejects.toThrow(/row-level security|permission denied/);
  });
});
