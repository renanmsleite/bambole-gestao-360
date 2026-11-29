import { cn } from "@/lib/utils";

/** Marca: aro (bambolê) com arco em mostarda — 360°. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("size-8 shrink-0", className)} aria-hidden>
      <rect width="64" height="64" rx="14" fill="#695044" />
      <circle cx="32" cy="32" r="17" fill="none" stroke="#F4E5AC" strokeWidth="5" />
      <circle cx="32" cy="32" r="17" fill="none" stroke="#D2A748" strokeWidth="5" strokeDasharray="27 80" strokeLinecap="round" transform="rotate(-90 32 32)" />
    </svg>
  );
}

export function BrandLockup({ collapsed }: { collapsed?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <BrandMark />
      {!collapsed && (
        <div className="leading-tight">
          <p className="text-[14px] font-semibold tracking-tight">Bambolê</p>
          <p className="text-[11px] text-muted">Gestão 360°</p>
        </div>
      )}
    </div>
  );
}
