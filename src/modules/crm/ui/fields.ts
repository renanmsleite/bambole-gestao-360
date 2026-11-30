import type { CrmField } from "@/modules/crm/ui/form";
import { CONSENT_CHANNELS, CONSENT_PURPOSES, CONSENT_SOURCES, CONTACT_PREFS, INTERACTION_CHANNELS, INTERACTION_KINDS, INTERACTION_OUTCOMES, TASK_KINDS } from "@/lib/crm";

type Opts = { brands: { id: string; name: string }[]; channels: { id: string; name: string }[]; sellers?: { id: string; name: string }[]; categories: string[] };
export const SIZES = ["PM", "RN", "P", "M", "G", "GG", "1", "2", "3", "4", "6", "8", "10", "12", "14", "16"];
const e = (o: Record<string, string>): [string, string][] => Object.entries(o);

export const customerFields = (o: Opts): CrmField[] => [
  { name: "name", label: "Nome do responsável" }, { name: "phone", label: "WhatsApp", placeholder: "(16) 99999-0000" },
  { name: "email", label: "E-mail" }, { name: "city", label: "Cidade", placeholder: "Jaboticabal" },
  { name: "instagram", label: "Instagram", placeholder: "@perfil" }, { name: "registered_on", label: "Cliente desde", type: "date", hint: "Vazio = hoje" },
  { name: "source_channel_id", label: "Canal de aquisição", type: "select", allowEmpty: true, options: o.channels.map((c) => [c.id, c.name]) },
  { name: "preferred_contact", label: "Prefere ser contatado por", type: "select", allowEmpty: true, options: e(CONTACT_PREFS) },
  { name: "preferred_brand_ids", label: "Marcas preferidas", type: "multi", options: o.brands.map((b) => [b.id, b.name]) },
  { name: "usual_sizes", label: "Tamanhos usuais", type: "multi", options: SIZES.map((s) => [s, s]), hint: "Atualize quando a criança mudar de tamanho" },
  { name: "interest_categories", label: "Categorias de interesse", type: "multi", options: o.categories.map((c) => [c, c]) },
  { name: "notes", label: "Observações", type: "textarea", hint: "Evite dados sensíveis (saúde, documentos). Não registre informações da criança aqui." },
];
export const consentFields: CrmField[] = [
  { name: "customer_id", label: "", type: "hidden" }, { name: "channel", label: "Canal", type: "select", options: e(CONSENT_CHANNELS) },
  { name: "purpose", label: "Finalidade", type: "select", options: e(CONSENT_PURPOSES) }, { name: "source", label: "Como foi coletado", type: "select", options: e(CONSENT_SOURCES) },
  { name: "evidence", label: "Prova", placeholder: "Ex.: mensagem de 30/11 no WhatsApp; ficha assinada", span: 2 },
  { name: "granted", label: "O cliente autorizou", type: "checkbox", hint: "Desmarcado registra uma recusa (opt-out). Cada registro é permanente; o último vale." },
];
export const childFields: CrmField[] = [
  { name: "customer_id", label: "", type: "hidden" }, { name: "nickname", label: "Apelido (opcional)", hint: "Não use nome completo" },
  { name: "birth_month", label: "Mês/ano de nascimento (opcional)", type: "month" }, { name: "current_size", label: "Tamanho atual", type: "select", allowEmpty: true, options: SIZES.map((s) => [s, s]) },
  { name: "guardian_consent", label: "O responsável autorizou registrar estes dados para sugerir tamanhos e lembrar o aniversário", type: "checkbox", hint: "Exigido pela LGPD (art. 14). Pode ser excluído a qualquer momento." },
];
export const interactionFields = (sellers: { id: string; name: string }[]): CrmField[] => [
  { name: "customer_id", label: "", type: "hidden" }, { name: "channel", label: "Canal", type: "select", options: e(INTERACTION_CHANNELS) },
  { name: "kind", label: "Tipo", type: "select", options: e(INTERACTION_KINDS) }, { name: "outcome", label: "Resultado", type: "select", allowEmpty: true, options: e(INTERACTION_OUTCOMES) },
  { name: "seller_id", label: "Vendedor(a)", type: "select", allowEmpty: true, options: sellers.map((s) => [s.id, s.name]) },
  { name: "summary", label: "Resumo", type: "textarea" },
];
export const taskFields = (sellers: { id: string; name: string }[]): CrmField[] => [
  { name: "customer_id", label: "", type: "hidden" }, { name: "kind", label: "Tipo", type: "select", options: e(TASK_KINDS) },
  { name: "due_date", label: "Data", type: "date" }, { name: "seller_id", label: "Responsável", type: "select", allowEmpty: true, options: sellers.map((s) => [s.id, s.name]) },
  { name: "reason", label: "Motivo / o que oferecer", type: "textarea", rows: 2 },
];
