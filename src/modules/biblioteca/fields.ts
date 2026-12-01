import type { LibField } from "@/modules/biblioteca/ui/form";
import { LIBRARY_CATEGORIES } from "@/lib/library";
import { DEPARTMENTS } from "@/lib/productivity";
import { ROLE_LABELS, type AppRole } from "@/lib/permissions";

type Opt = [string, string][];
export function folderFields(parents: Opt, people: Opt, canRestrict: boolean): LibField[] {
  return [
    { name: "name", label: "Nome" }, { name: "parent_id", label: "Dentro de", type: "select", allowEmpty: true, options: parents },
    { name: "department", label: "Departamento", type: "select", allowEmpty: true, options: DEPARTMENTS },
    ...(canRestrict ? [
      { name: "restricted", label: "Pasta restrita", type: "checkbox", hint: "Só proprietários, a gestão da Biblioteca, quem criou a pasta e os perfis/pessoas escolhidos. Vale para tudo que estiver dentro." },
      { name: "allowed_roles", label: "Perfis com acesso (se restrita)", type: "multi", options: (["administrador", "financeiro", "marketing", "vendedor", "colaborador"] as AppRole[]).map((r) => [r, ROLE_LABELS[r]]) },
      { name: "allowed_users", label: "Pessoas com acesso (se restrita)", type: "multi", options: people },
    ] as LibField[] : []),
  ];
}
export function fileFields(o: { folders: Opt; brands: Opt; campaigns: Opt; people: Opt; canPrivacy: boolean }): LibField[] {
  return [
    { name: "title", label: "Título", span: 2 }, { name: "folder_id", label: "Pasta", type: "select", options: o.folders },
    { name: "category", label: "Categoria", type: "select", options: Object.entries(LIBRARY_CATEGORIES) },
    { name: "department", label: "Departamento", type: "select", allowEmpty: true, options: DEPARTMENTS }, { name: "doc_date", label: "Data do documento", type: "date" },
    { name: "brand_id", label: "Marca", type: "select", allowEmpty: true, options: o.brands }, { name: "campaign_id", label: "Campanha", type: "select", allowEmpty: true, options: o.campaigns },
    { name: "owner_id", label: "Responsável", type: "select", options: o.people }, { name: "tags", label: "Etiquetas (separadas por vírgula)" },
    { name: "description", label: "Descrição", type: "textarea", span: 2 },
    ...(o.canPrivacy ? [{ name: "private", label: "Arquivo privado", type: "checkbox" }, { name: "allowed_users", label: "Pessoas com acesso (se privado)", type: "multi", options: o.people }] as LibField[] : []),
  ];
}
