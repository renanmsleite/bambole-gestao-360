import type { Metadata } from "next";
import { StudioPage } from "@/modules/marketing/studio-page";

export const metadata: Metadata = { title: "Gerador de roteiros" };

export default function Page({ searchParams }: { searchParams: Promise<{ campanha?: string; peca?: string; tipo?: string }> }) {
  return <StudioPage kinds={["roteiro_reels", "roteiro_influenciadora", "roteiro_institucional"]} listTitle="Roteiros salvos" emptyText="Nenhum roteiro salvo ainda." searchParams={searchParams} />;
}
