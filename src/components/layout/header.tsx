"use client";
import * as React from "react";
import { usePathname } from "next/navigation";
import { ChevronRight, Menu, Sparkles } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/permissions";
import { MAIN_NAV, MODULES, SETTINGS_NAV } from "@/lib/modules";
import { NavList, StoreCard } from "./sidebar";
import { BrandLockup } from "./brand";
import { CommandSearch } from "./command-search";
import { PeriodSelect } from "./period-select";
import { NotificationsBell } from "./notifications";
import { QuickCreate } from "./quick-create";
import { UserMenu } from "./user-menu";
import { UnitSelect } from "./unit-select";
import { AiPanel } from "@/components/ai/ai-panel";
import type { ShellContext } from "./types";

/** As telas do gestor financeiro têm navegação própria de mês e ano. */
const USES_PERIOD = /^\/(?!$|vendas|contas|fornecedores|balanco|fluxo|resultado|conferencia|influencers|controles|configuracoes)/;

/** Onde a pessoa está: grupo do menu e tela. */
function Crumb({ pathname, notebooks }: { pathname: string; notebooks: ShellContext["notebooks"] }) {
  const at = (x: { href: string; also?: string[] }) => (x.href === "/" ? pathname === "/" : [x.href, ...(x.also ?? [])].some((h) => pathname === h || pathname.startsWith(`${h}/`)));
  const nav = [...MAIN_NAV, SETTINGS_NAV].find(at), other = nav ? null : MODULES.find((m) => m.href !== "/" && at(m));
  const book = notebooks.find((x) => pathname === `/controles/${x.id}`);
  const label = book?.name ?? nav?.label ?? other?.label;
  if (!label) return null;
  return <p className="flex min-w-0 items-center gap-2 text-[13px] text-muted"><span className="hidden sm:inline">{book ? "Controles à parte" : nav?.section ?? "Arquivo"}</span><ChevronRight className="hidden size-3.5 shrink-0 sm:block" aria-hidden /><b className="truncate text-foreground">{label}</b></p>;
}

export function Header({ ctx }: { ctx: ShellContext }) {
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const pathname = usePathname();
  const [aiOpen, setAiOpen] = React.useState(false);
  return (
    <header className="sticky top-0 z-40 flex h-16 items-center gap-2 border-b border-border bg-surface px-3 sm:px-6 lg:h-[70px] lg:px-7">
      <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
        <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Abrir menu"><Menu /></Button>
        <DialogContent title="Menu" side="right" className="left-0 right-auto max-w-[280px] border-r">
          <div className="p-4"><div className="mb-5 flex justify-center"><BrandLockup /></div><div className="mb-5"><StoreCard ctx={ctx} /></div><NavList permissions={ctx.permissions} suppliers={ctx.suppliers} notebooks={ctx.notebooks} onNavigate={() => setMobileOpen(false)} /></div>
        </DialogContent>
      </Dialog>

      <Crumb pathname={pathname} notebooks={ctx.notebooks} />
      <div className="ml-auto flex min-w-0 items-center gap-1 sm:gap-1.5">
        <CommandSearch permissions={ctx.permissions} />
        <UnitSelect units={ctx.units} unitId={ctx.unitId} locked={ctx.unitLocked} />
        {USES_PERIOD.test(pathname) && <PeriodSelect />}
        {can(ctx.permissions, "ia") && (
          <Button variant="ghost" size="icon" onClick={() => setAiOpen(true)} aria-label="Inteligência Bambolê" title="Inteligência Bambolê">
            <Sparkles className="text-mustard" />
          </Button>
        )}
        <NotificationsBell initialUnread={ctx.unreadNotifications} />
        <QuickCreate permissions={ctx.permissions} />
        <div className="lg:hidden"><UserMenu ctx={ctx} /></div>
      </div>
      {can(ctx.permissions, "ia") && (
        <Dialog open={aiOpen} onOpenChange={setAiOpen}>
          <DialogContent title="Inteligência Bambolê" description="Conselho estratégico virtual com os dados que o seu perfil pode ver" side="right" className="max-w-lg">
            <AiPanel compact />
          </DialogContent>
        </Dialog>
      )}
    </header>
  );
}
