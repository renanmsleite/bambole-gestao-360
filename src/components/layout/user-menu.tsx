"use client";
import Link from "next/link";
import { useTheme } from "next-themes";
import { useTransition } from "react";
import { Check, Download, LogOut, Monitor, Moon, Settings, Sun, Building2 } from "lucide-react";
import { useInstallApp } from "@/components/pwa/pwa";
import * as Avatar from "@radix-ui/react-avatar";
import { Dropdown, DropdownContent, DropdownItem, DropdownLabel, DropdownSeparator, DropdownTrigger } from "@/components/ui/dropdown";
import { signOut } from "@/modules/auth/actions";
import { setCurrentOrg } from "@/modules/shell/actions";
import { ROLE_LABELS, can } from "@/lib/permissions";
import { cn, initials } from "@/lib/utils";
import type { ShellContext } from "./types";

export function UserMenu({ ctx, full }: { ctx: ShellContext; full?: boolean }) {
  const { theme, setTheme } = useTheme();
  const [, start] = useTransition();
  const app = useInstallApp();
  return (<>
    {app.help}
    <Dropdown>
      <DropdownTrigger className={cn("outline-none focus-visible:ring-2 focus-visible:ring-ring", full ? "flex min-w-0 flex-1 items-center gap-2.5 rounded-md p-1 text-left hover:bg-surface-2" : "rounded-full")} aria-label="Perfil do usuário">
        <Avatar.Root className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-cream text-[12px] font-semibold text-accent-foreground">
          {ctx.user.avatarUrl && <Avatar.Image src={ctx.user.avatarUrl} alt="" className="size-full object-cover" />}
          <Avatar.Fallback>{initials(ctx.user.name)}</Avatar.Fallback>
        </Avatar.Root>
        {full && <span className="min-w-0 leading-snug"><b className="block truncate text-[13px]">{ctx.user.name}</b><span className="block truncate text-[12px] text-muted">{ROLE_LABELS[ctx.role]}</span></span>}
      </DropdownTrigger>
      <DropdownContent className="w-64">
        <div className="px-2.5 py-2">
          <p className="truncate text-sm font-medium">{ctx.user.name}</p>
          <p className="truncate text-[12px] text-muted">{ctx.user.email}</p>
          <p className="mt-1 text-[11px] text-subtle">{ROLE_LABELS[ctx.role]} · {ctx.org.name}</p>
        </div>
        {ctx.orgs.length > 1 && (<>
          <DropdownSeparator />
          <DropdownLabel>Empresas</DropdownLabel>
          {ctx.orgs.map((o) => (
            <DropdownItem key={o.id} onSelect={() => start(() => setCurrentOrg(o.id))}>
              <Building2 />{o.name}{o.id === ctx.org.id && <Check className="ml-auto" />}
            </DropdownItem>
          ))}
        </>)}
        <DropdownSeparator />
        <DropdownLabel>Tema</DropdownLabel>
        {([["light", "Claro", Sun], ["dark", "Escuro", Moon], ["system", "Automático", Monitor]] as const).map(([v, l, I]) => (
          <DropdownItem key={v} onSelect={(e) => { e.preventDefault(); setTheme(v); }}>
            <I />{l}{theme === v && <Check className="ml-auto" />}
          </DropdownItem>
        ))}
        <DropdownSeparator />
        {app.canInstall && <DropdownItem onSelect={() => void app.install()}><Download />Instalar app</DropdownItem>}
        {can(ctx.permissions, "configuracoes") && (
          <DropdownItem asChild><Link href="/configuracoes"><Settings />Configurações</Link></DropdownItem>
        )}
        <DropdownItem onSelect={() => start(() => signOut())}><LogOut />Sair</DropdownItem>
      </DropdownContent>
    </Dropdown>
  </>);
}
