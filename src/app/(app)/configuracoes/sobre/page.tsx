import type { Metadata } from "next";
import { MODULES } from "@/lib/modules";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Sobre e roadmap" };

const PHASES: Record<number, string> = {
  1: "Fundação: arquitetura, banco, autenticação, permissões, Central, configurações",
  2: "Financeiro completo, Comercial e Agenda",
  3: "Estoque, Compras e Fornecedores, Clientes e CRM",
  4: "Marketing Studio e WhatsApp",
  5: "E-commerce, Equipe, Biblioteca, Espaço dos Sócios e Relatórios",
};

export default function AboutPage() {
  const byPhase = [1, 2, 3, 4, 5].map((p) => ({ p, mods: MODULES.filter((m) => m.phase === p) }));
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="space-y-3">
        {byPhase.map(({ p, mods }) => (
          <Card key={p}>
            <CardHeader><div><CardTitle>Fase {p}</CardTitle><CardDescription>{PHASES[p]}</CardDescription></div></CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              {mods.map((m) => (
                <Badge key={m.slug} variant={m.status === "ativo" ? "success" : m.status === "parcial" ? "accent" : "outline"}>
                  {m.label} · {m.status === "ativo" ? "ativo" : m.status === "parcial" ? "parcial" : "planejado"}
                </Badge>
              ))}
            </CardContent>
          </Card>
        ))}
      </div>
      <Card className="h-fit">
        <CardHeader><div><CardTitle>Bambolê - Gestão 360°</CardTitle><CardDescription>Toda a Bambolê. Em um só lugar.</CardDescription></div></CardHeader>
        <CardContent className="space-y-1.5 text-sm text-muted">
          <p>Versão 0.18.0 · Importação do histórico financeiro</p>
          <p>Next.js · TypeScript · Supabase (PostgreSQL, Auth, Storage, RLS) · Claude API</p>
          <p>Dados em BRL, datas DD/MM/AAAA, fuso America/Sao_Paulo.</p>
        </CardContent>
      </Card>
    </div>
  );
}
