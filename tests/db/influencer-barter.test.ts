// Permutas das influencers (v0.19.0): movimentos ligados à influencer e ao pacote certos, RLS de marketing.
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb, createUser, asUser } from "./setup";

type Row = Record<string, any>;
let db: PGlite;
let owner: string, other: string;
const ids: Record<string, string> = {};
const as = <T>(u: string, fn: (q: (sql: string, p?: unknown[]) => Promise<Row[]>) => Promise<T>) =>
  asUser(db, u, (tx) => fn(async (sql, p = []) => (await tx.query<Row>(sql, p)).rows));

beforeAll(async () => {
  db = await createTestDb();
  owner = await createUser(db, "dona@x.test", "Dona");
  other = await createUser(db, "outra@x.test", "Outra");
  await as(owner, async (q) => {
    ids.org = (await q(`select public.create_organization('Loja') id`))[0]!.id;
    ids.jess = (await q(`insert into influencers (org_id, name) values ($1, 'Jéssica Tomé') returning id`, [ids.org]))[0]!.id;
    ids.lili = (await q(`insert into influencers (org_id, name) values ($1, 'Lilian Crispolini') returning id`, [ids.org]))[0]!.id;
    ids.pkg = (await q(`insert into influencer_partnerships (org_id, influencer_id, kind, status, start_date, end_date, barter_value) values ($1, $2, 'permuta', 'fechada', '2026-12-01', '2026-12-31', 300) returning id`, [ids.org, ids.jess]))[0]!.id;
  });
  await as(other, async (q) => { ids.org2 = (await q(`select public.create_organization('Outra') id`))[0]!.id; });
}, 300_000);

describe("permutas", () => {
  it("registra divulgação com data e retiradas que descontam do pacote", async () => {
    await as(owner, async (q) => {
      await q(`insert into influencer_deliverables (org_id, partnership_id, description, format, delivered_at, status) values ($1, $2, '3 stories do conjunto novo', 'Stories', '2026-12-04', 'entregue')`, [ids.org, ids.pkg]);
      await q(`insert into influencer_barter_moves (org_id, influencer_id, partnership_id, move_date, kind, amount, description) values ($1, $2, $3, '2026-12-05', 'retirada', 180, '2 conjuntos')`, [ids.org, ids.jess, ids.pkg]);
      await q(`insert into influencer_barter_moves (org_id, influencer_id, partnership_id, move_date, kind, amount, description) values ($1, $2, $3, '2026-12-10', 'retirada', 200, '1 vestido + tênis')`, [ids.org, ids.jess, ids.pkg]);
    });
    const r = (await as(owner, (q) => q(`select sum(case when kind = 'retirada' then amount else -amount end) used from influencer_barter_moves where partnership_id = $1`, [ids.pkg])))[0]!;
    expect(300 - Number(r.used)).toBe(-80);   // retirou 80 a mais: está devendo à loja
  });
  it("não aceita pacote de outra influencer nem valor zero", async () => {
    await expect(as(owner, (q) => q(`insert into influencer_barter_moves (org_id, influencer_id, partnership_id, move_date, kind, amount, description) values ($1, $2, $3, '2026-12-05', 'retirada', 10, 'x produto')`, [ids.org, ids.lili, ids.pkg]))).rejects.toThrow(/não é desta influenciadora/);
    await expect(as(owner, (q) => q(`insert into influencer_barter_moves (org_id, influencer_id, move_date, kind, amount, description) values ($1, $2, '2026-12-05', 'retirada', 0, 'x produto')`, [ids.org, ids.lili]))).rejects.toThrow(/amount_check/);
  });
  it("outra empresa não vê nem grava nas permutas da loja", async () => {
    const seen = await as(other, (q) => q(`select id from influencer_barter_moves`));
    expect(seen).toHaveLength(0);
    await expect(as(other, (q) => q(`insert into influencer_barter_moves (org_id, influencer_id, move_date, kind, amount, description) values ($1, $2, '2026-12-05', 'credito', 10, 'intrusa')`, [ids.org, ids.jess]))).rejects.toThrow(/row-level security/);
    await expect(as(other, (q) => q(`insert into influencer_barter_moves (org_id, influencer_id, move_date, kind, amount, description) values ($1, $2, '2026-12-05', 'credito', 10, 'intrusa')`, [ids.org2, ids.jess]))).rejects.toThrow(/Influenciadora inválida/);
  });
});
