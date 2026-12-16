// Service worker de Casita Hub: recibe avisos y abre la sección al tocarlos.
// Si la página no llega (servidor apagado: Tailscale responde 502, o no hay red), muestra «Casita no responde».
// No guarda nada en caché: ni páginas ni respuestas de /api/.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

const SIN_SERVIDOR = `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#111214"><title>Casita no responde</title>
<style>
:root{color-scheme:light dark;--bg:#f6f5f2;--ink:#1d1d1f;--ink3:#6b6b70;--card:#fff;--line:#e4e2dd;--accent:#3b6fd8}
@media(prefers-color-scheme:dark){:root{--bg:#111214;--ink:#f2f2f3;--ink3:#9a9aa1;--card:#1b1c1f;--line:#2a2b2f;--accent:#7aa2ff}}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--bg);color:var(--ink);font:16px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;padding:24px}
main{max-width:380px;width:100%;background:var(--card);border:1px solid var(--line);border-radius:22px;padding:28px 24px;text-align:center}
.icono{font-size:40px;line-height:1}h1{font-size:21px;margin:14px 0 6px}p{margin:0 0 10px;color:var(--ink3);font-size:14px}
button{margin-top:10px;width:100%;border:0;border-radius:14px;padding:13px;font:600 15px system-ui,sans-serif;background:var(--accent);color:#fff}
small{display:block;margin-top:12px;color:var(--ink3);font-size:12px}
</style></head><body><main>
<div class="icono" aria-hidden="true">🏠</div>
<h1>Casita no responde</h1>
<p>El servidor de la laptop está apagado o reiniciándose. Se vuelve a abrir solo en unos minutos.</p>
<p>Si sigue así, revisa que la laptop esté encendida y conectada.</p>
<button onclick="location.reload()">Reintentar</button>
<small role="status" id="estado">Probando de nuevo cada 15 segundos…</small>
</main><script>
setInterval(async()=>{try{const r=await fetch('/api/auth/state',{cache:'no-store'});if(r.ok)location.reload()}catch{}},15000);
</script></body></html>`;

const sinServidor = () => new Response(SIN_SERVIDOR, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });

self.addEventListener('fetch', event => {
    const req = event.request;
    if (req.mode !== 'navigate' || req.method !== 'GET') return;   // solo la página; /api/ y lo demás van directo a la red
    event.respondWith(fetch(req).then(res => [502, 503, 504].includes(res.status) ? sinServidor() : res, sinServidor));
});

self.addEventListener('push', event => {
    let data = {};
    try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data?.text() }; }
    const url = typeof data.url === 'string' && data.url.startsWith('/') && !data.url.startsWith('//') ? data.url : '/';   // «//otro.sitio» sería otro dominio
    event.waitUntil(self.registration.showNotification(data.title || 'Casita Hub', {
        body: data.body || '', tag: data.tag || undefined, icon: '/icon-192.png', badge: '/icon-192.png', data: { url },
    }));
});

self.addEventListener('notificationclick', event => {
    event.notification.close();
    const url = new URL(event.notification.data?.url || '/', self.location.origin).href;
    event.waitUntil((async () => {
        // un enlace de otra app (p. ej. Spotify) se abre aparte: no se lleva la ventana de Casita
        if (new URL(url).origin !== self.location.origin) return self.clients.openWindow(url);
        const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        for (const client of open) {
            if (new URL(client.url).origin === self.location.origin) { await client.focus(); return client.navigate(url); }
        }
        return self.clients.openWindow(url);
    })());
});
