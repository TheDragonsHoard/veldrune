/*
  Veldrune's service worker: lets the app open with no signal.

  It keeps the app's own files on the phone, nothing else:
  - Pages (navigations): network first, so a new deploy shows straight away;
    with no signal, the saved copy of index.html opens the app.
  - Built files in /assets/ (their names change with every build): saved the first
    time they load, then served from the phone. Pages download in the background
    after the first one (App.tsx), so one visit online is enough to open any page offline.
  - Icons, the logo and the app's own fonts: served from the phone, and the fonts
    are saved the first time they load.
  Database requests go to Supabase, another site, and are never touched here.
  The data itself is kept by lib/offlineCache.ts.

  It also shows phone notifications (push_phase34.sql, send-push): each push
  carries a title, text and the page to open, encrypted for this browser.

  Registered by main.tsx in production builds only. Bump VERSION to drop old caches.
*/

const VERSION = 'v2';
const SHELL = `veldrune-shell-${VERSION}`;
const ASSETS = `veldrune-assets-${VERSION}`;
const STATIC = `veldrune-static-${VERSION}`;
const KEEP = [SHELL, ASSETS, STATIC];

/** Old builds' files are dropped once there are more than this many. */
const MAX_ASSETS = 150;

/**
 * Servers may mark files as varying by Origin, and the browser asks for scripts with an
 * Origin header the saved copy didn't have. The files are the same either way.
 */
const MATCH = { ignoreVary: true };

self.addEventListener('install', (event) => {
    event.waitUntil(saveShell().catch(() => undefined));
    self.skipWaiting();
});

/**
 * Saves index.html and the startup files it names (the app's entry script, its
 * libraries and the stylesheet). On a first visit those load before this worker is
 * running, so without this the app would have pages saved but nothing to start with.
 */
async function saveShell() {
    const response = await fetch('/index.html', { cache: 'no-cache' });
    if (!response.ok) return;
    const html = await response.clone().text();
    await (await caches.open(SHELL)).put('/index.html', response);

    const startup = [...new Set(html.match(/\/assets\/[^"'\s>]+/g) ?? [])];
    const assets = await caches.open(ASSETS);
    await Promise.all(
        startup.map(async (path) => {
            if (await assets.match(path, MATCH)) return;
            const file = await fetch(path);
            if (file.ok) await assets.put(path, file);
        }),
    );
}

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches
            .keys()
            .then((names) => Promise.all(names.filter((n) => !KEEP.includes(n)).map((n) => caches.delete(n))))
            .then(() => self.clients.claim()),
    );
});

/**
 * The page sends the files it loaded before this worker was running (the first page,
 * the logo, the fonts), so those are saved too. Only this site's files.
 */
self.addEventListener('message', (event) => {
    if (event.data?.type !== 'save-files' || !Array.isArray(event.data.urls)) return;
    event.waitUntil(
        (async () => {
            await Promise.all(
                event.data.urls.map(async (raw) => {
                    let url;
                    try {
                        url = new URL(raw, self.location.origin);
                    } catch {
                        return;
                    }
                    if (url.origin !== self.location.origin) return;
                    const built = url.pathname.startsWith('/assets/') || url.pathname.startsWith('/fonts/');
                    const cache = await caches.open(built ? ASSETS : STATIC);
                    const key = url.pathname + url.search;
                    if (await cache.match(key, MATCH)) return;
                    const file = await fetch(key).catch(() => undefined);
                    if (file?.ok) await cache.put(key, file);
                }),
            );
            // The startup files can push the cache past its limit
            await trim(await caches.open(ASSETS), MAX_ASSETS);
        })(),
    );
});

self.addEventListener('fetch', (event) => {
    const request = event.request;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);

    if (request.mode === 'navigate' && url.origin === self.location.origin) {
        event.respondWith(networkFirstPage(request));
    } else if (
        url.origin === self.location.origin &&
        (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/fonts/'))
    ) {
        event.respondWith(cacheFirst(request, ASSETS));
    } else if (url.origin === self.location.origin) {
        event.respondWith(staleWhileRevalidate(request, STATIC));
    }
    // Everything else (Supabase, Google, TheMealDB) goes straight to the network
});

async function networkFirstPage(request) {
    try {
        const response = await fetch(request);
        if (response.ok) {
            const cache = await caches.open(SHELL);
            await cache.put('/index.html', response.clone());
            // A new deploy names new startup files; save those too, in the background
            void saveShell().catch(() => undefined);
        }
        return response;
    } catch {
        const saved = await caches.match('/index.html', MATCH);
        return saved ?? Response.error();
    }
}

async function cacheFirst(request, cacheName) {
    const saved = await caches.match(request, MATCH);
    if (saved) return saved;
    const response = await fetch(request);
    if (response.ok) {
        const cache = await caches.open(cacheName);
        await cache.put(request, response.clone());
        void trim(cache, MAX_ASSETS);
    }
    return response;
}

async function staleWhileRevalidate(request, cacheName) {
    const cache = await caches.open(cacheName);
    const saved = await cache.match(request, MATCH);
    const fresh = fetch(request)
        .then((response) => {
            if (response.ok || response.type === 'opaque') void cache.put(request, response.clone());
            return response;
        })
        .catch(() => undefined);
    return saved ?? (await fresh) ?? Response.error();
}

/** Deletes the oldest entries (the cache keeps them in the order they were added). */
async function trim(cache, max) {
    const keys = await cache.keys();
    for (const key of keys.slice(0, Math.max(0, keys.length - max))) await cache.delete(key);
}

// ---------- Phone notifications ----------

self.addEventListener('push', (event) => {
    let data = {};
    try {
        data = event.data ? event.data.json() : {};
    } catch {
        // Unreadable: still show something, as browsers require for every push
    }
    const title = typeof data.title === 'string' && data.title ? data.title : 'Veldrune';
    event.waitUntil(
        self.registration.showNotification(title, {
            body: typeof data.body === 'string' ? data.body : '',
            icon: '/icons/icon-192.png',
            badge: '/icons/icon-192.png',
            // The same bell item (more messages in one conversation) replaces the last one
            tag: typeof data.tag === 'string' ? data.tag : undefined,
            renotify: typeof data.tag === 'string',
            data: { url: typeof data.url === 'string' ? data.url : '/app' },
        }),
    );
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    // Only pages of this app, whatever the message says
    let target;
    try {
        target = new URL(event.notification.data?.url ?? '/app', self.location.origin);
    } catch {
        target = new URL('/app', self.location.origin);
    }
    if (target.origin !== self.location.origin) target = new URL('/app', self.location.origin);

    event.waitUntil(
        (async () => {
            const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
            const open = windows.find((w) => new URL(w.url).origin === self.location.origin);
            if (open) {
                // The open app moves to the page itself (main.tsx), without reloading
                open.postMessage({ type: 'open-page', path: target.pathname + target.search });
                await open.focus();
                return;
            }
            await self.clients.openWindow(target.href);
        })(),
    );
});
