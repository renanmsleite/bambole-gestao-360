export const ROLES = ["proprietario", "administrador", "financeiro", "marketing", "vendedor", "colaborador"] as const;
export type AppRole = (typeof ROLES)[number];

export const ROLE_LABELS: Record<AppRole, string> = {
  proprietario: "Proprietário",
  administrador: "Administrador",
  financeiro: "Financeiro",
  marketing: "Marketing",
  vendedor: "Vendedor",
  colaborador: "Colaborador",
};

export const ACTIONS = ["view", "create", "edit", "delete", "export"] as const;
export type PermAction = (typeof ACTIONS)[number];
export const ACTION_LABELS: Record<PermAction, string> = {
  view: "Ver", create: "Criar", edit: "Editar", delete: "Excluir", export: "Exportar",
};

export interface PermissionRow {
  permission_key: string;
  can_view: boolean; can_create: boolean; can_edit: boolean; can_delete: boolean; can_export: boolean;
}

export type PermissionMap = Record<string, Record<PermAction, boolean>>;

export function toPermissionMap(rows: PermissionRow[]): PermissionMap {
  const map: PermissionMap = {};
  for (const r of rows) {
    map[r.permission_key] = { view: r.can_view, create: r.can_create, edit: r.can_edit, delete: r.can_delete, export: r.can_export };
  }
  return map;
}

/** Atalho de leitura na interface. A autorização real é feita no banco (RLS). */
export function can(map: PermissionMap, key: string, action: PermAction = "view"): boolean {
  return map[key]?.[action] ?? false;
}
