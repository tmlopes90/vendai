// Service worker do VendAI: guarda o app para abrir e vender mesmo sem internet.
// Ao mudar arquivos do app, aumente a versão abaixo para os aparelhos baixarem a nova.
const CACHE = 'vendai-v13';
const ARQUIVOS = [
  '/', '/index.html', '/app.js', '/icones.js', '/estilo.css', '/loja', '/loja.js', '/loja.css', '/manifest.webmanifest',
  '/icones/icone-192.png', '/icones/icone-512.png', '/icones/favicon.png', '/img/vendai-logo.png', '/img/takdev-logo.png', '/img/vendai-logo-escuro.png', '/img/takdev-logo-escuro.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/')) {
    // fotos podem ficar em cache; o resto da API sempre vai à rede
    if (url.pathname.startsWith('/api/fotos/')) {
      e.respondWith(caches.open(CACHE + '-fotos').then(async (c) => {
        const hit = await c.match(e.request);
        if (hit) return hit;
        const r = await fetch(e.request);
        if (r.ok) c.put(e.request, r.clone());
        return r;
      }));
    }
    return;
  }
  // páginas e arquivos: tenta a rede primeiro (versão mais nova); sem internet, usa o cache
  const ehLoja = e.request.mode === 'navigate' && url.pathname !== '/' && !url.pathname.includes('.');
  e.respondWith(
    // 'no-cache' confere com o servidor (resposta 304 é leve), para não misturar arquivo novo com antigo
    fetch(e.request, { cache: 'no-cache' }).then((r) => {
      if (r.ok && !ehLoja) { const copia = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copia)); }
      return r;
    }).catch(async () => (await caches.match(e.request)) || (await caches.match(ehLoja ? '/loja' : '/')))
  );
});
