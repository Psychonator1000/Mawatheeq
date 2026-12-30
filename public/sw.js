// The alerts of a phone while the app is closed (lib/phone-alerts.ts): shows what the office's server sent, and opens its
// page when pressed. It keeps nothing and answers for no request: every file still comes from the site itself.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let m = {};
  try { m = e.data.json(); } catch { /* Shown without words rather than not at all: a phone stops an app that stays silent. */ }
  e.waitUntil(self.registration.showNotification(String(m.title || 'مواثيق'), { body: String(m.body || ''), tag: String(m.tag || 'mawatheeq'), lang: 'ar', dir: 'rtl', icon: 'app-icon-192.png', badge: 'app-badge.png', data: { view: String(m.view || 'daily') } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const view = /^[a-z]+$/.test(e.notification.data?.view || '') ? e.notification.data.view : 'daily';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async open => {
    const page = open.find(c => c.url.startsWith(self.registration.scope));
    if (page) { await page.focus().catch(() => undefined); page.postMessage({ alert: view }); return; }
    await self.clients.openWindow(self.registration.scope + '?alert=' + view + '#' + view);
  }));
});
