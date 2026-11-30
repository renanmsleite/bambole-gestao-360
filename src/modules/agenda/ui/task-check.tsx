"use client";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { setTaskStatus } from "@/modules/agenda/actions";

export function TaskCheck({ id }: { id: string }) {
  const router = useRouter();
  return <input type="checkbox" aria-label="Concluir" className="size-4" onChange={async (e) => { if (!e.target.checked) return; const r = await setTaskStatus(id, "concluida"); if (r.ok) { toast.success(r.message); router.refresh(); } else { e.target.checked = false; toast.error(r.error); } }} />;
}
