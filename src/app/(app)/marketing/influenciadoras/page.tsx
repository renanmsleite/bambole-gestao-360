import { redirect } from "next/navigation";
// A aba das influencers saiu do Marketing Studio (v0.21.0)
export default async function Moved({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { id } = await searchParams;
  redirect(id ? `/influencers/cadastro?id=${encodeURIComponent(id)}` : "/influencers/cadastro");
}
