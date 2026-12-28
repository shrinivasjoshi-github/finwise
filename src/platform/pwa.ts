/**
 * Installable web app: the service worker keeps Finwise working offline and tells us when a
 * newer version has been published (the app then shows "New version ready — Reload").
 */

let waiting: ServiceWorker | null = null;
let notify: (() => void) | null = null;

export function onUpdateReady(fn: () => void) {
  notify = fn;
  if (waiting) fn();
}

function found(w: ServiceWorker | null) {
  if (!w || !navigator.serviceWorker.controller) return; // first install: nothing to replace
  waiting = w;
  notify?.();
}

export async function registerServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
    found(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => w.state === 'installed' && found(w));
    });
    const check = () => void reg.update().catch(() => {});
    setInterval(check, 60 * 60 * 1000);
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check());
    // On a first visit the new worker takes control of a page that had none. That is not an update,
    // and reloading then would throw away whatever the user just clicked or typed.
    let controlled = !!navigator.serviceWorker.controller;
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!controlled) {
        controlled = true;
        return;
      }
      if (reloading) return;
      reloading = true;
      location.reload();
    });
  } catch {
    /* offline support is a bonus; the app still works without it */
  }
}

/** Switch to the new version (the page reloads). */
export function applyUpdate() {
  if (waiting) waiting.postMessage('skip-waiting');
  else location.reload();
}
