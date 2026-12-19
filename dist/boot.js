// Only the hosted application needs a service worker. Local HTML is self-contained.
if ('serviceWorker' in navigator && window.isSecureContext) {
 window.addEventListener('load', async () => {
  try {
   const registration = await navigator.serviceWorker.register('./sw.js', {updateViaCache: 'none'});
   const notify = () => toast('Update ready. Close all Luma tabs, then reopen to update.', 6500);
   if (registration.waiting && navigator.serviceWorker.controller) notify();
   registration.addEventListener('updatefound', () => {
    const worker = registration.installing;
    worker?.addEventListener('statechange', () => {
     if (worker.state === 'installed' && navigator.serviceWorker.controller) notify();
    });
   });
  } catch {
   toast('Offline installation is unavailable. Keep this tab open or use Luma.html.', 5000);
  }
 });
}
