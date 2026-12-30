import type { AppRole, PermissionMap } from "@/lib/permissions";
import type { SupplierNavItem } from "@/lib/suppliers";

export interface ShellContext {
  user: { id: string; email: string; name: string; avatarUrl: string | null };
  org: { id: string; name: string };
  orgs: { id: string; name: string }[];
  role: AppRole;
  units: { id: string; name: string }[];
  unitId: string | null;
  unitLocked: boolean;
  permissions: PermissionMap;
  unreadNotifications: number;
  /** Fornecedores ativos, só para quem vê o financeiro. */
  suppliers: SupplierNavItem[];
  /** Controles de vendas à parte, só para quem tem essa permissão. */
  notebooks: { id: string; name: string }[];
}
