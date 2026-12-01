import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSimKind, normalizeInputs, SIMULATORS } from "@/lib/partners/simulators";
import { requirePartner } from "@/modules/socios/access";
import { DeleteButton, SimulatorEditor } from "@/modules/socios/ui/controls";

export const metadata: Metadata = { title: "Simulação" };

export default async function SimulationPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await requirePartner();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data } = await supabase.from("expansion_simulations").select("id, kind, title, inputs, notes").eq("org_id", s.org.id).eq("id", id).maybeSingle();
  if (!data || !isSimKind(data.kind)) notFound();
  return (
    <div className="grid gap-3">
      <div className="flex items-center justify-between gap-2"><p className="text-[13px]"><Link href="/socios/expansao" className="underline">Expansão</Link> › {SIMULATORS[data.kind].label}</p>
        <DeleteButton kind="simulation" id={data.id} what="a simulação" redirectTo="/socios/expansao" /></div>
      {data.notes && <p className="whitespace-pre-line text-[13px] text-muted">{data.notes}</p>}
      <SimulatorEditor id={data.id} kind={data.kind} title={data.title} initial={normalizeInputs(data.kind, data.inputs)} />
    </div>
  );
}
