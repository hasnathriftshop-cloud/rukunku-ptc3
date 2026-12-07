/**
 * RukunKu Service Worker (PWA Offline & Caching Strategy)
 * Versi: 2026-12-01
 */
const CACHE_NAME = 'rukunku-static-v20261207_01';

const CORE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/css/style.css',
  '/js/data.js',
  '/js/supabase-sync.js',
  '/js/cloud-sync.js',
  '/js/report-pdf.js',
  '/js/push-notif.js',
  '/js/app.js',
  '/assets/badge-72.png',
  '/assets/icon-192.png',
  '/assets/icon-512.png',
  '/assets/icon-maskable.png',
  '/assets/icon.svg'
];

const OFFLINE_FALLBACK_HTML = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>RukunKu - Sedang Offline</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #f0f4f9; color: #1e293b; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 20px; text-align: center; }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 24px; padding: 32px 24px; max-width: 400px; box-shadow: 0 10px 25px rgba(0,0,0,0.06); }
    .icon { font-size: 48px; margin-bottom: 12px; }
    h1 { font-size: 20px; color: #0f766e; margin: 0 0 8px; }
    p { font-size: 14px; color: #64748b; line-height: 1.5; margin: 0 0 20px; }
    button { background: #0d9488; color: #fff; border: none; border-radius: 9999px; padding: 12px 24px; font-weight: 600; font-size: 14px; cursor: pointer; }
  </style>
</head>
<body>
  <div class="card">
    <div class="icon">📡</div>
    <h1>Koneksi Internet Terputus</h1>
    <p>Aplikasi RukunKu sedang berada dalam mode offline. Periksa kembali paket data atau Wi-Fi Anda, lalu coba muat ulang halaman.</p>
    <button onclick="window.location.reload()">Coba Muat Ulang</button>
  </div>
</body>
</html>`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      // Cache setiap aset satu per satu agar kegagalan 1 aset tidak membatalkan instalasi SW
      await Promise.allSettled(
        CORE_ASSETS.map((url) =>
          cache.add(new Request(url, { cache: 'reload' })).catch((err) => {
            console.warn('[SW] Gagal pre-cache:', url, err);
          })
        )
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;

  // Abaikan request non-GET (POST/PATCH/DELETE ke Supabase/GAS/Vercel API)
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Abaikan API backend push dan API eksternal / realtime / Supabase REST
  if (
    url.pathname.startsWith('/api/') ||
    url.hostname.includes('supabase.co') ||
    url.hostname.includes('script.google.com') ||
    url.hostname.includes('script.googleusercontent.com') ||
    url.hostname.includes('cdn.jsdelivr.net')
  ) {
    return;
  }

  // Strategi 1: Navigasi Halaman (Network-First -> Cache -> Offline Fallback)
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((networkRes) => {
          if (networkRes && networkRes.ok) {
            const copy = networkRes.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', copy));
          }
          return networkRes;
        })
        .catch(async () => {
          const cached = await caches.match('/index.html', { ignoreSearch: true }) ||
                         await caches.match('/', { ignoreSearch: true });
          if (cached) return cached;
          return new Response(OFFLINE_FALLBACK_HTML, {
            headers: { 'Content-Type': 'text/html; charset=utf-8' }
          });
        })
    );
    return;
  }

  // Strategi 2: Aset Lokal Aplikasi (CSS, JS, HTML) -> Network-First dengan fallback Cache agar update Vercel cepat terasa
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(req)
        .then((networkRes) => {
          if (networkRes && networkRes.ok) {
            const copy = networkRes.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return networkRes;
        })
        .catch(async () => {
          const cached = await caches.match(req, { ignoreSearch: true });
          return cached || new Response('', { status: 504, statusText: 'Offline' });
        })
    );
    return;
  }

  // Strategi 3: Font & Aset Eksternal Statis -> Stale-While-Revalidate
  if (url.hostname.includes('fonts.googleapis.com') || url.hostname.includes('fonts.gstatic.com')) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(req);
        const fetchPromise = fetch(req)
          .then((res) => {
            if (res && res.ok) cache.put(req, res.clone());
            return res;
          })
          .catch(() => cached);
        return cached || fetchPromise;
      })
    );
  }
});

// ============================================================================
// Web Push Notification Handler (Background & Saat Aplikasi Tertutup)
// ============================================================================
self.addEventListener('push', (event) => {
  let payload = {
    title: 'Pengingat Iuran RukunKu 🔔',
    body: 'Ada pemberitahuan pembayaran Iuran Bulanan / Iuran Sosial RT.',
    icon: '/assets/icon-192.png',
    badge: '/assets/badge-72.png',
    tag: 'rukunku-iuran-notif',
    data: { url: '/?tab=warga-iuran' }
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: payload.icon || '/assets/icon-192.png',
      badge: payload.badge || '/assets/badge-72.png',
      tag: payload.tag || ('rukunku-iuran-' + Date.now()),
      renotify: true,
      vibrate: [200, 100, 200],
      data: payload.data || { url: '/?tab=warga-iuran' }
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});
