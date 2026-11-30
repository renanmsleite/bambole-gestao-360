"use client";
import { toast } from "sonner";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";

export function CopyButton({ text, label = "Copiar texto" }: { text: string; label?: string }) {
  return <Button size="sm" variant="outline" onClick={async () => { try { await navigator.clipboard.writeText(text); toast.success("Texto copiado. Cole no grupo pelo WhatsApp."); } catch { toast.error("Não foi possível copiar."); } }}><Copy />{label}</Button>;
}
