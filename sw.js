// Guarda a última versão do app para abrir sem internet. Sempre tenta a rede primeiro.
const C = 'app-v2';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url);
  const nosso = u.origin === location.origin, lib = u.hostname === 'www.gstatic.com' || u.hostname.startsWith('fonts.');
  if (!nosso && !lib) return;
  // arquivos do app: sempre confere com o servidor, para index, app.js e app.css nunca ficarem de versões diferentes
  e.respondWith((nosso ? fetch(r.url, { cache: 'no-cache', credentials: 'same-origin' }) : fetch(r)).then(resp => { if (resp.ok || resp.type === 'opaque') { const c = resp.clone(); caches.open(C).then(k => k.put(r, c)); } return resp; }).catch(() => caches.match(r, { ignoreSearch: nosso }).then(m => m || Response.error())));
});
