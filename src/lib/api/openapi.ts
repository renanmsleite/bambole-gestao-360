// Especificação OpenAPI 3.1 da API para IAs. Usada por GPTs personalizados (Actions), n8n e outras ferramentas.
import { publicEnv } from "@/lib/env";

const tabela = { name: "tabela", in: "path", required: true, schema: { type: "string" }, description: "Nome da tabela (veja getEsquema). Ex.: customers, sales, products, tasks." };
const filtros = {
  name: "filtros", in: "query", required: false, schema: { type: "string" },
  description: 'JSON com filtros no formato do PostgREST. Ex.: {"status":"eq.aberta","created_at":"gte.2026-12-01","name":"ilike.*maria*"}. Operadores: eq, neq, gt, gte, lt, lte, like, ilike, in.(a,b), is.null. Também aceita "or": "(a.eq.1,b.eq.2)".',
};
const json = { "application/json": { schema: {} } };
const ok = (description: string) => ({ "200": { description, content: json } });

export function openApiSpec() {
  return {
    openapi: "3.1.0",
    info: {
      title: "Bambolê Gestão 360° — API para IAs",
      version: "1.0.0",
      description: "Leitura e escrita nos dados da Bambolê com as permissões da chave. Comece por getContexto (empresa, org_id e permissões) e getEsquema (tabelas). Ao inserir, informe org_id. Valores em reais, datas em AAAA-MM-DD.",
    },
    servers: [{ url: `${publicEnv.siteUrl}/api/v1` }],
    components: { securitySchemes: { chave: { type: "http", scheme: "bearer", description: "Chave bmb_… gerada em Configurações › IAs e API" } }, schemas: {} },
    security: [{ chave: [] }],
    paths: {
      "/contexto": { get: { operationId: "getContexto", summary: "Empresa, unidades e permissões desta chave", responses: ok("Contexto") } },
      "/esquema": { get: { operationId: "getEsquema", summary: "Tabelas por módulo e funções disponíveis", responses: ok("Esquema") } },
      "/esquema/{tabela}": { get: { operationId: "getColunas", summary: "Colunas de uma tabela", parameters: [tabela], responses: ok("Colunas") } },
      "/tabelas/{tabela}": {
        get: {
          operationId: "consultar", summary: "Consulta registros de uma tabela",
          parameters: [tabela, filtros,
            { name: "select", in: "query", schema: { type: "string" }, description: "Colunas, separadas por vírgula. Aceita relações: id,name,sale_items(*)" },
            { name: "order", in: "query", schema: { type: "string" }, description: "Ex.: created_at.desc" },
            { name: "limit", in: "query", schema: { type: "integer", maximum: 1000 } },
            { name: "offset", in: "query", schema: { type: "integer" } }],
          responses: ok("Lista de registros"),
        },
        post: {
          operationId: "inserir", summary: "Insere um ou mais registros (informe org_id)", parameters: [tabela],
          requestBody: { required: true, content: { "application/json": { schema: { oneOf: [{ type: "object" }, { type: "array", items: { type: "object" } }] } } } },
          responses: { "201": { description: "Registros criados", content: json } },
        },
        patch: {
          operationId: "atualizar", summary: "Atualiza os registros que atendem aos filtros (filtro obrigatório)", parameters: [tabela, { ...filtros, required: true }],
          requestBody: { required: true, content: { "application/json": { schema: { type: "object" } } } },
          responses: ok("Registros atualizados"),
        },
        delete: { operationId: "excluir", summary: "Exclui os registros que atendem aos filtros (filtro obrigatório)", parameters: [tabela, { ...filtros, required: true }], responses: ok("Excluídos") },
      },
      "/funcoes/{funcao}": {
        post: {
          operationId: "executarFuncao", summary: "Executa uma função do banco (relatórios, importações, cálculos). Veja a lista em getEsquema.",
          parameters: [{ name: "funcao", in: "path", required: true, schema: { type: "string" } }],
          requestBody: { required: false, content: { "application/json": { schema: { type: "object", description: "Argumentos com os nomes da função, ex.: {\"p_org\": \"…\"}" } } } },
          responses: ok("Resultado"),
        },
      },
    },
  };
}
