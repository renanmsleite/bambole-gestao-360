import "server-only";
import { filtersToSearch, groupTables, IDENT } from "./keys";
import { describeCaller, rest, rpc, type ApiCaller } from "./server";

/**
 * Servidor MCP (Model Context Protocol) da Bambolê, transporte HTTP sem estado (respostas JSON).
 * Claude (conectores personalizados), ChatGPT (conectores/apps) e outros clientes MCP usam as mesmas
 * ferramentas, sempre com as permissões da chave.
 */
export const MCP_PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

const INSTRUCTIONS = `Você está conectado ao Bambolê Gestão 360°, o sistema de gestão da Bambolê (loja de moda infantil).
Como trabalhar:
1. Chame "contexto" primeiro: traz o org_id da empresa, as unidades e o que esta chave pode ver e alterar.
2. Use "listar_tabelas" e "descrever_tabela" para achar onde está cada dado antes de consultar ou gravar.
3. "consultar" lê registros com filtros no formato do PostgREST (ex.: {"status": "eq.aberta"}).
4. Para gravar, use "inserir", "atualizar" ou "excluir". Inclua org_id ao inserir (é preenchido sozinho quando a tabela tem essa coluna).
5. Relatórios e rotinas prontas ficam em funções do banco: "listar_funcoes" e "executar_funcao".
Financeiro da loja (principal uso do sistema):
- Contas da loja: financial_groups são os grupos (Despesas fixas, Colaboradores…) e cada linha é uma financial_categories com group_id. Consulte-as antes de lançar.
- Lançar conta ou boleto: executar_funcao "create_financial_entries" com {"p": {"org_id", "kind": "pagar", "description", "amount" (valor TOTAL, dividido entre as parcelas), "installments", "first_due_date", "category_id", "supplier_id", "barcode", "paid": true/false, "paid_at"}}. Já pago só vale com 1 parcela: para parcelas já pagas, lance uma por uma. Antes de lançar, consulte financial_entries para não duplicar.
- Fornecedores: consulte suppliers antes de lançar e use o que já existe. Fornecedor com active = false não é mais usado: lance no "Outros", com o nome da marca na descrição, e não reative nem recrie.
- Dar baixa: "register_payment" com {"p_entry", "p_paid_at", "p_amount"}, só depois que o usuário confirmar o pagamento.
- Lembrar pagamentos: "contas_a_vencer" com {"p_org", "p_dias": 7} traz vencidas, de hoje e dos próximos dias, com a linha digitável.
- Vendas do dia: "save_daily_sales" com {"p_org", "p_rows": [{"day", "card_gross", "card_net", "cash", "worked"}]}. Repetir um dia corrige o valor. É a forma preferida de lançar vendas. Nunca lance o total do mês num único dia; se um mês já estiver assim, ao enviar o dia a dia corrija também esse dia com o valor real dele, senão soma em dobro.
- Caderno de vendas de alguém da equipe NÃO é venda oficial: não use save_daily_sales. Ache o controle em sales_notebooks (pelo nome) e grave com "save_notebook_days" {"p_notebook", "p_rows": [{"day", "amount"}]}. Esses valores não entram no balanço nem no resultado.
- Mês ainda aberto: não lance o total de vendas até o usuário dizer que fechou.
- Só tem o total do mês? Um lançamento "receber" na categoria Vendas, já pago, no último dia do mês. Dia a dia e total do mês não se somam: vale o maior.
- Planilhas com coluna TOTAL: não lance o total como conta. Depois de importar, rode "get_finance_checks" com {"p_org"} e mostre ao usuário o que aparecer (totais lançados como conta, duplicados, sem conta escolhida).
- Prefira o vencimento exato de cada boleto: os avisos no celular dependem dessa data.
- Balanço do ano: "get_store_balance" com {"p_org", "p_unit": null, "p_year"}. O primeiro registro é dezembro do ano anterior. "get_supplier_months" com {"p_org", "p_unit": null, "p_from", "p_to"} traz pago e a pagar por fornecedor e mês.
Valores em reais (número, ex.: 129.9). Datas em AAAA-MM-DD. Se receber erro de permissão, a chave não tem acesso àquele módulo: avise o usuário em vez de insistir.
Confirme com o usuário antes de excluir ou alterar muitos registros.`;

type Json = Record<string, unknown>;
const obj = (properties: Json, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: false });
const tabelaProp = { type: "string", description: "Nome da tabela (ex.: customers, sales, products, tasks, financial_entries)." };
const filtrosProp = {
  type: "object", additionalProperties: true,
  description: 'Filtros no formato do PostgREST: {"coluna": "operador.valor"}. Operadores: eq, neq, gt, gte, lt, lte, like, ilike (use * como coringa), in.(a,b), is.null. Valor sem operador vira eq. Para OU: {"or": "(status.eq.aberta,status.eq.atrasada)"}.',
};

export const TOOLS = [
  { name: "contexto", title: "Contexto da empresa", description: "Empresa (org_id), unidades, data/hora atual e permissões desta chave. Chame antes de tudo.",
    inputSchema: obj({}), annotations: { readOnlyHint: true, openWorldHint: false } },
  { name: "listar_tabelas", title: "Listar tabelas", description: "Lista as tabelas do sistema agrupadas por módulo (financeiro, vendas, clientes, estoque, marketing…).",
    inputSchema: obj({}), annotations: { readOnlyHint: true, openWorldHint: false } },
  { name: "descrever_tabela", title: "Descrever tabela", description: "Colunas de uma tabela: nome, tipo, se é obrigatória e valores aceitos (listas).",
    inputSchema: obj({ tabela: tabelaProp }, ["tabela"]), annotations: { readOnlyHint: true, openWorldHint: false } },
  { name: "consultar", title: "Consultar registros", description: "Lê registros de uma tabela, com filtros, colunas, ordenação e paginação. Retorna também o total encontrado.",
    inputSchema: obj({
      tabela: tabelaProp,
      colunas: { type: "string", description: "Colunas separadas por vírgula (padrão: todas). Aceita relações: id,name,sale_items(quantity,unit_price)" },
      filtros: filtrosProp,
      ordem: { type: "string", description: "Ex.: created_at.desc ou name.asc" },
      limite: { type: "integer", minimum: 1, maximum: 1000, description: "Padrão 100." },
      pular: { type: "integer", minimum: 0, description: "Quantos registros pular (paginação)." },
    }, ["tabela"]), annotations: { readOnlyHint: true, openWorldHint: false } },
  { name: "inserir", title: "Inserir registros", description: "Cria um ou mais registros. org_id é preenchido automaticamente quando a tabela tem essa coluna.",
    inputSchema: obj({
      tabela: tabelaProp,
      registros: { type: "array", items: { type: "object", additionalProperties: true }, minItems: 1, maxItems: 500, description: "Lista de registros a criar." },
    }, ["tabela", "registros"]), annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } },
  { name: "atualizar", title: "Atualizar registros", description: "Altera os registros que atendem aos filtros (filtros obrigatórios). Retorna os registros alterados.",
    inputSchema: obj({ tabela: tabelaProp, filtros: filtrosProp, dados: { type: "object", additionalProperties: true, description: "Campos e novos valores." } }, ["tabela", "filtros", "dados"]),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false } },
  { name: "excluir", title: "Excluir registros", description: "Exclui os registros que atendem aos filtros (filtros obrigatórios). Confirme com o usuário antes.",
    inputSchema: obj({ tabela: tabelaProp, filtros: filtrosProp }, ["tabela", "filtros"]),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false } },
  { name: "listar_funcoes", title: "Listar funções", description: "Funções do banco que esta chave pode executar (relatórios, DRE, importações, cálculos), com seus argumentos.",
    inputSchema: obj({ busca: { type: "string", description: "Filtra pelo nome (ex.: dre, import, sales)." } }), annotations: { readOnlyHint: true, openWorldHint: false } },
  { name: "executar_funcao", title: "Executar função", description: "Executa uma função do banco com argumentos nomeados (ex.: {\"p_org\": \"<org_id>\"}). Algumas funções gravam dados.",
    inputSchema: obj({ funcao: { type: "string" }, argumentos: { type: "object", additionalProperties: true } }, ["funcao"]),
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false } },
] as const;

const columnsCache = new Map<string, { at: number; cols: string[] }>();
async function tableColumns(caller: ApiCaller, table: string): Promise<string[]> {
  const c = columnsCache.get(table);
  if (c && Date.now() - c.at < 10 * 60_000) return c.cols;
  const s = await rpc<{ colunas: { nome: string }[] }>(caller, "api_schema", { p_table: table });
  const cols = s.colunas.map((x) => x.nome);
  columnsCache.set(table, { at: Date.now(), cols });
  return cols;
}

function table(args: Json): string {
  const t = String(args.tabela ?? "");
  if (!IDENT.test(t)) throw new ToolError("Informe um nome de tabela válido.");
  return t;
}

export class ToolError extends Error {}

async function restJson(caller: ApiCaller, method: string, path: string, opts: Parameters<typeof rest>[3]) {
  const r = await rest(caller, method, path, opts);
  const text = await r.text();
  let body: unknown = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = { message: text.slice(0, 300) }; }
  if (!r.ok) {
    const e = body as { message?: string; hint?: string; details?: string } | null;
    const perm = r.status === 401 || r.status === 403 || /row-level security|permission denied/i.test(e?.message ?? "");
    throw new ToolError(perm
      ? `Sem permissão: esta chave não pode fazer esta ação nesta tabela. (${e?.message ?? r.status})`
      : [e?.message ?? `Erro ${r.status}`, e?.details, e?.hint].filter(Boolean).join(" · "));
  }
  return { body, range: r.headers.get("content-range") };
}

export async function callTool(caller: ApiCaller, name: string, args: Json): Promise<unknown> {
  switch (name) {
    case "contexto":
      return describeCaller(caller);
    case "listar_tabelas": {
      const s = await rpc<{ tabelas: string[] }>(caller, "api_schema");
      return { tabelas_por_modulo: groupTables(s.tabelas), dica: "Use descrever_tabela para ver as colunas. Você só lê o que as permissões da chave permitem." };
    }
    case "descrever_tabela":
      return rpc(caller, "api_schema", { p_table: table(args) });
    case "consultar": {
      const t = table(args);
      const search = filtersToSearch(args.filtros as Json | undefined);
      search.set("select", typeof args.colunas === "string" && args.colunas.trim() ? args.colunas.replace(/\s+/g, "") : "*");
      if (typeof args.ordem === "string" && args.ordem) search.set("order", args.ordem);
      search.set("limit", String(Math.min(Math.max(Number(args.limite) || 100, 1), 1000)));
      if (Number(args.pular) > 0) search.set("offset", String(Math.floor(Number(args.pular))));
      const { body, range } = await restJson(caller, "GET", t, { search, headers: { prefer: "count=exact" } });
      const total = range?.split("/")[1];
      return { total: total && total !== "*" ? Number(total) : undefined, quantidade: Array.isArray(body) ? body.length : 0, registros: body };
    }
    case "inserir": {
      const t = table(args);
      const regs = Array.isArray(args.registros) ? args.registros as Json[] : null;
      if (!regs?.length) throw new ToolError("Envie ao menos um registro em 'registros'.");
      if (regs.length > 500) throw new ToolError("Envie até 500 registros por vez.");
      const cols = await tableColumns(caller, t);
      const rows = cols.includes("org_id") ? regs.map((r) => ({ org_id: caller.orgId, ...r })) : regs;
      const { body } = await restJson(caller, "POST", t, { body: rows, headers: { prefer: "return=representation,missing=default" } });
      return { criados: Array.isArray(body) ? body.length : 0, registros: body };
    }
    case "atualizar": {
      const t = table(args);
      const search = filtersToSearch(args.filtros as Json | undefined);
      if (![...search.keys()].length) throw new ToolError("Informe filtros para saber quais registros atualizar.");
      if (!args.dados || typeof args.dados !== "object") throw new ToolError("Informe os campos em 'dados'.");
      const { body } = await restJson(caller, "PATCH", t, { search, body: args.dados, headers: { prefer: "return=representation" } });
      return { atualizados: Array.isArray(body) ? body.length : 0, registros: body };
    }
    case "excluir": {
      const t = table(args);
      const search = filtersToSearch(args.filtros as Json | undefined);
      if (![...search.keys()].length) throw new ToolError("Informe filtros para saber quais registros excluir.");
      const { body } = await restJson(caller, "DELETE", t, { search, headers: { prefer: "return=representation" } });
      return { excluidos: Array.isArray(body) ? body.length : 0, registros: body };
    }
    case "listar_funcoes": {
      const s = await rpc<{ funcoes: { nome: string; argumentos: string }[] }>(caller, "api_schema");
      const q = typeof args.busca === "string" ? args.busca.toLowerCase() : "";
      return { funcoes: s.funcoes.filter((f) => !q || f.nome.includes(q)), dica: "Quase todas recebem p_org (o org_id do contexto). Elas checam as permissões da chave." };
    }
    case "executar_funcao": {
      const fn = String(args.funcao ?? "");
      if (!IDENT.test(fn)) throw new ToolError("Nome de função inválido.");
      const { body } = await restJson(caller, "POST", `rpc/${fn}`, { body: (args.argumentos as Json | undefined) ?? {} });
      return body;
    }
    default:
      throw new ToolError(`Ferramenta desconhecida: ${name}`);
  }
}

// ---------------------------------------------------------------- JSON-RPC
type RpcMsg = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Json };
const MAX_TEXT = 200_000;

export async function handleMcpMessage(caller: ApiCaller, msg: RpcMsg, version: string): Promise<Json | null> {
  const id = msg.id ?? null;
  const reply = (result: unknown) => ({ jsonrpc: "2.0", id, result });
  const fail = (code: number, message: string) => ({ jsonrpc: "2.0", id, error: { code, message } });
  if (msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return fail(-32600, "Requisição JSON-RPC inválida.");
  if (msg.id === undefined) return null; // notificação: sem resposta

  switch (msg.method) {
    case "initialize": {
      const asked = String(msg.params?.protocolVersion ?? "");
      return reply({
        protocolVersion: MCP_PROTOCOL_VERSIONS.includes(asked) ? asked : MCP_PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "bambole-gestao-360", title: "Bambolê Gestão 360°", version },
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
      return reply({});
    case "tools/list":
      return reply({ tools: TOOLS });
    case "tools/call": {
      const name = String(msg.params?.name ?? "");
      if (!TOOLS.some((t) => t.name === name)) return fail(-32602, `Ferramenta desconhecida: ${name}`);
      try {
        const out = await callTool(caller, name, (msg.params?.arguments as Json | undefined) ?? {});
        let text = JSON.stringify(out, null, 1);
        if (text.length > MAX_TEXT) text = text.slice(0, MAX_TEXT) + "\n… (resposta cortada: use colunas, filtros ou limite menores)";
        return reply({ content: [{ type: "text", text }], isError: false });
      } catch (e) {
        const message = e instanceof ToolError ? e.message : "Erro ao executar a ferramenta.";
        if (!(e instanceof ToolError)) console.error("[mcp]", name, e);
        return reply({ content: [{ type: "text", text: message }], isError: true });
      }
    }
    case "resources/list":
      return reply({ resources: [] });
    case "prompts/list":
      return reply({ prompts: [] });
    default:
      return fail(-32601, `Método não suportado: ${msg.method}`);
  }
}
