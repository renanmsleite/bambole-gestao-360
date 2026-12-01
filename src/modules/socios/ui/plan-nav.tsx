"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export function PlanNav({ items }: { items: readonly (readonly [string, string])[] }) {
  const path = usePathname();
  return <div className="mb-3 flex flex-wrap gap-1.5">{items.map(([href, label]) => <Link key={href} href={href}
    className={cn("rounded-full border px-3 py-1 text-[12px]", path === href ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-surface-2")}>{label}</Link>)}</div>;
}
