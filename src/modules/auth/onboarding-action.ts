"use server";
import { z } from "zod";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { fromDbError, fromZod, type ActionResult } from "@/lib/actions";
import { ORG_COOKIE } from "@/lib/session";

export async function createOrganization(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = z.object({
    name: z.string().trim().min(2, "Informe o nome da empresa.").max(120),
    unit_name: z.string().trim().min(2, "Informe o nome da unidade.").max(120),
    unit_address: z.string().trim().max(240).optional(),
    seed_brands: z.string().optional(),
  }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return fromZod(parsed.error);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_organization", {
    p_name: parsed.data.name, p_unit_name: parsed.data.unit_name,
    p_unit_address: parsed.data.unit_address || null, p_seed_brands: parsed.data.seed_brands === "on",
  });
  if (error) return fromDbError(error);
  (await cookies()).set(ORG_COOKIE, String(data), { path: "/", httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 365 });
  redirect("/");
}
