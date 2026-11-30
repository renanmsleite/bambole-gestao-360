"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { NativeSelect } from "@/components/ui/input";

/** Filtro de unidade por URL (?unidade=). */
export function UnitFilter({ units, value }: { units: { id: string; name: string }[]; value: string | null }) {
  const router = useRouter(), path = usePathname(), sp = useSearchParams();
  if (units.length < 2) return null;
  return (
    <NativeSelect aria-label="Unidade" className="w-48" value={value ?? ""} onChange={(e) => {
      const q = new URLSearchParams(sp.toString()); if (e.target.value) q.set("unidade", e.target.value); else q.delete("unidade");
      router.push(`${path}${q.toString() ? `?${q}` : ""}`);
    }}><option value="">Todas as unidades</option>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</NativeSelect>
  );
}
