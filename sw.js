// Solo para la cacerola: muestra el aviso de la mañana y abre el diario al tocarlo.
// No guarda páginas ni intercepta nada, así nadie queda con una versión vieja del sitio.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json(); } catch (err) { /* sin texto: va el de respaldo */ }
  // Siempre se muestra algo: si no, Safari quita el permiso.
  e.waitUntil(self.registration.showNotification(d.titulo || '¡Que se entere la gente!', {
    body: d.cuerpo || 'Ya salió el diario de Kairos.',
    icon: 'icons/cacerola-192.png',
    badge: 'icons/cacerola-badge.png',
    lang: 'es-CL',
    tag: `cacerola-${d.dia || 'hoy'}`,
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const diario = new URL('./#diario', self.registration.scope).href;
  e.waitUntil((async () => {
    const ventanas = await self.clients.matchAll({ type: 'window' });
    for (const v of ventanas) {
      try { await (await v.navigate(diario) || v).focus(); return; } catch (err) { /* se prueba la siguiente */ }
    }
    await self.clients.openWindow(diario);
  })());
});
