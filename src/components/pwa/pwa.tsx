"use client";
import * as React from "react";
import { Share, SquarePlus } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";

// ---------------------------------------------------------------------------
// App instalável (PWA). Registra o service worker em produção e guarda o convite
// de instalação do navegador (Chrome/Edge/Android) para o botão "Instalar app".
// iPhone/iPad não têm convite automático: mostramos o passo a passo do Safari.
// ---------------------------------------------------------------------------

interface InstallPromptEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> }

let deferred: InstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => { listeners.add(l); return () => listeners.delete(l); };

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e as InstallPromptEvent; emit(); });
  window.addEventListener("appinstalled", () => { deferred = null; installed = true; emit(); });
}

function isStandalone() {
  if (typeof window === "undefined") return false;
  return installed || window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}
function isIOS() {
  if (typeof navigator === "undefined") return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

type Mode = "hidden" | "prompt" | "ios";
const getMode = (): Mode => (isStandalone() ? "hidden" : deferred ? "prompt" : isIOS() ? "ios" : "hidden");

export function PwaRegister() {
  React.useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
  }, []);
  return null;
}

/** Estado do botão "Instalar app": oculto quando já instalado ou quando o navegador não permite. */
export function useInstallApp() {
  const mode = React.useSyncExternalStore(subscribe, getMode, () => "hidden" as Mode);
  const [iosHelp, setIosHelp] = React.useState(false);
  const install = React.useCallback(async () => {
    if (deferred) {
      const ev = deferred; deferred = null; emit();
      await ev.prompt();
      await ev.userChoice.catch(() => undefined);
    } else if (isIOS()) setIosHelp(true);
  }, []);
  const help = (
    <Dialog open={iosHelp} onOpenChange={setIosHelp}>
      {iosHelp && (
        <DialogContent title="Instalar no iPhone ou iPad" description="Leva 10 segundos e só precisa ser feito uma vez.">
          <ol className="grid gap-3 p-5 text-sm">
            <li className="flex gap-3"><span className="font-semibold tabular">1.</span><span>Abra este endereço no <strong>Safari</strong> (no Chrome do iPhone a opção não aparece).</span></li>
            <li className="flex gap-3"><span className="font-semibold tabular">2.</span><span className="flex flex-wrap items-center gap-1">Toque em <Share className="size-4" aria-label="Compartilhar" /> <strong>Compartilhar</strong>, na barra de baixo.</span></li>
            <li className="flex gap-3"><span className="font-semibold tabular">3.</span><span className="flex flex-wrap items-center gap-1">Role e toque em <SquarePlus className="size-4" aria-hidden /> <strong>Adicionar à Tela de Início</strong> → <strong>Adicionar</strong>.</span></li>
            <li className="text-[13px] text-muted">O ícone da Bambolê aparece na tela inicial e abre em tela cheia, como um app.</li>
          </ol>
        </DialogContent>
      )}
    </Dialog>
  );
  return { canInstall: mode !== "hidden", install, help };
}
