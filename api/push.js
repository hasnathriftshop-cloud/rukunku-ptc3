const crypto = require('crypto');
const webpush = require('web-push');

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://jzskyaftklluymxjnxwy.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || 'sb_publishable_StjNfRDZaaYL7aZ6G2sUhg_XdYwaqct';
const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY || 'BNouQOdudgUT1WkZEPlpcieTYU-Rhg7mtPbj1sZxX1iCfoMQq29MrA1ddOTBY5dbUNN4ICwqNb-KJCl0ErybdbI';
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY || '';
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || 'mailto:pengurus@rukunku-ptc3.vercel.app';

if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
  try {
    webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
  } catch (err) {
    console.warn('[PushAPI] Invalid VAPID config:', err.message);
  }
}

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

function supaHeaders(prefer = '') {
  const h = {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
    'Content-Type': 'application/json'
  };
  if (prefer) h.Prefer = prefer;
  return h;
}

async function supaFetch(path, options = {}) {
  const res = await fetch(`${SUPABASE_URL.replace(/\/+$/, '')}/rest/v1/${path}`, {
    ...options,
    headers: { ...supaHeaders(options.prefer || ''), ...(options.headers || {}) }
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  const isMissingTable = res.status === 404 || (data && data.code === 'PGRST205');
  return { ok: res.ok, status: res.status, data, isMissingTable };
}

function hashId(str) {
  return 'sub_' + crypto.createHash('sha256').update(String(str || '')).digest('hex').slice(0, 32);
}

function isSosialTransaction(tx) {
  const kat = String(tx?.kategori || '').toLowerCase();
  const uraian = String(tx?.uraian || '').toLowerCase();
  return kat.includes('sosial') || kat.includes('kematian') || uraian.includes('iuran sosial') || uraian.includes('dana kematian');
}

function getWibNow() {
  const now = new Date();
  const wibStr = now.toLocaleString('en-US', { timeZone: 'Asia/Jakarta' });
  const wib = new Date(wibStr);
  return {
    year: wib.getFullYear(),
    month: wib.getMonth() + 1,
    day: wib.getDate(),
    hour: wib.getHours()
  };
}

// Optional FCM HTTP v1 helper when FIREBASE_SERVICE_ACCOUNT_JSON is provided
let cachedFcmToken = { token: '', exp: 0 };
async function getFirebaseAccessToken(serviceAccount) {
  const nowSec = Math.floor(Date.now() / 1000);
  if (cachedFcmToken.token && cachedFcmToken.exp > nowSec + 60) {
    return cachedFcmToken.token;
  }
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const claim = Buffer.from(JSON.stringify({
    iss: serviceAccount.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat: nowSec,
    exp: nowSec + 3600
  })).toString('base64url');

  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${header}.${claim}`);
  const signature = signer.sign(serviceAccount.private_key, 'base64url');
  const jwt = `${header}.${claim}.${signature}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${encodeURIComponent(jwt)}`
  });
  const tokenData = await tokenRes.json();
  if (!tokenRes.ok || !tokenData.access_token) {
    throw new Error(tokenData.error_description || 'Gagal autentikasi FCM OAuth2');
  }
  cachedFcmToken = { token: tokenData.access_token, exp: nowSec + (tokenData.expires_in || 3600) };
  return tokenData.access_token;
}

async function sendFcmNotification(fcmToken, payload) {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) return { skipped: true, reason: 'no_firebase_env' };
  const sa = typeof raw === 'string' ? JSON.parse(raw) : raw;
  const accessToken = await getFirebaseAccessToken(sa);
  const fcmRes = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      message: {
        token: fcmToken,
        notification: {
          title: payload.title,
          body: payload.body
        },
        android: {
          priority: 'high',
          notification: {
            channel_id: 'rukunku_iuran',
            sound: 'default',
            default_vibrate_timings: true
          }
        },
        data: {
          url: payload.url || '/?tab=warga-iuran',
          kategori: String(payload.kategori || 'tagihan_iuran')
        }
      }
    })
  });
  if (!fcmRes.ok) {
    const errText = await fcmRes.text();
    const unregistered = errText.includes('UNREGISTERED') || fcmRes.status === 404;
    return { ok: false, unregistered, error: errText };
  }
  return { ok: true };
}

async function dispatchToSubscriptions({ title, body, url, kategori, targetResidentIds, targets, periodeBulan, periodeTahun, sentBy, sentRole }) {
  const customMap = new Map();
  if (Array.isArray(targets)) {
    targets.forEach(t => {
      if (t && t.residentId) customMap.set(String(t.residentId), t);
    });
  }

  const filterIds = Array.isArray(targetResidentIds) && targetResidentIds.length > 0
    ? new Set(targetResidentIds.map(String))
    : (customMap.size > 0 ? new Set(customMap.keys()) : null);

  // 1. Simpan log notifikasi ke rt_notifications agar juga tampil in-app / realtime
  const notifId = 'NTF-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
  const logRes = await supaFetch('rt_notifications', {
    method: 'POST',
    prefer: 'return=minimal',
    body: JSON.stringify({
      id: notifId,
      target_type: filterIds ? 'resident' : 'all',
      target_resident_ids: filterIds ? Array.from(filterIds) : [],
      title,
      body,
      kategori: kategori || 'tagihan_iuran',
      periode_bulan: periodeBulan || null,
      periode_tahun: periodeTahun || null,
      sent_by: sentBy || 'Pengurus RT',
      sent_role: sentRole || 'pengurus',
      delivered_count: 0
    })
  });

  if (logRes.isMissingTable) {
    return {
      ok: false,
      needsSqlSetup: true,
      message: 'Tabel Supabase rt_push_subscriptions & rt_notifications belum dibuat.'
    };
  }

  // 2. Ambil daftar subscriber
  const subRes = await supaFetch('rt_push_subscriptions?select=*');
  if (subRes.isMissingTable) {
    return {
      ok: false,
      needsSqlSetup: true,
      message: 'Tabel Supabase rt_push_subscriptions belum dibuat.'
    };
  }

  const allSubs = Array.isArray(subRes.data) ? subRes.data : [];
  const rawMatched = filterIds
    ? allSubs.filter(s => s.resident_id && filterIds.has(String(s.resident_id)))
    : allSubs;

  // Deduplikasi per physical endpoint agar 1 HP tidak menerima notifikasi ganda
  const seenEndpoints = new Set();
  const matchedSubs = [];
  for (const s of rawMatched) {
    const epKey = s.endpoint || s.fcm_token || s.id;
    if (seenEndpoints.has(epKey)) continue;
    seenEndpoints.add(epKey);
    matchedSubs.push(s);
  }

  let pwaTargeted = 0;
  let pwaSent = 0;
  let fcmTargeted = 0;
  let fcmSent = 0;
  let cleanedExpired = 0;
  const expiredIds = [];

  for (const sub of matchedSubs) {
    const custom = sub.resident_id ? customMap.get(String(sub.resident_id)) : null;
    const msgTitle = (custom && custom.title) || title;
    const msgBody = (custom && custom.body) || body;

    if (sub.platform === 'android' && (sub.fcm_token || sub.endpoint)) {
      fcmTargeted++;
      const token = sub.fcm_token || sub.endpoint;
      try {
        const res = await sendFcmNotification(token, { title: msgTitle, body: msgBody, url, kategori });
        if (res.ok) fcmSent++;
        else if (res.unregistered) expiredIds.push(sub.id);
      } catch (e) {
        console.warn('[PushAPI] FCM send error:', e.message);
      }
    } else if (sub.endpoint && sub.p256dh && sub.auth && VAPID_PRIVATE_KEY) {
      pwaTargeted++;
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth }
          },
          JSON.stringify({
            title: msgTitle,
            body: msgBody,
            icon: '/assets/icon-192.png',
            badge: '/assets/badge-72.png',
            tag: `rukunku-${kategori || 'iuran'}-${periodeTahun || ''}-${periodeBulan || ''}-${Date.now()}`,
            data: { url: url || '/?tab=warga-iuran', residentId: sub.resident_id || null }
          })
        );
        pwaSent++;
      } catch (err) {
        if (err && (err.statusCode === 404 || err.statusCode === 410)) {
          expiredIds.push(sub.id);
        } else {
          console.warn('[PushAPI] WebPush error:', err?.statusCode, err?.message);
        }
      }
    }
  }

  for (const id of expiredIds) {
    await supaFetch(`rt_push_subscriptions?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
    cleanedExpired++;
  }

  const totalDelivered = pwaSent + fcmSent;
  if (logRes.ok) {
    await supaFetch(`rt_notifications?id=eq.${encodeURIComponent(notifId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ delivered_count: totalDelivered })
    });
  }

  return {
    ok: true,
    notifId,
    needsSqlSetup: false,
    logSaved: logRes.ok,
    totalSubscribedDevices: matchedSubs.length,
    pwaTargeted,
    pwaSent,
    fcmTargeted,
    fcmSent,
    fcmConfigured: Boolean(process.env.FIREBASE_SERVICE_ACCOUNT_JSON),
    cleanedExpired
  };
}

module.exports = async (req, res) => {
  setCors(res);
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const action = req.query.action || (req.body && req.body.action) || 'status';

  try {
    // 1. STATUS CHECK
    if (action === 'status') {
      const checkSub = await supaFetch('rt_push_subscriptions?select=id&limit=1');
      const checkNotif = await supaFetch('rt_notifications?select=id&limit=1');
      const tablesReady = !checkSub.isMissingTable && !checkNotif.isMissingTable && checkSub.ok && checkNotif.ok;
      return res.status(200).json({
        ok: true,
        vapidPublicKey: VAPID_PUBLIC_KEY,
        webPushConfigured: Boolean(VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY),
        fcmConfigured: Boolean(process.env.FIREBASE_SERVICE_ACCOUNT_JSON),
        supabaseTablesReady: tablesReady,
        needsSqlSetup: checkSub.isMissingTable || checkNotif.isMissingTable
      });
    }

    // 2. LIST SUBSCRIPTIONS SUMMARY (Tanpa kunci sensitif)
    if (action === 'list-subscriptions') {
      const subRes = await supaFetch('rt_push_subscriptions?select=id,resident_id,role,blok,nama,platform,updated_at');
      if (subRes.isMissingTable) {
        return res.status(200).json({ ok: false, needsSqlSetup: true, subscriptions: [] });
      }
      return res.status(200).json({
        ok: Boolean(subRes.ok),
        subscriptions: Array.isArray(subRes.data) ? subRes.data : []
      });
    }

    // 3. SUBSCRIBE DEVICE (PWA atau APK Android)
    if (action === 'subscribe' && req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const platform = body.platform === 'android' ? 'android' : 'pwa';
      const endpoint = body.endpoint || body.fcmToken || '';
      if (!endpoint) {
        return res.status(400).json({ ok: false, message: 'Endpoint / FCM token wajib diisi.' });
      }
      const ownerKey = body.residentId ? String(body.residentId) : (body.role || 'anon');
      const id = hashId(`${endpoint}::${ownerKey}`);
      const row = {
        id,
        resident_id: body.residentId ? String(body.residentId) : null,
        role: body.role || 'warga',
        blok: body.blok || '',
        nama: body.nama || '',
        platform,
        endpoint,
        p256dh: body.keys?.p256dh || body.p256dh || '',
        auth: body.keys?.auth || body.auth || '',
        fcm_token: platform === 'android' ? endpoint : '',
        user_agent: String(req.headers['user-agent'] || '').slice(0, 200),
        updated_at: new Date().toISOString()
      };

      const saveRes = await supaFetch('rt_push_subscriptions?on_conflict=id', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=minimal',
        body: JSON.stringify(row)
      });

      if (saveRes.isMissingTable) {
        return res.status(200).json({
          ok: false,
          needsSqlSetup: true,
          message: 'Tabel rt_push_subscriptions belum ada di Supabase SQL.'
        });
      }
      if (!saveRes.ok) {
        return res.status(500).json({ ok: false, message: 'Gagal menyimpan langganan push.', detail: saveRes.data });
      }
      return res.status(200).json({ ok: true, id, platform });
    }

    // 4. UNSUBSCRIBE DEVICE
    if (action === 'unsubscribe' && req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const targetId = body.id || (body.endpoint ? hashId(body.endpoint) : '');
      if (!targetId) return res.status(400).json({ ok: false, message: 'ID/Endpoint wajib diisi.' });
      await supaFetch(`rt_push_subscriptions?id=eq.${encodeURIComponent(targetId)}`, { method: 'DELETE' });
      return res.status(200).json({ ok: true });
    }

    // 5. KIRIM NOTIFIKASI MANUAL OLEH ADMIN / PETUGAS
    if (action === 'send' && req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      if (!body.title || !body.body) {
        return res.status(400).json({ ok: false, message: 'Judul dan pesan notifikasi wajib diisi.' });
      }
      const result = await dispatchToSubscriptions({
        title: body.title,
        body: body.body,
        url: body.url || '/?tab=warga-iuran',
        kategori: body.kategori || 'tagihan_iuran',
        targetResidentIds: body.residentIds || [],
        targets: body.targets || [],
        periodeBulan: body.periodeBulan || null,
        periodeTahun: body.periodeTahun || null,
        sentBy: body.sentBy || 'Pengurus RT',
        sentRole: body.sentRole || 'pengurus'
      });
      return res.status(200).json(result);
    }

    // 6. CRON / TRIGGER OTOMATIS TANGGAL 1 & TANGGAL 10 (Iuran Bulanan + Iuran Sosial)
    if (action === 'cron-tgl1' || action === 'cron-tgl10') {
      const isTgl1 = action === 'cron-tgl1';
      const minDay = isTgl1 ? 1 : 10;
      const katReminder = isTgl1 ? 'tgl1_reminder' : 'tgl10_reminder';
      const wib = getWibNow();
      const force = req.query.force === '1' || (req.body && req.body.force);
      if (!force && wib.day < minDay) {
        return res.status(200).json({
          ok: true,
          skipped: true,
          reason: `Sekarang tanggal ${wib.day} WIB (belum tanggal ${minDay}).`
        });
      }

      // Cek agar cron otomatis tidak mengirim dobel di bulan yang sama
      if (!force) {
        const dupCheck = await supaFetch(
          `rt_notifications?kategori=eq.${katReminder}&periode_bulan=eq.${wib.month}&periode_tahun=eq.${wib.year}&limit=1`
        );
        if (dupCheck.isMissingTable) {
          return res.status(200).json({ ok: false, needsSqlSetup: true });
        }
        if (Array.isArray(dupCheck.data) && dupCheck.data.length > 0) {
          return res.status(200).json({
            ok: true,
            skipped: true,
            reason: `Pengingat otomatis tanggal ${minDay} untuk bulan ${wib.month}/${wib.year} sudah terkirim.`
          });
        }
      }

      const [setRes, resRes, duesRes, txRes] = await Promise.all([
        supaFetch('rt_settings?id=eq.default&limit=1'),
        supaFetch('rt_residents?select=id,nama,blok,no_rumah'),
        supaFetch(`rt_dues?tahun=eq.${wib.year}`),
        supaFetch(`rt_transactions?periode_tahun=eq.${wib.year}&periode_bulan=eq.${wib.month}`)
      ]);

      const settings = (Array.isArray(setRes.data) && setRes.data[0]) || {};
      const residents = Array.isArray(resRes.data) ? resRes.data : [];
      const duesRows = Array.isArray(duesRes.data) ? duesRes.data : [];
      const txs = Array.isArray(txRes.data) ? txRes.data : [];

      const monthlyFee = Number(settings.iuran_wajib_bulanan) || 50000;
      const sosialFee = 5000;
      const monthNames = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
      const monthName = monthNames[wib.month - 1];
      const mCol = `m${wib.month}`;

      const duesByRes = new Map(duesRows.map(d => [String(d.resident_id), d[mCol]]));
      const targets = [];

      for (const r of residents) {
        const resTxs = txs.filter(t => String(t.resident_id) === String(r.id) && t.tipe === 'masuk' && t.status !== 'Ditolak');
        const wajibPaid = duesByRes.get(String(r.id)) === 'Lunas' ||
          resTxs.some(t => !isSosialTransaction(t) && t.status === 'Disetujui');
        const sosialPaid = resTxs.some(t => isSosialTransaction(t) && t.status === 'Disetujui');

        if (!wajibPaid || !sosialPaid) {
          const items = [];
          let total = 0;
          if (!wajibPaid) { items.push(`Bulanan Rp ${monthlyFee.toLocaleString('id-ID')}`); total += monthlyFee; }
          if (!sosialPaid) { items.push(`Sosial Rp ${sosialFee.toLocaleString('id-ID')}`); total += sosialFee; }
          targets.push({
            residentId: r.id,
            title: isTgl1
              ? `Tagihan Iuran RT • ${monthName} ${wib.year}`
              : `Pengingat Iuran RT • Tgl 10 ${monthName}`,
            body: isTgl1
              ? `Yth. Bpk/Ibu ${r.nama} (${r.blok || ''} ${r.no_rumah || ''}), tagihan bulan ${monthName} ${wib.year}: ${items.join(' + ')} (Total Rp ${total.toLocaleString('id-ID')}). Ketuk untuk pembayaran.`
              : `Yth. Bpk/Ibu ${r.nama} (${r.blok || ''} ${r.no_rumah || ''}), sampai tgl ${wib.day} ${monthName} ${wib.year} belum tercatat pembayaran ${items.join(' + ')} (Total Rp ${total.toLocaleString('id-ID')}).`
          });
        }
      }

      if (targets.length === 0) {
        return res.status(200).json({ ok: true, skipped: true, reason: 'Semua KK sudah lunas Bulanan & Sosial!' });
      }

      const result = await dispatchToSubscriptions({
        title: isTgl1 ? `Tagihan Iuran RT • ${monthName} ${wib.year}` : `Pengingat Iuran RT • Jatuh Tempo Tgl 10 ${monthName}`,
        body: `Tagihan Iuran Bulanan & Sosial ${monthName} ${wib.year} tersedia. Mohon lakukan pembayaran atau konfirmasi melalui aplikasi RukunKu.`,
        url: '/?tab=warga-iuran',
        kategori: katReminder,
        targets,
        periodeBulan: wib.month,
        periodeTahun: wib.year,
        sentBy: isTgl1 ? 'Sistem Otomatis Tgl 1' : 'Sistem Otomatis Tgl 10',
        sentRole: 'system'
      });

      return res.status(200).json({ ...result, unpaidResidents: targets.length });
    }

    return res.status(400).json({ ok: false, message: `Unknown action: ${action}` });
  } catch (err) {
    console.error('[PushAPI] Error:', err);
    return res.status(500).json({ ok: false, message: err.message });
  }
};
