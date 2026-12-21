// Service worker do GLUP: só recebe as notificações push e mostra no celular.
// Não guarda nada em cache de propósito, pra o GLUP sempre abrir na versão mais nova.

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let dados = {};
  try {
    dados = event.data ? event.data.json() : {};
  } catch (e) {
    dados = { corpo: event.data ? event.data.text() : '' };
  }
  event.waitUntil(
    self.registration.showNotification(dados.titulo || 'GLUP', {
      body: dados.corpo || '',
      icon: '/glupbruna/icons/icone-192.png',
      badge: '/glupbruna/icons/icone-192.png',
      tag: dados.tag || undefined,
      data: { url: dados.url || '/glupbruna/' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const destino = new URL((event.notification.data && event.notification.data.url) || '/glupbruna/', self.location.origin);
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((janelas) => {
      for (const janela of janelas) {
        if (janela.url.includes('/glupbruna') && 'focus' in janela) {
          const aba = destino.searchParams.get('aba');
          if (aba) janela.postMessage({ aba });
          return janela.focus();
        }
      }
      return self.clients.openWindow(destino.href);
    })
  );
});
