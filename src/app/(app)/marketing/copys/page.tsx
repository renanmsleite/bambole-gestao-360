import type { Metadata } from "next";
import { StudioPage } from "@/modules/marketing/studio-page";

export const metadata: Metadata = { title: "Gerador de copys" };

export default function Page({ searchParams }: { searchParams: Promise<{ campanha?: string; peca?: string; tipo?: string }> }) {
  return <StudioPage kinds={["copy_instagram", "copy_trafego", "whatsapp", "grupo_vip", "carrossel", "descricao_produto", "briefing_arte"]} listTitle="Copys salvas" emptyText="Nenhuma copy salva ainda." searchParams={searchParams} />;
}
