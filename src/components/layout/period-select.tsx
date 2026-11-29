"use client";
import * as React from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { CalendarRange } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PERIOD_PRESETS, resolvePeriod } from "@/lib/period";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

export function PeriodSelect() {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [open, setOpen] = React.useState(false);
  const period = resolvePeriod({ periodo: sp.get("periodo"), de: sp.get("de"), ate: sp.get("ate") });
  const [from, setFrom] = React.useState(period.from);
  const [to, setTo] = React.useState(period.to);

  const apply = (preset: string, de?: string, ate?: string) => {
    const params = new URLSearchParams(sp.toString());
    params.set("periodo", preset);
    if (preset === "personalizado" && de && ate) { params.set("de", de); params.set("ate", ate); }
    else { params.delete("de"); params.delete("ate"); }
    router.push(`${pathname}?${params.toString()}`);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="h-9" aria-label="Selecionar período">
          <CalendarRange className="text-muted" />
          <span className="hidden md:inline">{period.preset === "personalizado" ? `${formatDate(period.from)} – ${formatDate(period.to)}` : period.label}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-2">
        <div className="grid gap-0.5">
          {PERIOD_PRESETS.filter((p) => p.value !== "personalizado").map((p) => (
            <button key={p.value} onClick={() => apply(p.value)}
              className={cn("rounded-md px-2.5 py-1.5 text-left text-sm hover:bg-surface-2", period.preset === p.value && "bg-surface-2 font-medium")}>
              {p.label}
            </button>
          ))}
        </div>
        <div className="mt-2 border-t border-border p-2">
          <p className="mb-2 text-[12px] font-medium text-muted">Personalizado</p>
          <div className="grid grid-cols-2 gap-2">
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Data inicial" />
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Data final" />
          </div>
          <Button size="sm" className="mt-2 w-full" disabled={!from || !to || from > to} onClick={() => apply("personalizado", from, to)}>Aplicar</Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
