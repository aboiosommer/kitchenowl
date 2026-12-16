// This script runs only in the isolated synthetic prototype.
export function registerPushHandlers(worker) {
  worker.addEventListener('push', event => {
    let data;
    try {
      data = event.data?.json();
    } catch {
      return;
    }
    if (data?.version !== 1 || !/^[0-9a-f]{64}$/.test(data.id ?? '')) return;
    event.waitUntil(worker.registration.showNotification('منزل', {
      body: 'لديك تحديث جديد.',
      icon: new URL('manzil-192.png', worker.registration.scope).href,
      tag: 'manzil-' + data.id,
      renotify: false,
    }));
  });

  worker.addEventListener('notificationclick', event => {
    if (!/^manzil-[0-9a-f]{64}$/.test(event.notification.tag)) return;
    event.notification.close();
    event.waitUntil(worker.clients.openWindow(worker.registration.scope));
  });
}
