"use client";
import * as React from "react";
import { BellRing } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useInstallApp } from "@/components/pwa/pwa";
import { disableAlerts, enableAlerts, getPushKey, sendTestAlert } from "../alerts-actions";

type State = "loading" | "unsupported" | "install" | "blocked" | "off" | "on";
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

async function detect(): Promise<State> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return isIOS() ? "install" : "unsupported";
  if (Notification.permission === "denied") return "blocked";
  const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  return sub && Notification.permission === "granted" ? "on" : "off";
}

/** Convite para receber os boletos no celular. Depois de ativado vira uma linha discreta. */
export function BillAlerts() {
  const [state, setState] = React.useState<State>("loading"), [busy, setBusy] = React.useState(false);
  const app = useInstallApp();
  React.useEffect(() => { let live = true; detect().then((s) => live && setState(s), () => live && setState("unsupported")); return () => { live = false; }; }, []);

  const run = async (f: () => Promise<void>) => { setBusy(true); try { await f(); } catch { toast.error("Não foi possível concluir. Tente novamente."); } finally { setBusy(false); } };
  const enable = () => run(async () => {
    // A permissão vem primeiro: o iPhone só aceita o pedido logo depois do toque
    if ((await Notification.requestPermission()) !== "granted") { setState(await detect()); return void toast.error("O celular não liberou os avisos."); }
    const k = await getPushKey();
    if (!k.ok) return void toast.error(k.error);
    const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    await navigator.serviceWorker.ready;
    await (await reg.pushManager.getSubscription())?.unsubscribe();
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: k.key }), j = sub.toJSON();
    const r = await enableAlerts({ endpoint: sub.endpoint, p256dh: j.keys?.p256dh, auth: j.keys?.auth });
    if (!r.ok) { await disableAlerts(sub.endpoint); await sub.unsubscribe(); return void toast.error(r.error); }
    setState("on"); toast.success("Avisos ativados. Um teste acabou de ser enviado.");
  });
  const disable = () => run(async () => {
    const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
    if (sub) { const r = await disableAlerts(sub.endpoint); if (!r.ok) return void toast.error(r.error); await sub.unsubscribe(); }
    setState("off"); toast.success("Avisos desativados neste aparelho.");
  });
  const test = () => run(async () => { const r = await sendTestAlert(); if (r.ok) toast.success("Aviso de teste enviado."); else toast.error(r.error); });

  if (state === "loading" || state === "unsupported") return null;
  if (state === "on") return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted"><span className="inline-flex items-center gap-1.5"><BellRing className="size-3.5 text-success" aria-hidden />Avisos de contas ativos neste aparelho</span>
      <button className="underline" disabled={busy} onClick={test}>Testar</button><button className="underline" disabled={busy} onClick={disable}>Desativar</button></p>);
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-mustard/50 bg-accent/30 px-4 py-3">
      <BellRing className="size-5 shrink-0 text-primary" aria-hidden />
      <div className="min-w-0 flex-1 basis-56"><p className="text-sm font-medium">Receba os boletos no celular</p>
        <p className="text-[13px] text-muted">{state === "blocked" ? "Os avisos estão bloqueados. Libere as notificações da Bambolê nos ajustes do aparelho e volte aqui."
          : state === "install" ? "No iPhone, primeiro coloque o app na tela de início e abra por lá. Depois este botão ativa os avisos."
          : "Todo dia de manhã: o que venceu, o que vence hoje e nos próximos 3 dias."}</p></div>
      {state === "off" && <Button size="sm" disabled={busy} onClick={enable}>{busy ? "Ativando…" : "Ativar avisos"}</Button>}
      {state === "install" && app.canInstall && <Button size="sm" onClick={app.install}>Ver como</Button>}
      {app.help}
    </div>
  );
}
