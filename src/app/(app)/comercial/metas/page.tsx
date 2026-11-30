import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { todayISO } from "@/lib/format";
import { NativeSelect } from "@/components/ui/input";
import { loadCommercialOptions, loadGoals } from "@/modules/comercial/queries";
import { GoalsView } from "@/modules/comercial/ui/goals-view";

export const metadata: Metadata = { title: "Metas comerciais" };

export default async function GoalsPage({ searchParams }: { searchParams: Promise<{ ver?: string }> }) {
  const s = await getSession();
  const { ver } = await searchParams;
  const today = todayISO();
  const y = Number(today.slice(0, 4));
  const range = ver === "ano" ? [`${y}-01-01`, `${y}-12-31`] : ver === "historico" ? [`${y - 1}-01-01`, today] : [today, today];
  const [goals, opt] = await Promise.all([loadGoals(s.org.id, range[0]!, range[1]!), loadCommercialOptions(s.org.id)]);
  return (
    <div>
      <form className="mb-3 flex items-center gap-2 text-sm">
        <span className="text-muted">Mostrar</span>
        <NativeSelect name="ver" defaultValue={ver ?? "atuais"} className="h-8 w-56" aria-label="Quais metas mostrar">
          <option value="atuais">Metas em andamento hoje</option><option value="ano">Todas de {y}</option><option value="historico">Desde {y - 1}</option>
        </NativeSelect>
        <button type="submit" className="text-[13px] underline">Aplicar</button>
      </form>
      <GoalsView goals={goals} today={today} canEdit={can(s.permissions, "comercial.metas", "create")}
        sellers={opt.sellers.filter((x) => x.active)} channels={opt.channels.filter((x) => x.active)} brands={opt.brands}
        campaigns={opt.campaigns.map((c) => ({ id: c.id, name: c.name }))} units={opt.units} />
    </div>
  );
}
