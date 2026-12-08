/** Enregistre le service worker du même dossier ; sans effet si le navigateur ou le protocole ne le permet pas. */
export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return;
  if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return;
  navigator.serviceWorker.register('./sw.js').catch(() => {
    /* sans service worker, l'application fonctionne normalement, simplement sans mode hors ligne */
  });
}
