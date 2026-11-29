"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import * as Tooltip from "@radix-ui/react-tooltip";
import { MODULES, type AppModule } from "@/lib/modules";
import { can, type PermissionMap } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { BrandLockup } from "./brand";

export function visibleModules(permissions: PermissionMap) {
  return MODULES.filter((m) => can(permissions, m.permission, "view"));
}

function isActive(pathname: string, m: AppModule) {
  return m.href === "/" ? pathname === "/" : pathname === m.href || pathname.startsWith(m.href + "/");
}

export function NavList({ permissions, collapsed, onNavigate }: { permissions: PermissionMap; collapsed?: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Menu principal" className="flex flex-col gap-0.5">
      {visibleModules(permissions).map((m) => {
        const active = isActive(pathname, m);
        const link = (
          <Link key={m.slug} href={m.href} onClick={onNavigate} aria-current={active ? "page" : undefined}
            className={cn(
              "group flex h-9 items-center gap-2.5 rounded-md px-2.5 text-[13.5px] transition-colors",
              active ? "bg-surface-2 font-medium text-foreground" : "text-muted hover:bg-surface-2/70 hover:text-foreground",
              collapsed && "justify-center px-0",
            )}>
            <m.icon className={cn("size-[17px] shrink-0", active ? "text-primary" : "text-subtle group-hover:text-muted")} aria-hidden />
            {!collapsed && <span className="truncate">{m.label}</span>}
            {!collapsed && m.status === "planejado" && <span className="ml-auto size-1.5 rounded-full bg-border-strong" title="Em breve" />}
          </Link>
        );
        if (!collapsed) return link;
        return (
          <Tooltip.Root key={m.slug}>
            <Tooltip.Trigger asChild>{link}</Tooltip.Trigger>
            <Tooltip.Portal>
              <Tooltip.Content side="right" sideOffset={8} className="z-50 rounded-md bg-foreground px-2 py-1 text-xs text-background">{m.label}</Tooltip.Content>
            </Tooltip.Portal>
          </Tooltip.Root>
        );
      })}
    </nav>
  );
}

export function Sidebar({ permissions, collapsed, onToggle }: { permissions: PermissionMap; collapsed: boolean; onToggle: () => void }) {
  return (
    <aside className={cn("sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-border bg-surface transition-[width] duration-200 lg:flex",
      collapsed ? "w-[68px]" : "w-64")}>
      <div className={cn("flex h-14 items-center border-b border-border", collapsed ? "justify-center" : "justify-between px-4")}>
        <Link href="/" aria-label="Central de Comando"><BrandLockup collapsed={collapsed} /></Link>
        {!collapsed && (
          <button onClick={onToggle} className="rounded-md p-1.5 text-subtle hover:bg-surface-2 hover:text-foreground" aria-label="Recolher menu">
            <PanelLeftClose className="size-4" />
          </button>
        )}
      </div>
      <div className={cn("flex-1 overflow-y-auto py-3", collapsed ? "px-2.5" : "px-3")}>
        <NavList permissions={permissions} collapsed={collapsed} />
      </div>
      <div className={cn("border-t border-border p-3", collapsed && "flex justify-center")}>
        {collapsed ? (
          <button onClick={onToggle} className="rounded-md p-1.5 text-subtle hover:bg-surface-2 hover:text-foreground" aria-label="Expandir menu">
            <PanelLeftOpen className="size-4" />
          </button>
        ) : (
          <p className="px-1 text-[11px] leading-snug text-subtle">Toda a Bambolê.<br />Em um só lugar.</p>
        )}
      </div>
    </aside>
  );
}
