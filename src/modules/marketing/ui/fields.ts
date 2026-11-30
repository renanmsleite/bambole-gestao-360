import type { FieldDef } from "./mk-form";
import { CHANNELS, POST_FORMATS } from "@/lib/marketing/formats";

export const campaignFields = (o: { plans: [string, string][]; channels: [string, string][] }): FieldDef[] => [
  { name: "name", label: "Nome", span: 2, placeholder: "Natal Bambolê 2026" },
  { name: "objective", label: "Objetivo", type: "textarea", rows: 2, placeholder: "Ex.: vender R$ 40 mil em looks de festa com margem mínima de 45%" },
  { name: "starts_on", label: "Início", type: "date" }, { name: "ends_on", label: "Fim", type: "date" },
  { name: "audience", label: "Público-alvo", type: "textarea", rows: 2, placeholder: "Mães de 25 a 40 anos de Jaboticabal e região, filhos de 0 a 10 anos" },
  { name: "commercial_conditions", label: "Condições comerciais", type: "textarea", rows: 2, hint: "Só o que foi decidido. A IA nunca usa condições depois do fim da campanha." },
  { name: "max_discount_pct", label: "Desconto máximo (%)", type: "money" }, { name: "budget", label: "Investimento previsto (R$)", type: "money" },
  { name: "revenue_goal", label: "Meta de faturamento (R$)", type: "money" }, { name: "owner_names", label: "Responsáveis", placeholder: "Renan, Ana" },
  { name: "plan_id", label: "Planejamento", type: "select", options: o.plans, allowEmpty: true }, { name: "channel_id", label: "Canal principal", type: "select", options: o.channels, allowEmpty: true },
  { name: "notes", label: "Observações", type: "textarea", rows: 2 },
];

export const postFields = (o: { campaigns: [string, string][]; pieces: [string, string][] }): FieldDef[] => [
  { name: "title", label: "Título / pauta", span: 2 }, { name: "scheduled_at", label: "Data e hora", type: "datetime" },
  { name: "channel", label: "Canal", type: "select", options: Object.entries(CHANNELS) }, { name: "format", label: "Formato", type: "select", options: Object.entries(POST_FORMATS) },
  { name: "responsible_name", label: "Responsável" }, { name: "campaign_id", label: "Campanha", type: "select", options: o.campaigns, allowEmpty: true },
  { name: "piece_id", label: "Peça do estúdio", type: "select", options: o.pieces, allowEmpty: true },
  { name: "caption", label: "Legenda / roteiro", type: "textarea", rows: 4 }, { name: "notes", label: "Observações", type: "textarea", rows: 2 },
];
