import { describe, it, expect } from "vitest";
import { API_KEY_PATTERN, extractApiKey, filtersToSearch, forwardableHeaders, generateApiKey, groupTables, hasFilter, hashApiKey } from "@/lib/api/keys";

describe("chaves de API", () => {
  it("gera chave no formato esperado, com prefixo exibível e hash estável", () => {
    const k = generateApiKey();
    expect(k.key).toMatch(API_KEY_PATTERN);
    expect(k.key.startsWith(k.prefix + "_")).toBe(true);
    expect(k.prefix).toMatch(/^bmb_[A-Za-z0-9]{6}$/);
    expect(k.hash).toBe(hashApiKey(k.key));
    expect(generateApiKey().key).not.toBe(k.key);
  });

  it("lê a chave do Bearer, do X-API-Key ou do caminho, e recusa formatos estranhos", () => {
    const { key } = generateApiKey();
    expect(extractApiKey(new Headers({ authorization: `Bearer ${key}` }))).toBe(key);
    expect(extractApiKey(new Headers({ "x-api-key": key }))).toBe(key);
    expect(extractApiKey(new Headers(), key)).toBe(key);
    expect(extractApiKey(new Headers({ authorization: "Bearer eyJhbGciOi..." }))).toBeNull();
    expect(extractApiKey(new Headers(), "../../etc")).toBeNull();
  });
});

describe("filtros do PostgREST", () => {
  it("converte objeto em query, com eq implícito e operadores explícitos", () => {
    const q = filtersToSearch({ status: "aberta", total: "gte.100", email: "maria.silva@x.com", canceled_at: null, or: "(a.eq.1,b.eq.2)" });
    expect(q.get("status")).toBe("eq.aberta");
    expect(q.get("total")).toBe("gte.100");
    expect(q.get("email")).toBe("eq.maria.silva@x.com");
    expect(q.get("canceled_at")).toBe("is.null");
    expect(q.get("or")).toBe("(a.eq.1,b.eq.2)");
    expect(() => filtersToSearch({ "x;drop": "1" })).toThrow(/inválido/);
  });

  it("exige filtro em atualizar/excluir e só repassa cabeçalhos seguros", () => {
    expect(hasFilter(new URLSearchParams("select=*&limit=5"))).toBe(false);
    expect(hasFilter(new URLSearchParams("id=eq.1"))).toBe(true);
    const h = forwardableHeaders(new Headers({ prefer: "return=representation, tx=rollback", "accept-profile": "auth", range: "0-9", accept: "text/csv" }));
    expect(h).toEqual({ prefer: "return=representation", range: "0-9", "range-unit": "items", accept: "text/csv" });
  });

  it("agrupa tabelas por módulo", () => {
    const g = groupTables(["sales", "customers", "financial_entries", "tasks", "wa_messages", "xyz"]);
    expect(g["Comercial e vendas"]).toEqual(["sales"]);
    expect(g["Clientes, CRM e fidelidade"]).toEqual(["customers"]);
    expect(g["Financeiro"]).toEqual(["financial_entries"]);
    expect(g["Outros"]).toEqual(["xyz"]);
  });
});
