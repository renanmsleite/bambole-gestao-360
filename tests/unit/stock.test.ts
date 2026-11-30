import { describe, it, expect } from "vitest";
import { buildGrade, buildProductPreview, contributionPct, maxDiscountPct, sizeRank } from "@/lib/stock";
import { stockModeFor } from "@/lib/stock/integrations";

describe("margem de contribuição e desconto", () => {
  it("desconto máximo preserva a margem mínima depois dos custos variáveis", () => {
    // 1 − 30 ÷ (120 × (1 − 0,10 − 0,30)) = 58,3%
    expect(maxDiscountPct(30, 120, 10, 30)).toBe(58.3);
    const d = maxDiscountPct(30, 120, 10, 30)! / 100, p = 120 * (1 - d);
    expect(contributionPct(30, p, 10)).toBeCloseTo(30, 0);
  });
  it("sem custo ou sem custos variáveis não recomenda desconto; margem que não comporta = 0", () => {
    expect(maxDiscountPct(null, 120, 10, 30)).toBeNull();
    expect(maxDiscountPct(30, 120, null, 30)).toBeNull();
    expect(maxDiscountPct(70, 100, 10, 30)).toBe(0);
    expect(maxDiscountPct(10, 100, 50, 60)).toBe(0);
  });
});

describe("grade", () => {
  it("ordena tamanhos do bebê ao juvenil e gera SKUs por tamanho × cor", () => {
    expect(["8", "RN", "P", "2"].sort((a, b) => sizeRank(a) - sizeRank(b))).toEqual(["RN", "P", "2", "8"]);
    expect(buildGrade("ky-mol-01", ["6", "4"], ["Rosa", "Azul Bebê"]).map((v) => v.sku)).toEqual(["KY-MOL-01-4-ROSA", "KY-MOL-01-4-AZULBEBE", "KY-MOL-01-6-ROSA", "KY-MOL-01-6-AZULBEBE"]);
    expect(buildGrade("X1", ["P"], [])).toEqual([{ sku: "X1-P", size: "P", color: null }]);
  });
});

describe("importação de produtos", () => {
  it("valida números em formato brasileiro, detecta repetição no arquivo e alerta custo ≥ preço", () => {
    const r = buildProductPreview([
      { sku: "A-1", nome: "Body", marca: "Kyly", custo: "35,50", preco_venda: "89,90", quantidade: "6", tamanho: "p" },
      { referencia: "A-1", nome: "Body dup" },
      { ean: "7891234567890", produto: "Meia", custo: "20", preco: "15", qtd: "2,5" },
      { nome: "Sem código" },
      { codigo_de_barras: "7890000000001", nome: "Vestido", custo: "50", preco_venda: "40", data_entrada: "10/05/2026" },
    ]);
    expect(r.summary).toEqual({ ok: 2, erro: 2, duplicado: 1, pecas: 6 });
    expect(r.rows[0]!.data).toMatchObject({ cost: 35.5, price: 89.9, quantity: 6, size: "P", brand: "Kyly" });
    expect(r.rows[2]!.errors.join()).toMatch(/Quantidade inválido/);
    expect(r.rows[4]!.warnings.join()).toMatch(/Custo maior/);
    expect(r.rows[4]!.data!.entry_date).toBe("2026-05-10");
  });
  it("e-commerce nunca sobrescreve o saldo da loja", () => {
    expect(stockModeFor("ecommerce", true)).toBe("ignorar");
    expect(stockModeFor("erp", true)).toBe("definir");
    expect(stockModeFor("erp", false)).toBe("ignorar");
  });
});
