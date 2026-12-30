import { cn } from "@/lib/utils";

/** Ícone: o B dourado da marca sobre amarelo-manteiga. */
export function BrandMark({ className }: { className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- arquivo estático já no tamanho certo
  return <img src="/icons/bambole-mini-96.png" alt="" width={36} height={36} className={cn("size-9 shrink-0", className)} />;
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
