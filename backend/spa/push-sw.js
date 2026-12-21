/* Push notifications for the Elhawy app. Loaded into the generated service worker. */
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'الحاوي';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-96.png',
      tag: data.tag,
      renotify: Boolean(data.renotify && data.tag),
      dir: 'rtl',
      lang: 'ar',
      vibrate: [120, 60, 120],
      data: { url: data.url || '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  let target = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin);
  if (target.origin !== self.location.origin) target = new URL('/', self.location.origin);
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const exact = windows.find((client) => client.url === target.href);
      if (exact) return exact.focus();
      const ours = windows.find((client) => new URL(client.url).origin === target.origin && 'navigate' in client);
      if (ours) return ours.navigate(target.href).then((client) => (client || ours).focus());
      return self.clients.openWindow(target.href);
    }),
  );
});
