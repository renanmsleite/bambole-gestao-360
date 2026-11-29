import { Badge } from "@/components/ui/badge";

export const STATUS_LABEL: Record<string, { label: string; v: "default" | "info" | "warning" | "danger" | "success" | "outline" | "accent" }> = {
  a_vencer: { label: "A vencer", v: "default" },
  vence_hoje: { label: "Vence hoje", v: "warning" },
  vencida: { label: "Vencida", v: "danger" },
  parcialmente_paga: { label: "Parcialmente paga", v: "info" },
  paga: { label: "Paga", v: "success" },
  renegociada: { label: "Renegociada", v: "accent" },
  cancelada: { label: "Cancelada", v: "outline" },
};
export function StatusBadge({ status, kind }: { status: string; kind?: "pagar" | "receber" }) {
  const s = STATUS_LABEL[status] ?? { label: status, v: "default" as const };
  let label = s.label;
  if (kind === "receber") label = label.replace("Paga", "Recebida").replace("Parcialmente paga", "Parcialmente recebida").replace("Parcialmente recebida", "Parcialmente recebida");
  if (kind === "receber" && status === "parcialmente_paga") label = "Parcialmente recebida";
  return <Badge variant={s.v}>{label}</Badge>;
}

export const DRE_GROUP_LABEL: Record<string, string> = {
  receita: "Receita", deducao: "Dedução da receita", custo_mercadoria: "Compra de mercadoria (estoque)",
  despesa_variavel: "Despesa variável", despesa_fixa: "Despesa fixa", despesa_operacional: "Despesa fixa",
  despesa_financeira: "Despesa financeira", receita_financeira: "Receita financeira", investimento: "Investimento",
  retirada_socios: "Retirada de sócios", amortizacao: "Amortização de dívida", captacao: "Captação (empréstimo/aporte)", outros: "Outros",
};
