import type { Metadata } from "next";
import { EntriesPage } from "@/modules/financeiro/entries-page";
export const metadata: Metadata = { title: "Contas a pagar" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <EntriesPage kind="pagar" searchParams={await searchParams} />;
}
