// Guarda a última versão do app para abrir sem internet. Sempre tenta a rede primeiro.
const C = 'app-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url);
  const nosso = u.origin === location.origin, lib = u.hostname === 'www.gstatic.com' || u.hostname.startsWith('fonts.');
  if (!nosso && !lib) return;
  e.respondWith(fetch(r).then(resp => { if (resp.ok || resp.type === 'opaque') { const c = resp.clone(); caches.open(C).then(k => k.put(r, c)); } return resp; }).catch(() => caches.match(r, { ignoreSearch: nosso }).then(m => m || Response.error())));
});
