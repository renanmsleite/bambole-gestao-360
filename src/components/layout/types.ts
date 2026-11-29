import type { AppRole, PermissionMap } from "@/lib/permissions";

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
}
