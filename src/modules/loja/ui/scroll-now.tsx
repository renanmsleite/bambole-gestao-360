"use client";
import * as React from "react";

/** Tabela larga: abre já mostrando a coluna marcada com data-now (o mês atual). */
export function ScrollNow({ children }: { children: React.ReactNode }) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const box = ref.current, now = box?.querySelector<HTMLElement>("[data-now]");
    if (box && now) box.scrollLeft = now.offsetLeft + now.offsetWidth - box.clientWidth + 8;
  }, []);
  return <div ref={ref} className="relative overflow-x-auto rounded-lg border border-border">{children}</div>;
}
