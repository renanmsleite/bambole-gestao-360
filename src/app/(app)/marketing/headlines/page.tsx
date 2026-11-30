import type { Metadata } from "next";
import { StudioPage } from "@/modules/marketing/studio-page";

export const metadata: Metadata = { title: "Banco de headlines" };

export default function Page({ searchParams }: { searchParams: Promise<{ campanha?: string; peca?: string; tipo?: string }> }) {
  return <StudioPage kinds={["headline"]} listTitle="Banco de headlines" emptyText="Gere headlines e favorite as melhores. Abra uma peça para exportar PNG com fundo transparente." searchParams={searchParams} />;
}
