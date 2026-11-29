import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { OnboardingForm } from "./onboarding-form";

export const metadata: Metadata = { title: "Configuração inicial" };

export default async function OnboardingPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { count } = await supabase.from("memberships").select("id", { count: "exact", head: true }).eq("user_id", user.id).eq("active", true);
  if ((count ?? 0) > 0) redirect("/");
  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <OnboardingForm />
    </main>
  );
}
