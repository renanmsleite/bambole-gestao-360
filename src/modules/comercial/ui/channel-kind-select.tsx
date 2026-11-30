"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { NativeSelect } from "@/components/ui/input";
import { setChannelKind } from "@/modules/comercial/actions";
import { CHANNEL_KIND, type ChannelKind } from "@/lib/commercial/types";

export function ChannelKindSelect({ id, name, kind }: { id: string; name: string; kind: ChannelKind }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  return (
    <NativeSelect className="h-8 w-40" value={kind} disabled={busy} aria-label={`Tipo do canal ${name}`}
      onChange={async (e) => { setBusy(true); const r = await setChannelKind(id, e.target.value as ChannelKind); setBusy(false);
        if (r.ok) { toast.success(r.message); router.refresh(); } else toast.error(r.error); }}>
      {Object.entries(CHANNEL_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
    </NativeSelect>
  );
}
