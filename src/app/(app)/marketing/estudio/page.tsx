import type { Metadata } from "next";
import { StudioPage } from "@/modules/marketing/studio-page";

export const metadata: Metadata = { title: "Estúdio criativo" };

export default function Page({ searchParams }: { searchParams: Promise<{ campanha?: string; peca?: string; tipo?: string }> }) {
  return <StudioPage kinds={["campanha_completa", "copy_instagram", "copy_trafego", "whatsapp", "grupo_vip", "carrossel", "descricao_produto", "briefing_arte", "roteiro_reels", "roteiro_influenciadora", "roteiro_institucional", "storyboard", "headline"]} listTitle="Todas as peças" emptyText="Gere a primeira peça com a IA ou escreva manualmente." searchParams={searchParams} />;
}
