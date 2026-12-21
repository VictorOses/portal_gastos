// Service worker mínimo: só recebe Web Push e abre o app ao tocar na notificação.
// Sem cache de assets, sem interceptar fetch e sem modo offline.

self.addEventListener('push', (event) => {
  let dados = {};
  try {
    dados = event.data ? event.data.json() : {};
  } catch {
    // Payload que não é JSON: ainda assim mostra um aviso genérico (o navegador exige que toda push apareça)
  }

  event.waitUntil(
    self.registration.showNotification(dados.title || 'Portal de Gastos', {
      body: dados.body || '',
      icon: '/icon-192.png',
      badge: '/icon-192.png',
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  event.waitUntil((async () => {
    const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const janela = janelas.find((c) => 'focus' in c);
    if (janela) {
      janela.postMessage({ type: 'abrir-compras' });
      return janela.focus();
    }
    return self.clients.openWindow('/?compras=1');
  })());
});
