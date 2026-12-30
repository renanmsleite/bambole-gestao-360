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
  if (collapsed) return <BrandMark />;
  return <span className="flex flex-col items-center gap-2"><BrandLogo /><span className="text-[10px] font-bold uppercase tracking-[0.24em] text-muted">Gestão 360°</span></span>;
}

/** Logo oficial colorida (arquivo fornecido pelo proprietário: não redesenhar nem mudar as cores). */
export function BrandLogo({ className }: { className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- arquivo estático já no tamanho certo
  return <img src="/logo-bambole.webp" alt="Bambolê Moda Infantil" width={640} height={202} className={cn("h-auto w-40", className)} />;
}
