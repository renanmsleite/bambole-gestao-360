import { cn } from "@/lib/utils";
import { SUPPLIER_TONES, supplierInitials } from "@/lib/suppliers";

/** Ícone do fornecedor: iniciais sobre a cor dele (a mesma no menu, na lista e na página). */
export function SupplierIcon({ name, tone, className }: { name: string; tone: number; className?: string }) {
  return (
    <span aria-hidden className={cn("grid size-7 shrink-0 place-items-center rounded-[8px] text-[11px] font-bold leading-none text-foreground", className)}
      style={{ background: `color-mix(in srgb, var(${tone < 0 ? "--muted" : SUPPLIER_TONES[tone % SUPPLIER_TONES.length]}) 34%, var(--surface))` }}>{supplierInitials(name)}</span>
  );
}
