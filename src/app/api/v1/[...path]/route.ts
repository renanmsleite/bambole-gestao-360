import { NextResponse, type NextRequest } from "next/server";
import { extractApiKey, filtersToSearch, forwardableHeaders, groupTables, hasFilter, IDENT } from "@/lib/api/keys";
import { authenticateApiKey, describeCaller, logUse, rest, rpc } from "@/lib/api/server";
import { openApiSpec } from "@/lib/api/openapi";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/**
 * API REST para IAs e automações (v1). Autenticação: Authorization: Bearer bmb_… (ou X-API-Key).
 *
 *   GET    /api/v1/contexto                      empresa, unidades e permissões da chave
 *   GET    /api/v1/esquema[/tabela]              tabelas, colunas e funções disponíveis
 *   GET    /api/v1/tabelas/{tabela}?filtros      consulta (sintaxe do PostgREST: coluna=eq.valor, select, order, limit, offset)
 *   POST   /api/v1/tabelas/{tabela}              insere (objeto ou lista)
 *   PATCH  /api/v1/tabelas/{tabela}?filtros      atualiza (filtro obrigatório)
 *   DELETE /api/v1/tabelas/{tabela}?filtros      exclui (filtro obrigatório)
 *   POST   /api/v1/funcoes/{funcao}              executa uma função do banco
 *   GET    /api/v1/openapi.json                  especificação OpenAPI (pública, sem dados)
 *
 * Tudo roda com as permissões da chave, pelo RLS do banco.
 */
async function handle(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const started = Date.now();
  const { path } = await ctx.params;
  const [head, name, ...rest_] = path;
  const method = req.method.toUpperCase();

  if (head === "openapi.json" && method === "GET") return NextResponse.json(openApiSpec());

  const auth = await authenticateApiKey(extractApiKey(req.headers));
  if (!auth.ok) return NextResponse.json({ erro: auth.error }, { status: auth.status, headers: { "www-authenticate": "Bearer" } });
  const caller = auth.caller;
  const target = path.join("/");
  const finish = (res: Response | NextResponse) => { logUse(caller, "rest", method, target, res.status, started); return res; };

  try {
    if (rest_.length) return finish(NextResponse.json({ erro: "Caminho não encontrado." }, { status: 404 }));

    if (head === "contexto" && !name && method === "GET") return finish(NextResponse.json(await describeCaller(caller)));

    if (head === "esquema" && method === "GET") {
      if (name && !IDENT.test(name)) return finish(NextResponse.json({ erro: "Nome de tabela inválido." }, { status: 400 }));
      const s = await rpc<{ tabelas?: string[]; funcoes?: unknown[] }>(caller, "api_schema", name ? { p_table: name } : {});
      return finish(NextResponse.json(name ? s : { tabelas_por_modulo: groupTables(s.tabelas ?? []), funcoes: s.funcoes }));
    }

    if ((head === "tabelas" || head === "funcoes") && name) {
      if (!IDENT.test(name)) return finish(NextResponse.json({ erro: "Nome inválido." }, { status: 400 }));
      const search = new URLSearchParams(req.nextUrl.search);
      search.delete("apikey");
      // Alternativa para clientes que só enviam parâmetros declarados (ex.: GPT Actions): ?filtros={"coluna":"eq.valor"}
      const f = search.get("filtros");
      if (f) {
        search.delete("filtros");
        try { filtersToSearch(JSON.parse(f) as Record<string, unknown>, search); }
        catch (e) { return finish(NextResponse.json({ erro: `filtros inválidos: ${(e as Error).message}` }, { status: 400 })); }
      }
      const headers = forwardableHeaders(req.headers);
      let body: string | undefined;
      if (method === "POST" || method === "PATCH") {
        body = await req.text();
        if (body.length > 2_000_000) return finish(NextResponse.json({ erro: "Corpo maior que 2 MB." }, { status: 413 }));
        if (body) { try { JSON.parse(body); } catch { return finish(NextResponse.json({ erro: "JSON inválido." }, { status: 400 })); } }
      }
      if (head === "tabelas") {
        if (!["GET", "POST", "PATCH", "DELETE"].includes(method)) return finish(NextResponse.json({ erro: "Método não suportado." }, { status: 405 }));
        if ((method === "PATCH" || method === "DELETE") && !hasFilter(search)) {
          return finish(NextResponse.json({ erro: "Atualizar e excluir exigem pelo menos um filtro (ex.: ?id=eq.<uuid>)." }, { status: 400 }));
        }
        if ((method === "POST" || method === "PATCH") && !headers.prefer) headers.prefer = "return=representation";
      } else if (method !== "POST" && method !== "GET") {
        return finish(NextResponse.json({ erro: "Funções aceitam POST (ou GET para leitura)." }, { status: 405 }));
      }
      const r = await rest(caller, method, head === "tabelas" ? name : `rpc/${name}`, { search, body, headers });
      const out = new NextResponse(r.status === 204 ? null : await r.text(), { status: r.status });
      for (const h of ["content-type", "content-range"]) { const v = r.headers.get(h); if (v) out.headers.set(h, v); }
      if (r.status === 401 || r.status === 403) out.headers.set("x-bambole-dica", "A chave nao tem permissao para esta acao neste modulo.");
      return finish(out);
    }

    return finish(NextResponse.json({ erro: "Caminho não encontrado. Veja GET /api/v1 para a lista de rotas." }, { status: 404 }));
  } catch (e) {
    console.error("[api v1]", e);
    return finish(NextResponse.json({ erro: (e as Error).message || "Erro interno." }, { status: 500 }));
  }
}

export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
