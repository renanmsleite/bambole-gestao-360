/** Esquemas de validação compartilhados (servidor e testes). */
import { z } from "zod";
import { TZDate } from "@date-fns/tz";
import { APP_TZ, parseBRL } from "./format";

const uuid = z.uuid("Seleção inválida.");
const optionalUuid = z.union([z.literal(""), z.uuid()]).optional().transform((v) => v || null);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.");
const money = (msg = "Valor inválido.") =>
  z.union([z.string(), z.number()]).transform((v, ctx) => {
    const n = parseBRL(v);
    if (n === null || n < 0) { ctx.addIssue({ code: "custom", message: msg }); return z.NEVER; }
    return Math.round(n * 100) / 100;
  });

export const PAYMENT_METHODS = [
  ["pix", "PIX"], ["dinheiro", "Dinheiro"], ["cartao_debito", "Cartão de débito"], ["cartao_credito", "Cartão de crédito"],
  ["transferencia", "Transferência"], ["boleto", "Boleto"], ["crediario", "Crediário"], ["outro", "Outro"],
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number][0];
const paymentMethod = z.enum(PAYMENT_METHODS.map((p) => p[0]) as [PaymentMethod, ...PaymentMethod[]], { error: "Forma de pagamento inválida." });

/** Data + hora civis de São Paulo -> instante ISO (UTC). */
export function localToISO(date: string, time: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const [h, mi] = (time || "12:00").split(":").map(Number);
  return new Date(new TZDate(y!, m! - 1, d!, h ?? 12, mi ?? 0, APP_TZ).getTime()).toISOString();
}

export const saleItemSchema = z.object({
  product_id: optionalUuid,
  brand_id: optionalUuid,
  sku: z.string().trim().max(60).optional(),
  category: z.string().trim().max(60).optional(),
  color: z.string().trim().max(40).optional(),
  list_price: z.union([z.literal(""), z.string(), z.number()]).optional().transform((v) => (v === "" || v === undefined ? null : parseBRL(v))),
  description: z.string().trim().min(1, "Descreva o item.").max(160),
  size: z.string().trim().max(20).optional(),
  quantity: z.coerce.number().int("Quantidade inteira.").min(1, "Mínimo 1.").max(999),
  unit_price: money("Preço inválido."),
  unit_cost: z.union([z.literal(""), z.string(), z.number()]).optional().transform((v) => (v === "" || v === undefined ? null : parseBRL(v))),
});

export const saleSchema = z.object({
  unit_id: uuid,
  date: isoDate,
  time: z.string().regex(/^\d{2}:\d{2}$/).optional().default("12:00"),
  channel_id: optionalUuid,
  customer_id: optionalUuid,
  customer_name: z.string().trim().max(160).optional(),
  customer_phone: z.string().trim().max(30).optional(),
  seller_id: optionalUuid,
  salesperson_id: optionalUuid,
  campaign_id: optionalUuid,
  credit_return_id: optionalUuid,
  credit_used: money("Crédito inválido.").default(0),
  cashback_used: money("Cashback inválido.").default(0),
  payment_method: paymentMethod,
  installments: z.coerce.number().int().min(1).max(24).default(1),
  discount: money("Desconto inválido.").default(0),
  notes: z.string().trim().max(500).optional(),
  items: z.array(saleItemSchema).min(1, "Inclua ao menos um item."),
}).superRefine((s, ctx) => {
  const subtotal = s.items.reduce((a, i) => a + i.quantity * i.unit_price, 0);
  if (s.discount > subtotal) ctx.addIssue({ code: "custom", path: ["discount"], message: "Desconto maior que o subtotal." });
  if (s.cashback_used > 0 && !s.customer_id) ctx.addIssue({ code: "custom", path: ["cashback_used"], message: "Selecione o cliente para usar o cashback." });
  if (s.cashback_used > subtotal - s.discount + 0.001) ctx.addIssue({ code: "custom", path: ["cashback_used"], message: "Cashback maior que o total da venda." });
  if (s.credit_used > subtotal - s.discount - s.cashback_used + 0.001) ctx.addIssue({ code: "custom", path: ["credit_used"], message: "Crédito maior que o total da venda." });
  if (s.credit_used > 0 && !s.credit_return_id) ctx.addIssue({ code: "custom", path: ["credit_return_id"], message: "Selecione o vale-troca." });
});
export type SaleInput = z.input<typeof saleSchema>;

export const entrySchema = z.object({
  kind: z.enum(["pagar", "receber"]),
  unit_id: optionalUuid,
  description: z.string().trim().min(2, "Descreva o lançamento.").max(200),
  counterparty: z.string().trim().max(160).optional(),
  category_id: optionalUuid,
  account_id: optionalUuid,
  amount: money().refine((v) => v > 0, "Informe um valor maior que zero."),
  due_date: isoDate,
  competence_date: z.union([z.literal(""), isoDate]).optional(),
  payment_method: z.union([z.literal(""), paymentMethod]).optional(),
  already_paid: z.coerce.boolean().optional(),
  notes: z.string().trim().max(500).optional(),
});

export const taskSchema = z.object({
  title: z.string().trim().min(2, "Informe o título.").max(200),
  description: z.string().trim().max(2000).optional(),
  priority: z.enum(["baixa", "media", "alta", "urgente"]).default("media"),
  due_date: z.union([z.literal(""), isoDate]).optional().transform((v) => v || null),
  assigned_to: optionalUuid,
  unit_id: optionalUuid,
});

export const goalSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/, "Mês inválido."),
  unit_id: optionalUuid,
  amount: money().refine((v) => v > 0, "Informe uma meta maior que zero."),
  notes: z.string().trim().max(300).optional(),
});
