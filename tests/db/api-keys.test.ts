import { describe, it, expect, beforeAll } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { createTestDb, createUser, asUser } from "./setup";

let db: PGlite;
let owner: string, adm: string, seller: string, org: string, otherOrg: string;
type Row = Record<string, any>;
const q1 = async (tx: Transaction, sql: string, p: unknown[] = []) => (await tx.query<Row>(sql, p)).rows[0]!;
const as = <T>(u: string, fn: (tx: Transaction) => Promise<T>) => asUser(db, u, fn);
const rows = (u: string, sql: string, p: unknown[] = []) => as(u, async (tx) => (await tx.query<Row>(sql, p)).rows);
const raw = async (sql: string, p: unknown[] = []) => (await db.query<Row>(sql, p)).rows;

const bot = async (email: string) => (await raw(`insert into auth.users (email, raw_user_meta_data) values ($1, '{"api_bot":"true","full_name":"IA"}') returning id`, [email]))[0]!.id as string;
const hash = (n: number) => n.toString(16).padStart(64, "0");
const register = (u: string, botId: string, perms: object, n: number) =>
  as(u, async (tx) => (await q1(tx, `select public.api_key_register($1, $2, 'Claude', 'claude', $3, $4, $5::jsonb) id`,
    [org, botId, `bmb_abc${String(n).padStart(3, "0")}`, hash(n), JSON.stringify(perms)])).id as string);

beforeAll(async () => {
  db = await createTestDb();
  owner = await createUser(db, "dona@api.test", "Dona");
  adm = await createUser(db, "adm@api.test", "Adm");
  seller = await createUser(db, "vend@api.test", "Vendedora");
  org = await as(owner, async (tx) => (await q1(tx, `select public.create_organization('Bambolê API') id`)).id);
  await as(owner, async (tx) => { for (const [u, r] of [[adm, "administrador"], [seller, "vendedor"]]) await tx.query(`select public.add_member($1, $2, $3)`, [org, u, r]); });
  const outsider = await createUser(db, "outra@api.test", "Outra");
  otherOrg = await as(outsider, async (tx) => (await q1(tx, `select public.create_organization('Outra loja') id`)).id);
});

describe("Chaves de API para IAs", () => {
  it("a IA recebe exatamente as permissões da chave e lê/escreve pelo RLS, como uma pessoa", async () => {
    const b = await bot("ia1@api.test");
    const id = await register(owner, b, { crm: { view: true, create: true }, financeiro: { view: true } }, 1);
    const k = (await raw(`select * from api_keys where id = $1`, [id]))[0]!;
    expect(k.revoked_at).toBeNull();
    const m = (await raw(`select * from memberships where id = $1`, [k.membership_id]))[0]!;
    expect(m.is_api).toBe(true);
    expect(m.role).toBe("colaborador");

    const perm = (key: string, a: string) => as(b, async (tx) => (await q1(tx, `select public.has_perm($1, $2, $3::perm_action) ok`, [org, key, a])).ok);
    expect(await perm("crm", "view")).toBe(true);
    expect(await perm("crm", "create")).toBe(true);
    expect(await perm("crm", "delete")).toBe(false);
    expect(await perm("financeiro", "view")).toBe(true);
    expect(await perm("financeiro", "create")).toBe(false);
    expect(await perm("estoque", "view")).toBe(false);

    // a IA nunca enxerga outra empresa
    expect((await rows(b, `select id from organizations where id = $1`, [otherOrg])).length).toBe(0);
    // e consegue ler o mapa do banco, sem as tabelas de segredos
    const sch = await as(b, async (tx) => (await q1(tx, `select public.api_schema() s`)).s);
    expect(sch.tabelas).toContain("customers");
    expect(sch.tabelas).not.toContain("integration_secrets");
    const cols = await as(b, async (tx) => (await q1(tx, `select public.api_schema('customers') s`)).s);
    expect(cols.colunas.map((c: Row) => c.nome)).toContain("org_id");
    await expect(as(b, (tx) => tx.query(`select public.api_schema('api_key_secrets')`))).rejects.toThrow(/não encontrada/);
  });

  it("não concede mais do que quem cria tem, nem administração de acessos", async () => {
    // o vendedor não pode criar chaves
    await expect(register(seller, await bot("ia2@api.test"), { crm: { view: true } }, 2)).rejects.toThrow(/permissão/);
    const b = await bot("ia3@api.test");
    await register(owner, b, { "configuracoes.usuarios": { view: true, edit: true }, integracoes: { view: true, edit: true }, estoque: { edit: true } }, 3);
    const perm = (key: string, a: string) => as(b, async (tx) => (await q1(tx, `select public.has_perm($1, $2, $3::perm_action) ok`, [org, key, a])).ok);
    expect(await perm("configuracoes.usuarios", "view")).toBe(false);
    expect(await perm("integracoes", "edit")).toBe(false);
    expect(await perm("estoque", "edit")).toBe(true);
    expect(await perm("estoque", "view")).toBe(true); // editar implica ver
  });

  it("usuários comuns não alteram o vínculo nem as permissões da IA; só pelas funções de chave", async () => {
    const b = await bot("ia4@api.test");
    const id = await register(owner, b, { crm: { view: true } }, 4);
    const k = (await raw(`select * from api_keys where id = $1`, [id]))[0]!;
    await expect(as(owner, (tx) => tx.query(`update memberships set role = 'administrador' where id = $1`, [k.membership_id]))).rejects.toThrow(/IAs e API/);
    await expect(as(owner, (tx) => tx.query(`update member_permissions set can_delete = true where membership_id = $1 and permission_key = 'crm'`, [k.membership_id]))).rejects.toThrow(/IAs e API/);
    const b5 = await bot("ia5@api.test");
    await expect(as(owner, (tx) => tx.query(`insert into memberships (org_id, user_id, role, is_api) values ($1, $2, 'colaborador', true)`, [org, b5]))).rejects.toThrow(/apenas pelas chaves/);
    // a própria IA não amplia suas permissões
    await expect(as(b, (tx) => tx.query(`select public.api_key_set_permissions($1, '{"crm":{"view":true,"delete":true}}'::jsonb)`, [id]))).rejects.toThrow(/permissão/);
    // usuário real não vira IA
    await expect(register(owner, seller, { crm: { view: true } }, 6)).rejects.toThrow(/inválido/);

    await as(owner, (tx) => tx.query(`select public.api_key_set_permissions($1, '{"crm":{"view":true,"edit":true}}'::jsonb)`, [id]));
    expect(await as(b, async (tx) => (await q1(tx, `select public.has_perm($1, 'crm', 'edit') ok`, [org])).ok)).toBe(true);
  });

  it("revogar corta o acesso na hora e esconde a chave de quem não administra integrações", async () => {
    const b = await bot("ia7@api.test");
    const id = await register(adm, b, { crm: { view: true } }, 7);
    expect((await rows(seller, `select * from api_keys`)).length).toBe(0);
    expect((await rows(adm, `select * from api_keys where id = $1`, [id])).length).toBe(1);
    expect((await rows(owner, `select * from api_key_secrets`)).length).toBe(0);
    await expect(as(seller, (tx) => tx.query(`select public.api_key_revoke($1)`, [id]))).rejects.toThrow(/permissão/);
    await as(adm, (tx) => tx.query(`select public.api_key_revoke($1)`, [id]));
    expect((await raw(`select revoked_at from api_keys where id = $1`, [id]))[0]!.revoked_at).not.toBeNull();
    expect(await as(b, async (tx) => (await q1(tx, `select public.has_perm($1, 'crm', 'view') ok`, [org])).ok)).toBe(false);
    await expect(as(adm, (tx) => tx.query(`select public.api_key_set_permissions($1, '{}'::jsonb)`, [id]))).rejects.toThrow(/revogada/);
  });

  it("o vínculo da IA não é apagado por fora, só revogando a chave", async () => {
    const id = (await raw(`select membership_id from api_keys where org_id = $1 limit 1`, [org]))[0]!.membership_id;
    await expect(as(owner, (tx) => tx.query(`delete from memberships where id = $1`, [id]))).rejects.toThrow(/revogando a chave/);
  });
});
