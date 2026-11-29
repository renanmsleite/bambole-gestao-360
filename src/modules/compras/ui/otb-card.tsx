import { TriangleAlert } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatBRL, formatDate, toNumber } from "@/lib/format";
import type { OpenToBuy } from "@/lib/purchasing/types";
import { cn } from "@/lib/utils";

/** Composição do Open to Buy, linha a linha, para o cálculo ser conferível. */
export function OtbCard({ otb, compact }: { otb: OpenToBuy; compact?: boolean }) {
  const final = otb.otb_final === null ? null : toNumber(otb.otb_final);
  const lines: [string, number | string | null, "plus" | "minus" | "total" | "info"][] = [
    [`Vendas previstas (${otb.months} ${otb.months > 1 ? "meses" : "mês"}) a preço de venda`, otb.vendas_previstas, "info"],
    [`Vendas previstas a custo (CMV ${String(otb.cmv_pct).replace(".", ",")}%${otb.cmv_fonte === "parametro" ? ", parâmetro" : ", histórico"})`, otb.vendas_previstas_custo, "plus"],
    [`(+) Estoque final desejado (${String(otb.cobertura_meses).replace(".", ",")} meses de cobertura)`, otb.estoque_final_desejado, "plus"],
    ["(−) Estoque atual a custo", otb.estoque_atual_custo ?? 0, "minus"],
    ["(−) Pedidos aprovados ainda não recebidos", otb.pedidos_pendentes, "minus"],
    ["= Open to Buy pela mercadoria", otb.otb_mercadoria, "total"],
    ["Capacidade financeira (caixa projetado − reserva)", otb.capacidade_financeira, "info"],
  ];
  return (
    <Card>
      <CardHeader>
        <div><CardTitle>Open to Buy</CardTitle><CardDescription>Quanto ainda pode ser comprado de {formatDate(otb.start)} a {formatDate(otb.end)}</CardDescription></div>
        <div className="text-right"><p className={cn("text-2xl font-semibold tabular", final !== null && final <= 0 && "text-danger")}>{final === null ? "Indisponível" : formatBRL(final)}</p>
          {final !== null && <p className="text-[12px] text-muted">limitado pelo {otb.limitado_por === "caixa" ? "caixa" : "estoque/vendas"}</p>}</div>
      </CardHeader>
      <CardContent className="pt-3">
        {!compact && (
          <table className="w-full text-sm"><tbody className="divide-y divide-border">
            {lines.map(([l, v, k]) => (
              <tr key={l} className={k === "total" ? "font-semibold" : ""}><td className={cn("py-2", k === "info" && "text-muted")}>{l}</td>
                <td className={cn("py-2 text-right tabular", k === "minus" && "text-muted")}>{v === null ? "—" : formatBRL(k === "minus" && toNumber(v) !== 0 ? -toNumber(v) : v)}</td></tr>
            ))}
          </tbody></table>
        )}
        {otb.avisos.length > 0 && (
          <ul className="mt-3 space-y-1">{otb.avisos.map((a) => a.replace(/(\d+)\.(\d+)%/g, "$1,$2%")).map((a) => <li key={a} className="flex gap-1.5 text-[12px] text-warning"><TriangleAlert className="mt-0.5 size-3.5 shrink-0" />{a}</li>)}</ul>
        )}
        {!compact && <p className="mt-3 text-[12px] text-subtle">OTB final = o menor entre o OTB pela mercadoria e a capacidade financeira. Pedidos aprovados já estão nas contas a pagar e, portanto, na projeção de caixa.</p>}
      </CardContent>
    </Card>
  );
}
