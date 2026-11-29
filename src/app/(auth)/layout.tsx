import { BrandMark } from "@/components/layout/brand";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_minmax(0,560px)]">
      <aside className="relative hidden overflow-hidden bg-primary p-12 text-primary-foreground lg:flex lg:flex-col lg:justify-between dark:bg-surface dark:text-foreground">
        <div className="flex items-center gap-3"><BrandMark className="size-9" /><span className="font-semibold">Bambolê - Gestão 360°</span></div>
        <div className="max-w-md">
          <p className="text-3xl font-semibold leading-tight tracking-tight">Toda a Bambolê.<br />Em um só lugar.</p>
          <p className="mt-4 text-sm opacity-75">Financeiro, vendas, clientes, marketing e equipe com indicadores calculados a partir dos dados reais da loja.</p>
        </div>
        <p className="text-xs opacity-60">Complexo Terraço · Jaboticabal, SP</p>
        <div aria-hidden className="pointer-events-none absolute -bottom-40 -right-40 size-[28rem] rounded-full border-[40px] border-accent/15" />
      </aside>
      <main className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-sm">{children}</div>
      </main>
    </div>
  );
}
