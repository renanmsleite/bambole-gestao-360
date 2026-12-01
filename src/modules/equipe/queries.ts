import "server-only";
import { createClient } from "@/lib/supabase/server";

export type EmployeeRow = { id: string; full_name: string; display_name: string | null; user_id: string | null; seller_id: string | null; unit_id: string | null; job_role_id: string | null;
  manager_id: string | null; contract_type: string; status: string; hire_date: string | null; end_date: string | null; work_email: string | null; work_phone: string | null;
  responsibilities: string | null; weekly_hours: number | null; job_roles: { name: string; responsibilities: string[] } | null; units: { name: string } | null };
export const EMPLOYEE_SELECT = "id, full_name, display_name, user_id, seller_id, unit_id, job_role_id, manager_id, contract_type, status, hire_date, end_date, work_email, work_phone, responsibilities, weekly_hours, job_roles(name, responsibilities), units(name)";

export async function loadEmployees(orgId: string, includeInactive = false): Promise<EmployeeRow[]> {
  const supabase = await createClient();
  let q = supabase.from("employees").select(EMPLOYEE_SELECT).eq("org_id", orgId).order("full_name");
  if (!includeInactive) q = q.neq("status", "desligado");
  const { data } = await q;
  return (data ?? []) as unknown as EmployeeRow[];
}
export const nameOf = (e: { full_name: string; display_name: string | null }) => e.display_name || e.full_name;
export async function loadJobRoles(orgId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("job_roles").select("id, name, department, description, responsibilities, suggested_role, active").eq("org_id", orgId).order("name");
  return data ?? [];
}
export async function loadSellers(orgId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("sellers").select("id, name, user_id, active, commission_pct, commission_bonus_pct").eq("org_id", orgId).order("name");
  return data ?? [];
}
