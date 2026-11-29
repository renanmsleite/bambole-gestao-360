"use client";
import * as React from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getNotifications, markAllNotificationsRead, markNotificationRead, type NotificationItem } from "@/modules/shell/actions";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export function NotificationsBell({ initialUnread }: { initialUnread: number }) {
  const [items, setItems] = React.useState<NotificationItem[] | null>(null);
  const [unread, setUnread] = React.useState(initialUnread);
  const [error, setError] = React.useState(false);

  const load = async () => {
    setError(false);
    try {
      const data = await getNotifications();
      setItems(data);
      setUnread(data.filter((n) => !n.read_at).length);
    } catch { setError(true); }
  };

  return (
    <Popover onOpenChange={(o) => o && load()}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={`Notificações${unread ? ` (${unread} não lidas)` : ""}`}>
          <Bell />
          {unread > 0 && <span className="absolute right-1.5 top-1.5 flex size-4 items-center justify-center rounded-full bg-danger text-[9px] font-semibold text-white">{unread > 9 ? "9+" : unread}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[22rem]">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <p className="text-sm font-semibold">Notificações</p>
          {unread > 0 && (
            <button className="text-[12px] text-muted hover:text-foreground"
              onClick={async () => { await markAllNotificationsRead(); await load(); }}>Marcar todas como lidas</button>
          )}
        </div>
        <div className="max-h-96 overflow-y-auto">
          {error && <p className="px-4 py-6 text-center text-[13px] text-danger">Não foi possível carregar. <button className="underline" onClick={load}>Tentar novamente</button></p>}
          {!error && items === null && <div className="space-y-2 p-4"><Skeleton className="h-10" /><Skeleton className="h-10" /></div>}
          {!error && items?.length === 0 && <p className="px-4 py-8 text-center text-[13px] text-muted">Nenhuma notificação por aqui.</p>}
          {items?.map((n) => (
            <Link key={n.id} href={n.link ?? "#"}
              onClick={() => { if (!n.read_at) { void markNotificationRead(n.id); setUnread((u) => Math.max(0, u - 1)); } }}
              className={cn("block border-b border-border px-4 py-3 last:border-0 hover:bg-surface-2", !n.read_at && "bg-accent/25")}>
              <p className="text-sm font-medium">{n.title}</p>
              {n.body && <p className="mt-0.5 line-clamp-2 text-[13px] text-muted">{n.body}</p>}
              <p className="mt-1 text-[11px] text-subtle">{formatDateTime(n.created_at)}</p>
            </Link>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
