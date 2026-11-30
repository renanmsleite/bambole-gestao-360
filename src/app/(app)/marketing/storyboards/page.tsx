import type { Metadata } from "next";
import { StudioPage } from "@/modules/marketing/studio-page";

export const metadata: Metadata = { title: "Storyboards" };

export default function Page({ searchParams }: { searchParams: Promise<{ campanha?: string; peca?: string; tipo?: string }> }) {
  return <StudioPage kinds={["storyboard"]} listTitle="Storyboards salvos" emptyText="Nenhum storyboard salvo ainda." searchParams={searchParams} />;
}
