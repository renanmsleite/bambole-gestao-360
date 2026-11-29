import type { Metadata } from "next";
import { EntriesPage } from "@/modules/financeiro/entries-page";
export const metadata: Metadata = { title: "Contas a receber" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <EntriesPage kind="receber" searchParams={await searchParams} />;
}
