"use client";
import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-20 text-center">
      <AlertCircle className="size-8 text-danger" />
      <p className="font-medium">Algo deu errado ao carregar esta página.</p>
      <p className="max-w-sm text-sm text-muted">O erro foi registrado. Tente novamente; se persistir, avise o administrador.</p>
      <Button variant="outline" onClick={reset}>Tentar novamente</Button>
    </div>
  );
}
