"use client";
import * as React from "react";
import { ListPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { generateQueue } from "@/modules/crm/actions";
import { useCrmRun } from "@/modules/crm/ui/form";

export function GenerateQueueButton() {
  const run = useCrmRun();
  const [busy, setBusy] = React.useState(false);
  return <Button size="sm" loading={busy} onClick={async () => { setBusy(true); await run(generateQueue()); setBusy(false); }}><ListPlus />Gerar fila de hoje</Button>;
}
