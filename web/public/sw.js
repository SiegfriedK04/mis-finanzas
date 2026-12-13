// Service worker de Casita Hub: solo recibe avisos y abre la sección al tocarlos. No guarda nada en caché.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('push', event => {
    let data = {};
    try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data?.text() }; }
    const url = typeof data.url === 'string' && data.url.startsWith('/') ? data.url : '/';
    event.waitUntil(self.registration.showNotification(data.title || 'Casita Hub', {
        body: data.body || '', tag: data.tag || undefined, icon: '/icon-192.png', badge: '/icon-192.png', data: { url },
    }));
});

self.addEventListener('notificationclick', event => {
    event.notification.close();
    const url = new URL(event.notification.data?.url || '/', self.location.origin).href;
    event.waitUntil((async () => {
        const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        for (const client of open) {
            if (new URL(client.url).origin === self.location.origin) { await client.focus(); return client.navigate(url); }
        }
        return self.clients.openWindow(url);
    })());
});
