// Chargé par le service worker généré (voir vite.config.ts) : affiche les notifications push
// et ouvre l'appli au bon endroit quand on touche l'une d'elles. Tout part de l'adresse du service worker, car
// l'appli peut vivre dans un sous-dossier.

const inApp = (path) => new URL(path.replace(/^\//, ''), self.registration.scope).href

self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : {}
  event.waitUntil(
    self.registration.showNotification(data.title || 'FAP', {
      body: data.body,
      icon: inApp('pwa-192x192.png'),
      badge: inApp('pwa-64x64.png'),
      data: { url: data.url || '/' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = inApp(event.notification.data?.url || '/')
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windows) => {
      // Sur github.io, l'origine est partagée avec d'autres sites : on ne reprend qu'une fenêtre de l'appli.
      const open = windows.find((w) => w.url.startsWith(self.registration.scope))
      if (!open) return self.clients.openWindow(url)
      try {
        await open.navigate(url)
        return await open.focus()
      } catch {
        // Une page pas encore prise en charge par ce service worker refuse d'être déplacée.
        return self.clients.openWindow(url)
      }
    }),
  )
})
