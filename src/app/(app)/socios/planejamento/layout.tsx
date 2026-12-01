import { PLAN_NAV } from "@/modules/socios/queries";
import { PlanNav } from "@/modules/socios/ui/plan-nav";

export default function PlanLayout({ children }: { children: React.ReactNode }) {
  return <div><PlanNav items={PLAN_NAV} />{children}</div>;
}
