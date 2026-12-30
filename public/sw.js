// Service worker da Bambolê 360.
// Regra de privacidade: NÃO guarda páginas nem dados da empresa no aparelho. Só guarda
// a tela "sem conexão", os ícones e os arquivos estáticos versionados do Next.js
// (/_next/static, que têm hash no nome e não contêm dados).
const VERSION = "v2";
const CACHE = `bambole-${VERSION}`;
const OFFLINE = "/offline.html";
const PRECACHE = [OFFLINE, "/icons/bambole-192.png", "/icons/bambole-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("bambole-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Navegação: sempre da rede; sem internet, mostra a tela "sem conexão".
  if (req.mode === "navigate") {
    event.respondWith(fetch(req).catch(() => caches.match(OFFLINE)));
    return;
  }

  // Estáticos versionados: cache primeiro (abre mais rápido).
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.open(CACHE).then(async (c) => {
        const hit = await c.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) c.put(req, res.clone());
        return res;
      }),
    );
  }
  // Todo o resto (páginas, ações, API, Supabase): direto da rede, sem cache.
});

// Avisos (boletos a vencer). O texto vem pronto do servidor e não fica guardado no aparelho.
self.addEventListener("push", (event) => {
  let m = {};
  try { m = event.data ? event.data.json() : {}; } catch { /* mensagem vazia */ }
  event.waitUntil(self.registration.showNotification(m.title || "Bambolê 360", {
    body: m.body || "Abra para ver as contas a pagar.", icon: "/icons/bambole-192.png", badge: "/icons/badge-96.png", tag: "contas", renotify: true, data: { url: m.url || "/" },
  }));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin);
  if (url.origin !== self.location.origin) return;
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (list) => {
    const open = list[0];
    if (!open) return self.clients.openWindow(url.href);
    await open.focus();
    return open.navigate(url.href).catch(() => self.clients.openWindow(url.href));
  }));
});
