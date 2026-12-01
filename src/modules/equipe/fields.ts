import type { PeopleField } from "@/modules/equipe/ui/form";
import { CONTRACT_LABEL, EMPLOYEE_STATUS, GOAL_METRIC, GOAL_STATUS, TIME_OFF_KIND } from "@/lib/people";

type Opt = [string, string][];
export function employeeFields(o: { roles: Opt; units: Opt; users: Opt; sellers: Opt; managers: Opt }): PeopleField[] {
  return [
    { name: "full_name", label: "Nome completo", span: 2 }, { name: "display_name", label: "Como é chamado(a)", placeholder: "Ex.: Bia" },
    { name: "job_role_id", label: "Cargo", type: "select", options: o.roles, allowEmpty: true },
    { name: "unit_id", label: "Unidade", type: "select", options: o.units, allowEmpty: true },
    { name: "manager_id", label: "Gestor(a) direto(a)", type: "select", options: o.managers, allowEmpty: true },
    { name: "contract_type", label: "Vínculo", type: "select", options: Object.entries(CONTRACT_LABEL) },
    { name: "status", label: "Situação", type: "select", options: Object.entries(EMPLOYEE_STATUS) },
    { name: "hire_date", label: "Admissão", type: "date" }, { name: "end_date", label: "Desligamento", type: "date" },
    { name: "weekly_hours", label: "Horas semanais previstas", type: "number" },
    { name: "work_email", label: "E-mail de trabalho" }, { name: "work_phone", label: "Telefone de trabalho" },
    { name: "user_id", label: "Usuário da plataforma", type: "select", options: o.users, allowEmpty: true, hint: "Permite registrar jornada, pedir folgas e ver a própria ficha." },
    { name: "seller_id", label: "Vendedor no Comercial", type: "select", options: o.sellers, allowEmpty: true, hint: "Liga a ficha às vendas, metas e comissões." },
    { name: "responsibilities", label: "Responsabilidades específicas", type: "textarea", hint: "Além das responsabilidades do cargo." },
  ];
}
export const privateFields: PeopleField[] = [
  { name: "cpf", label: "CPF", placeholder: "Somente números" }, { name: "birth_date", label: "Nascimento", type: "date" },
  { name: "personal_phone", label: "Telefone pessoal" }, { name: "personal_email", label: "E-mail pessoal" },
  { name: "address", label: "Endereço", span: 2 }, { name: "emergency_name", label: "Contato de emergência" }, { name: "emergency_phone", label: "Telefone de emergência" },
  { name: "notes", label: "Observações administrativas", type: "textarea", hint: "Não registre diagnósticos ou informações de saúde aqui." },
];
export const compensationFields: PeopleField[] = [
  { name: "valid_from", label: "Vigente desde", type: "date" }, { name: "base_salary", label: "Salário base (R$)", type: "money" }, { name: "notes", label: "Observação", span: 2 },
];
export function goalFields(employees: Opt): PeopleField[] {
  return [
    { name: "employee_id", label: "Colaborador", type: "select", options: employees }, { name: "title", label: "Meta", span: 2 },
    { name: "metric", label: "Medida", type: "select", options: Object.entries(GOAL_METRIC) }, { name: "target_value", label: "Alvo", type: "money" },
    { name: "current_value", label: "Atual", type: "money" }, { name: "status", label: "Situação", type: "select", options: Object.entries(GOAL_STATUS) },
    { name: "starts_on", label: "Início", type: "date" }, { name: "due_on", label: "Prazo", type: "date" }, { name: "description", label: "Como será medida", type: "textarea" },
  ];
}
export const goalProgressFields: PeopleField[] = [{ name: "current_value", label: "Valor atual", type: "money" }, { name: "progress_note", label: "Observação", type: "textarea" }];
export function timeOffFields(employees: Opt, manager: boolean): PeopleField[] {
  return [
    { name: "employee_id", label: "Colaborador", type: employees.length > 1 ? "select" : "hidden", options: employees },
    { name: "kind", label: "Tipo", type: "select", options: Object.entries(TIME_OFF_KIND) }, { name: "starts_on", label: "De", type: "date" }, { name: "ends_on", label: "Até", type: "date" },
    ...(manager ? [{ name: "status", label: "Situação", type: "select", options: [["solicitado", "Solicitado"], ["aprovado", "Já aprovado"]] } as PeopleField] : []),
    { name: "notes", label: "Observação", type: "textarea", hint: "Não informe diagnósticos. Atestados vão em Documentos, como confidenciais." },
  ];
}
