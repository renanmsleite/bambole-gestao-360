import { describe, it, expect, beforeAll } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { createTestDb, createUser, asUser } from "./setup";

let db: PGlite;
let owner: string, adm: string, seller: string, fin: string, org: string;
type Row = Record<string, any>;
const q1 = async (tx: Transaction, sql: string, p: unknown[] = []) => (await tx.query<Row>(sql, p)).rows[0]!;
const as = <T>(u: string, fn: (tx: Transaction) => Promise<T>) => asUser(db, u, fn);
const rows = (u: string, sql: string, p: unknown[] = []) => as(u, async (tx) => (await tx.query<Row>(sql, p)).rows);
const raw = async (sql: string, p: unknown[] = []) => (await db.query<Row>(sql, p)).rows;

beforeAll(async () => {
  db = await createTestDb();
  owner = await createUser(db, "dona@int.test", "Dona");
  adm = await createUser(db, "adm@int.test", "Adm");
  seller = await createUser(db, "vend@int.test", "Vendedora");
  fin = await createUser(db, "fin@int.test", "Fin");
  org = await as(owner, async (tx) => (await q1(tx, `select public.create_organization('Bambolê Integra') id`)).id);
  await as(owner, async (tx) => { for (const [u, r] of [[adm, "administrador"], [seller, "vendedor"], [fin, "financeiro"]]) await tx.query(`select public.add_member($1, $2, $3)`, [org, u, r]); });
});

describe("Central de integrações: estado e segurança", () => {
  it("ninguém marca uma integração como conectada pela interface; só o servidor, após verificar", async () => {
    await expect(as(adm, (tx) => tx.query(`insert into integration_connections (org_id, provider, status) values ($1, 'meta_ads', 'conectada')`, [org]))).rejects.toThrow(/verificação feita pelo servidor/);
    await as(adm, (tx) => tx.query(`insert into integration_connections (org_id, provider, config) values ($1, 'meta_ads', '{"ad_account_id":"act_1"}')`, [org]));
    await expect(as(adm, (tx) => tx.query(`update integration_connections set status = 'conectada' where provider = 'meta_ads'`))).rejects.toThrow(/verificação feita pelo servidor/);
    await expect(as(adm, (tx) => tx.query(`update integration_connections set last_success_at = now() where provider = 'meta_ads'`))).rejects.toThrow(/apenas pelas sincronizações/);
    // servidor (service role) verifica e conecta
    await raw(`update integration_connections set status = 'conectada', connected_at = now(), account_label = 'Conta X' where org_id = $1 and provider = 'meta_ads'`, [org]);
    await as(adm, (tx) => tx.query(`update integration_connections set auto_sync = true, config = '{"ad_account_id":"act_2"}' where provider = 'meta_ads'`));
    // desconectar limpa estado
    const r = await as(adm, async (tx) => q1(tx, `update integration_connections set status = 'nao_configurada' where provider = 'meta_ads' returning connected_at, account_label`));
    expect(r.connected_at).toBeNull();
    expect(r.account_label).toBeNull();
  });

  it("vendedor não vê nem configura integrações; segredos ficam inacessíveis a todos os usuários", async () => {
    expect((await rows(seller, `select * from integration_connections`)).length).toBe(0);
    await expect(as(seller, (tx) => tx.query(`insert into integration_connections (org_id, provider) values ($1, 'n8n')`, [org]))).rejects.toThrow(/row-level security/);
    await raw(`insert into integration_secrets (org_id, provider, name, ciphertext, hint) values ($1, 'meta_ads', 'access_token', 'enc:v1:abc', '…1234')`, [org]);
    expect((await rows(owner, `select * from integration_secrets`)).length).toBe(0);
    await expect(as(owner, (tx) => tx.query(`insert into integration_secrets (org_id, provider, name, ciphertext) values ($1, 'x', 'token', 'enc:v1:x')`, [org]))).rejects.toThrow(/row-level security/);
    await expect(raw(`insert into integration_secrets (org_id, provider, name, ciphertext) values ($1, 'x', 'token', 'texto-puro')`, [org])).rejects.toThrow(/check/);
  });

  it("webhooks são idempotentes por chave e o histórico só é visível com a permissão", async () => {
    await raw(`insert into integration_events (org_id, provider, idempotency_key, event_type) values ($1, 'n8n', 'evt-1', 'tarefa.criar')`, [org]);
    await expect(raw(`insert into integration_events (org_id, provider, idempotency_key, event_type) values ($1, 'n8n', 'evt-1', 'tarefa.criar')`, [org])).rejects.toThrow(/duplicate key/);
    await raw(`insert into integration_runs (org_id, provider, kind, status) values ($1, 'n8n', 'webhook', 'sucesso')`, [org]);
    expect((await rows(adm, `select * from integration_events`)).length).toBe(1);
    expect((await rows(adm, `select * from integration_runs`)).length).toBe(1);
    expect((await rows(seller, `select * from integration_runs`)).length).toBe(0);
    await expect(as(adm, (tx) => tx.query(`insert into integration_runs (org_id, provider, kind) values ($1, 'n8n', 'teste')`, [org]))).rejects.toThrow(/row-level security/);
  });
});

describe("Operadoras de cartão: conciliação", () => {
  it("casa liquidações com recebíveis por data, operadora e valor; aponta divergência; não duplica", async () => {
    const t = "2026-12-10";
    await as(owner, async (tx) => {
      const acq = (await q1(tx, `insert into card_acquirers (org_id, name) values ($1, 'Cielo') returning id`, [org])).id;
      await tx.query(`insert into financial_entries (org_id, kind, description, amount, due_date, competence_date, payment_method, acquirer_id) values
        ($1, 'receber', 'Venda 1 cartão', 97.50, $2::date, $2::date, 'cartao_credito', $3),
        ($1, 'receber', 'Venda 2 cartão', 200.00, $2::date + 1, $2::date, 'cartao_credito', $3),
        ($1, 'receber', 'Venda 3 débito', 50.00, $2::date, $2::date, 'cartao_debito', null)`, [org, t, acq]);
    });
    await as(fin, (tx) => tx.query(`insert into card_settlements (org_id, acquirer, external_key, payment_date, gross, fee, net, kind) values
      ($1, 'Cielo', 'NSU1-1', $2, 100, 2.5, 97.50, 'credito'),
      ($1, 'Cielo', 'NSU2-1', $2, 200, 6, 194.00, 'credito'),
      ($1, 'Cielo', 'NSU9-1', $2, 999, 0, 999, 'credito')`, [org, t]));
    await expect(as(fin, (tx) => tx.query(`insert into card_settlements (org_id, acquirer, external_key, payment_date, net) values ($1, 'Cielo', 'NSU1-1', $2, 97.5)`, [org, t]))).rejects.toThrow(/duplicate key/);
    const r = await as(fin, async (tx) => (await q1(tx, `select public.card_settlements_match($1) r`, [org])).r);
    expect(r).toEqual({ conciliados: 1, divergentes: 1, sem_correspondencia: 1 });
    const st = await rows(fin, `select external_key, match_status, difference from card_settlements order by external_key`);
    expect(st.find((x) => x.external_key === "NSU2-1")).toMatchObject({ match_status: "divergente", difference: "-6.00" });
    await expect(as(seller, (tx) => tx.query(`select public.card_settlements_match($1)`, [org]))).rejects.toThrow(/Sem permissão/);
  });
});

describe("Eventos assinados (ERP e n8n)", () => {
  it("executam com as permissões de quem autorizou e são recusados para usuários comuns", async () => {
    await raw(`insert into integration_connections (org_id, provider, status, connected_by) values ($1, 'n8n', 'conectada', $2)`, [org, fin]);
    const r = (await raw(`select public.integration_ingest($1, 'n8n', 'tarefa.criar', '{"titulo":"Conferir boletos","prioridade":"alta"}') r`, [org]))[0]!.r;
    expect(r.tarefa_id).toBeTruthy();
    expect((await rows(owner, `select title, source, module from tasks where id = $1`, [r.tarefa_id]))[0]).toMatchObject({ title: "Conferir boletos", source: "modulo", module: "n8n" });
    // quem autorizou (financeiro) não tem permissão de importar vendas → recusado pelo banco
    await expect(raw(`select public.integration_ingest($1, 'n8n', 'vendas.importar', '{"vendas":[]}')`, [org])).rejects.toThrow(/permiss/i);
    await expect(raw(`select public.integration_ingest($1, 'n8n', 'apagar.tudo', '{}')`, [org])).rejects.toThrow(/não suportado/);
    await expect(as(owner, (tx) => tx.query(`select public.integration_ingest($1, 'n8n', 'tarefa.criar', '{"titulo":"x"}')`, [org]))).rejects.toThrow(/permission denied|restrito/);
  });
});
