"use client";
import * as React from "react";
import { usePathname } from "next/navigation";
import { Menu, Sparkles } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/permissions";
import { NavList } from "./sidebar";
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
const USES_PERIOD = /^\/(?!$|vendas|contas|fornecedores|balanco|influencers|configuracoes)/;

export function Header({ ctx }: { ctx: ShellContext }) {
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const pathname = usePathname();
  const [aiOpen, setAiOpen] = React.useState(false);
  return (
    <header className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-border bg-background/85 px-3 backdrop-blur sm:px-5">
      <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
        <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Abrir menu"><Menu /></Button>
        <DialogContent title="Menu" side="right" className="left-0 right-auto max-w-[280px] border-r">
          <div className="p-3"><div className="mb-3 px-1"><BrandLockup /></div><NavList permissions={ctx.permissions} onNavigate={() => setMobileOpen(false)} /></div>
        </DialogContent>
      </Dialog>

      <CommandSearch permissions={ctx.permissions} />
      <div className="ml-auto flex items-center gap-1 sm:gap-1.5">
        <UnitSelect units={ctx.units} unitId={ctx.unitId} locked={ctx.unitLocked} />
        {USES_PERIOD.test(pathname) && <PeriodSelect />}
        <QuickCreate permissions={ctx.permissions} />
        {can(ctx.permissions, "ia") && (
          <Button variant="ghost" size="icon" onClick={() => setAiOpen(true)} aria-label="Inteligência Bambolê" title="Inteligência Bambolê">
            <Sparkles className="text-mustard" />
          </Button>
        )}
        <NotificationsBell initialUnread={ctx.unreadNotifications} />
        <UserMenu ctx={ctx} />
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
