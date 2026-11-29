"use client";
import { useTransition } from "react";
import { Store } from "lucide-react";
import { setCurrentUnit } from "@/modules/shell/actions";

/** Aparece só quando há mais de uma unidade (preparação multiunidade). */
export function UnitSelect({ units, unitId, locked }: { units: { id: string; name: string }[]; unitId: string | null; locked: boolean }) {
  const [pending, start] = useTransition();
  if (units.length < 2) return null;
  return (
    <label className="relative hidden items-center md:flex">
      <Store className="pointer-events-none absolute left-2.5 size-4 text-muted" />
      <span className="sr-only">Unidade</span>
      <select disabled={locked || pending} value={unitId ?? ""} onChange={(e) => start(() => setCurrentUnit(e.target.value || null))}
        className="h-9 appearance-none rounded-md border border-border-strong bg-surface pl-8 pr-3 text-[13px] disabled:opacity-60">
        {!locked && <option value="">Todas as unidades</option>}
        {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
      </select>
    </label>
  );
}
