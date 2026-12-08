// QueueLess Service Worker for Web Push Desktop Notifications

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      payload = { title: 'QueueLess Update', body: event.data.text() };
    }
  }

  const title = payload.title || 'QueueLess Update';
  const targetUrl = payload.url || (payload.tokenId ? `/token/${payload.tokenId}` : '/');

  const options = {
    body: payload.body || 'Check your live queue status on QueueLess.',
    icon: '/favicon.svg',
    badge: '/favicon.svg',
    tag: payload.tag || (payload.tokenId ? `queueless-${payload.tokenId}` : 'queueless-update'),
    renotify: Boolean(payload.renotify),
    requireInteraction: Boolean(payload.requireInteraction),
    data: {
      url: targetUrl,
      tokenId: payload.tokenId || null,
      type: payload.type || 'info',
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const rawUrl = event.notification?.data?.url || '/';
  const targetUrl = new URL(rawUrl, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((windowClients) => {
        for (const client of windowClients) {
          if (client.url === targetUrl && 'focus' in client) {
            return client.focus();
          }
        }
        for (const client of windowClients) {
          if (client.url.startsWith(self.location.origin) && 'focus' in client) {
            if ('navigate' in client) {
              return client.navigate(targetUrl).then((navigatedClient) => {
                return navigatedClient ? navigatedClient.focus() : client.focus();
              });
            }
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});
