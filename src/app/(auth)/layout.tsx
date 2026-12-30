import { BrandLogo } from "@/components/layout/brand";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_minmax(0,560px)]">
      <aside className="relative hidden overflow-hidden border-r border-border bg-cream p-12 lg:flex lg:flex-col lg:justify-between">
        <BrandLogo className="w-52" />
        <div className="max-w-md">
          <p className="text-3xl font-semibold leading-tight tracking-tight">Toda a Bambolê.<br />Em um só lugar.</p>
          <p className="mt-4 text-sm opacity-75">Boletos, vendas e resultado da loja, com os seus dados reais.</p>
        </div>
        <p className="text-xs opacity-60">Complexo Terraço · Jaboticabal, SP</p>
        <div aria-hidden className="pointer-events-none absolute -bottom-40 -right-40 size-[28rem] rounded-full bg-aqua/40" />
      </aside>
      <main className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-sm">{children}</div>
      </main>
    </div>
  );
}
