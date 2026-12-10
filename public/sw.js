// Kingdra no longer uses a service worker (the app is always online).
// Browsers that installed the old cache-first worker re-check this file and
// pick up this version, which clears its caches and unregisters itself.
const worker = /** @type {ServiceWorkerGlobalScope} */ (/** @type {unknown} */ (self));

worker.addEventListener('install', () => worker.skipWaiting());
worker.addEventListener('activate', (event) => {
	event.waitUntil(
		(async () => {
			for (const key of await caches.keys()) await caches.delete(key);
			await worker.registration.unregister();
			for (const client of await worker.clients.matchAll({ type: 'window' })) client.navigate(client.url);
		})()
	);
});
