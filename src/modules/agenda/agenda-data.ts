import "server-only";
import { createClient } from "@/lib/supabase/server";
import { datesInRange } from "@/lib/marketing/calendar";

export type AgendaItem = { origem: string; tipo: string; id: string; titulo: string; dia: string; hora: string | null; detalhe: string | null; link: string; privado: boolean };

/** Agenda integrada: fontes do banco (com permissões) + datas comerciais do calendário do Marketing. */
export async function loadAgenda(orgId: string, from: string, to: string, onlyMine = false): Promise<AgendaItem[]> {
  const supabase = await createClient();
  const [{ data }, org] = await Promise.all([supabase.rpc("get_agenda", { p_org: orgId, p_from: from, p_to: to, p_only_mine: onlyMine }),
    supabase.from("organizations").select("store_anniversary").eq("id", orgId).single()]);
  const dates: AgendaItem[] = datesInRange(from, to, org.data?.store_anniversary).filter((d) => d.date >= from && d.date <= to)
    .map((d) => ({ origem: "data", tipo: "data_comemorativa", id: `data-${d.date}-${d.name}`, titulo: d.name, dia: d.date, hora: null, detalhe: d.note, link: "/marketing/calendario", privado: false }));
  return [...((data ?? []) as AgendaItem[]), ...dates].sort((a, b) => a.dia.localeCompare(b.dia) || (a.hora ?? "").localeCompare(b.hora ?? "") || a.titulo.localeCompare(b.titulo, "pt-BR"));
}
