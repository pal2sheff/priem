// Анкета первичного приёма: работа как приложение. Сначала сеть (всегда свежая версия),
// при отсутствии связи — последняя сохранённая копия страниц. Ответы и запросы к базе не кешируются.
const CACHE = "priem-v2";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k); // старые копии не нужны
  await self.clients.claim();
})()));
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith((async () => {
    try {
      // no-cache: каждый раз сверяемся с сайтом, а не берём файл из кеша браузера (до 10 минут после публикации)
      const res = await fetch(req, { cache: "no-cache" });
      if (res.ok) { const c = await caches.open(CACHE); c.put(req, res.clone()); }
      return res;
    } catch {
      const hit = await caches.match(req, { ignoreSearch: true });
      if (hit) return hit;
      throw new Error("offline");
    }
  })());
});
