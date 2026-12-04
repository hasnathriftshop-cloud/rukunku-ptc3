/**
 * RukunKu Push & Local Notification Manager
 * Mendukung 2 jalur sekaligus:
 * 1. PWA Web Push API + Service Worker (Android Chrome, Desktop, iOS 16.4+ Add to Home Screen)
 * 2. Capacitor Android APK (@capacitor/push-notifications FCM + @capacitor/local-notifications)
 */
const PushNotif = {
  VAPID_PUBLIC_KEY: 'BNouQOdudgUT1WkZEPlpcieTYU-Rhg7mtPbj1sZxX1iCfoMQq29MrA1ddOTBY5dbUNN4ICwqNb-KJCl0ErybdbI',
  SUB_STATE_KEY: 'rukunku_push_sub_state_v1',
  DAILY_LOCAL_REMIND_KEY: 'rukunku_tgl10_local_reminded_v1',
  SEEN_NOTIF_KEY: 'rukunku_seen_notif_ids_v1',
  API_FALLBACK_BASE: 'https://rukunku-ptc3.vercel.app',

  _nativeListenersBound: false,
  _inAppNotices: [],
  _sqlWarning: false,

  SQL_SETUP_SNIPPET: `-- Jalankan 1x di Supabase SQL Editor (Project: tiaracandi-source)
CREATE TABLE IF NOT EXISTS public.rt_push_subscriptions (
  id TEXT PRIMARY KEY,
  resident_id TEXT,
  role TEXT NOT NULL DEFAULT 'warga',
  blok TEXT DEFAULT '',
  nama TEXT DEFAULT '',
  platform TEXT NOT NULL DEFAULT 'pwa',
  endpoint TEXT NOT NULL,
  p256dh TEXT DEFAULT '',
  auth TEXT DEFAULT '',
  fcm_token TEXT DEFAULT '',
  user_agent TEXT DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS public.rt_notifications (
  id TEXT PRIMARY KEY,
  target_type TEXT NOT NULL DEFAULT 'unpaid',
  target_resident_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  kategori TEXT NOT NULL DEFAULT 'tagihan_iuran',
  periode_bulan INTEGER,
  periode_tahun INTEGER,
  sent_by TEXT DEFAULT 'Pengurus RT',
  sent_role TEXT DEFAULT 'pengurus',
  delivered_count INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.rt_push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rt_notifications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow All rt_push_subscriptions" ON public.rt_push_subscriptions;
CREATE POLICY "Allow All rt_push_subscriptions" ON public.rt_push_subscriptions FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Allow All rt_notifications" ON public.rt_notifications;
CREATE POLICY "Allow All rt_notifications" ON public.rt_notifications FOR ALL USING (true) WITH CHECK (true);`,

  isNativeApk() {
    return Boolean(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform());
  },

  getApiUrl(query = '') {
    const host = window.location.hostname || '';
    const onSameDeployment = host.endsWith('vercel.app') && !this.isNativeApk();
    const base = onSameDeployment ? '' : this.API_FALLBACK_BASE;
    return `${base}/api/push${query ? '?' + query : ''}`;
  },

  urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
  },

  getLocalSubState() {
    try {
      return JSON.parse(localStorage.getItem(this.SUB_STATE_KEY) || '{}');
    } catch {
      return {};
    }
  },

  saveLocalSubState(state) {
    try {
      localStorage.setItem(this.SUB_STATE_KEY, JSON.stringify(state || {}));
    } catch {}
  },

  getCurrentIdentity() {
    const state = window.AppState || {};
    const app = window.App;
    const role = state.currentRole || 'warga';
    let residentId = state.currentResidentId || null;
    let nama = state.currentUser?.nama || '';
    let blok = state.currentUser?.blokTugas || '';

    if (role === 'warga' && app?.data?.residents) {
      const r = app.data.residents.find(item => item.id === residentId) || app.data.residents[0];
      if (r) {
        residentId = r.id;
        nama = r.nama || '';
        blok = `${r.blok || ''} ${r.noRumah || ''}`.trim();
      }
    }
    return { role, residentId, nama, blok };
  },

  getPermissionStatus() {
    if (this.isNativeApk()) {
      const st = this.getLocalSubState();
      return st.nativePermission || 'default';
    }
    if (!('Notification' in window)) return 'unsupported';
    return Notification.permission; // 'granted' | 'denied' | 'default'
  },

  isSubscribed() {
    const st = this.getLocalSubState();
    if (this.isNativeApk()) return Boolean(st.nativeEnabled);
    return this.getPermissionStatus() === 'granted' && Boolean(st.pwaEnabled);
  },

  async initForCurrentSession() {
    try {
      if (this.isNativeApk()) {
        await this.ensureAndroidChannel();
        this.bindNativeListeners();
        const st = this.getLocalSubState();
        if (st.nativeEnabled) {
          await this.registerNativePush({ silent: true });
        }
      } else if ('serviceWorker' in navigator && 'PushManager' in window && this.getPermissionStatus() === 'granted') {
        await this.syncExistingPwaSubscription({ silent: false });
      }

      // Cek notifikasi terbaru & jadwal pengingat otomatis tanggal 1 / 10 untuk warga
      if (window.AppState?.currentRole === 'warga') {
        await this.fetchLatestWargaNotifications();
        await this.checkAndScheduleMonthlyReminders();
        this.refreshWargaCard();
      }

      // Sinkronkan ulang subscription saat warga membuka kembali aplikasi (jika permission sudah granted)
      if (!this._visibilitySyncBound && 'visibilitychange' in document) {
        this._visibilitySyncBound = true;
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible' && window.AppState?.currentRole === 'warga' && this.getPermissionStatus() === 'granted') {
            this.syncExistingPwaSubscription({ silent: false }).catch(() => {});
            this.fetchLatestWargaNotifications().catch(() => {});
          }
        });
      }
    } catch (e) {
      console.warn('[PushNotif] init warning:', e);
    }
  },

  async ensureAndroidChannel() {
    const LocalNotifications = window.Capacitor?.Plugins?.LocalNotifications;
    if (!LocalNotifications || typeof LocalNotifications.createChannel !== 'function') return;
    try {
      await LocalNotifications.createChannel({
        id: 'rukunku_iuran',
        name: 'Pengingat Iuran RukunKu',
        description: 'Notifikasi pengingat Iuran Bulanan, Iuran Sosial, dan pengumuman RT',
        importance: 4,
        visibility: 1,
        sound: 'default',
        vibration: true
      });
    } catch (e) {
      console.warn('[PushNotif] Android channel warn:', e);
    }
  },

  bindNativeListeners() {
    if (this._nativeListenersBound) return;
    const PushNotifications = window.Capacitor?.Plugins?.PushNotifications;
    const LocalNotifications = window.Capacitor?.Plugins?.LocalNotifications;

    if (PushNotifications && typeof PushNotifications.addListener === 'function') {
      PushNotifications.addListener('registration', async (token) => {
        if (!token?.value) return;
        const st = this.getLocalSubState();
        this.saveLocalSubState({ ...st, nativeEnabled: true, nativePermission: 'granted', fcmToken: token.value });
        await this.sendSubscribeToServer({
          platform: 'android',
          endpoint: token.value,
          fcmToken: token.value
        });
      });

      PushNotifications.addListener('registrationError', (err) => {
        console.warn('[PushNotif] FCM registration error (pastikan google-services.json terpasang saat build APK):', err);
      });

      PushNotifications.addListener('pushNotificationReceived', async (notif) => {
        // Munculkan banner lokal juga ketika APK sedang dibuka di layar
        await this.showDeviceNotification(
          notif.title || 'Pengingat Iuran RukunKu',
          notif.body || 'Ada pengingat iuran RT baru.'
        );
      });

      PushNotifications.addListener('pushNotificationActionPerformed', () => {
        if (window.App && typeof window.App.switchTab === 'function') {
          window.App.switchTab('warga-iuran');
        }
      });
    }

    if (LocalNotifications && typeof LocalNotifications.addListener === 'function') {
      LocalNotifications.addListener('localNotificationActionPerformed', () => {
        if (window.App && typeof window.App.switchTab === 'function') {
          window.App.switchTab('warga-iuran');
        }
      });
    }

    this._nativeListenersBound = true;
  },

  async registerNativePush({ silent = false } = {}) {
    const PushNotifications = window.Capacitor?.Plugins?.PushNotifications;
    const LocalNotifications = window.Capacitor?.Plugins?.LocalNotifications;

    let permGranted = false;
    if (LocalNotifications) {
      const lp = await LocalNotifications.requestPermissions();
      if (lp?.display === 'granted') permGranted = true;
    }
    if (PushNotifications) {
      let pp = await PushNotifications.checkPermissions();
      if (pp?.receive === 'prompt' || pp?.receive === 'prompt-with-rationale') {
        pp = await PushNotifications.requestPermissions();
      }
      if (pp?.receive === 'granted') {
        permGranted = true;
        this.bindNativeListeners();
        await PushNotifications.register();
      }
    }

    const st = this.getLocalSubState();
    this.saveLocalSubState({
      ...st,
      nativeEnabled: permGranted,
      nativePermission: permGranted ? 'granted' : 'denied'
    });

    if (!silent && permGranted) {
      await this.showDeviceNotification(
        'Notifikasi RukunKu Aktif 🔔',
        'Pengingat Iuran Bulanan (Rp 50.000) & Sosial (Rp 5.000) kini aktif di HP Anda.'
      );
    }
    return permGranted;
  },

  async getSwRegistrationWithTimeout(timeoutMs = 6000) {
    if (!('serviceWorker' in navigator)) return null;
    try {
      let reg = await navigator.serviceWorker.getRegistration();
      if (!reg) {
        reg = await navigator.serviceWorker.register('sw.js');
      }
      if (reg && reg.waiting && typeof reg.waiting.postMessage === 'function') {
        reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      }
      if (reg && !reg.active) {
        const pending = reg.installing || reg.waiting;
        if (pending) {
          await Promise.race([
            new Promise((resolve) => {
              const onState = () => {
                if (pending.state === 'activated' || reg.active) {
                  pending.removeEventListener('statechange', onState);
                  resolve();
                }
              };
              pending.addEventListener('statechange', onState);
            }),
            new Promise((resolve) => setTimeout(resolve, timeoutMs))
          ]);
        }
      }
      const readyReg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((resolve) => setTimeout(() => resolve(null), timeoutMs))
      ]);
      return readyReg || reg || null;
    } catch (e) {
      console.warn('[PushNotif] SW registration error:', e);
      return null;
    }
  },

  async syncExistingPwaSubscription({ silent = false } = {}) {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return false;
    const reg = await this.getSwRegistrationWithTimeout(6000);
    if (!reg || !reg.pushManager) return false;
    let sub = await reg.pushManager.getSubscription();
    if (!sub && !silent) {
      try {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: this.urlBase64ToUint8Array(this.VAPID_PUBLIC_KEY)
        });
      } catch (err) {
        // Coba sekali lagi jika SW baru saja selesai aktif
        await new Promise((r) => setTimeout(r, 600));
        const reg2 = await this.getSwRegistrationWithTimeout(3000);
        if (reg2 && reg2.pushManager) {
          sub = await reg2.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: this.urlBase64ToUint8Array(this.VAPID_PUBLIC_KEY)
          });
        } else {
          throw err;
        }
      }
    }
    if (!sub) return false;
    const json = sub.toJSON();
    const st = this.getLocalSubState();
    this.saveLocalSubState({ ...st, pwaEnabled: true, endpoint: json.endpoint });
    const srv = await this.sendSubscribeToServer({
      platform: 'pwa',
      endpoint: json.endpoint,
      keys: json.keys || {}
    });
    return Boolean(srv && srv.ok);
  },

  async sendSubscribeToServer(payload) {
    const ident = this.getCurrentIdentity();
    try {
      const res = await fetch(this.getApiUrl('action=subscribe'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          residentId: ident.residentId,
          role: ident.role,
          blok: ident.blok,
          nama: ident.nama
        })
      });
      if (!res.ok) return { ok: false };
      const data = await res.json();
      if (data?.needsSqlSetup) this._sqlWarning = true;
      return data;
    } catch (e) {
      console.warn('[PushNotif] Subscribe sync skip:', e.message);
      return { ok: false };
    }
  },

  async enableNotifications() {
    if (this.isNativeApk()) {
      const ok = await this.registerNativePush({ silent: false });
      this.refreshWargaCard();
      if (ok) await this.checkAndScheduleTanggal10Reminder();
      else alert('Izin notifikasi ditolak. Silakan aktifkan izin notifikasi RukunKu di Pengaturan Aplikasi HP Anda.');
      return ok;
    }

    if (!('Notification' in window)) {
      alert('Browser Anda belum mendukung fitur Notifikasi sistem. Untuk iPhone, pastikan buka lewat Safari lalu "Add to Home Screen" (iOS 16.4+).');
      return false;
    }

    if (Notification.permission === 'denied') {
      alert('Izin notifikasi sebelumnya diblokir di browser. Buka ikon gembok/setelan di bilah alamat browser -> Izin Situs -> ubah Notifikasi menjadi "Izinkan".');
      return false;
    }

    const perm = await Notification.requestPermission();
    if (perm !== 'granted') {
      this.refreshWargaCard();
      return false;
    }

    let subscribed = false;
    if ('serviceWorker' in navigator && 'PushManager' in window) {
      try {
        subscribed = await this.syncExistingPwaSubscription({ silent: false });
      } catch (e) {
        console.warn('[PushNotif] PushManager subscribe error:', e);
      }
    }

    const st = this.getLocalSubState();
    this.saveLocalSubState({ ...st, pwaEnabled: true });

    await this.showDeviceNotification(
      'Notifikasi RukunKu Aktif! 🔔',
      'Anda akan menerima pengingat Iuran Bulanan (Rp 50.000) & Sosial (Rp 5.000) langsung di HP.'
    );
    await this.checkAndScheduleTanggal10Reminder();
    this.refreshWargaCard();
    return true || subscribed;
  },

  async showDeviceNotification(title, body, url = '/?tab=warga-iuran', extraOpts = {}) {
    if (this.isNativeApk()) {
      const LocalNotifications = window.Capacitor?.Plugins?.LocalNotifications;
      if (LocalNotifications) {
        await this.ensureAndroidChannel();
        await LocalNotifications.schedule({
          notifications: [{
            id: Math.floor(Date.now() % 2147483000),
            title,
            body,
            channelId: 'rukunku_iuran',
            smallIcon: 'ic_stat_icon_config_sample',
            extra: { url }
          }]
        });
        return true;
      }
    }

    if (!('Notification' in window) || Notification.permission !== 'granted') return false;

    const options = {
      body,
      icon: '/assets/icon-192.png',
      badge: '/assets/badge-72.png',
      vibrate: [250, 100, 250],
      renotify: true,
      silent: false,
      tag: extraOpts.tag || ('rukunku-notif-' + Date.now()),
      data: { url }
    };

    if ('serviceWorker' in navigator) {
      try {
        const reg = await this.getSwRegistrationWithTimeout(4000);
        if (reg && typeof reg.showNotification === 'function') {
          await reg.showNotification(title, options);
          return true;
        }
      } catch (e) {
        console.warn('[PushNotif] showNotification error:', e);
      }
    }

    try {
      new Notification(title, options);
      return true;
    } catch {
      return false;
    }
  },

  setTestFeedbackHtml(html) {
    this._lastTestFeedback = html;
    document.querySelectorAll('[data-push-test-feedback]').forEach(el => {
      el.innerHTML = html;
      el.style.display = html ? 'block' : 'none';
    });
  },

  async testLocalNotification() {
    if (this.getPermissionStatus() !== 'granted') {
      return this.enableNotifications();
    }
    this.setTestFeedbackHtml('<span style="color:#0369a1;">⏳ Mengirim notifikasi uji ke bilah HP...</span>');
    const app = window.App;
    const monthlyFee = Number(app?.data?.settings?.iuranWajibBulanan) || 50000;
    const sosialFee = Number(app?.data?.settings?.iuranSosialKematian) || 5000;
    const total = monthlyFee + sosialFee;
    const waktu = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const ok = await this.showDeviceNotification(
      `Uji Notifikasi RukunKu (${waktu}) 🔔`,
      `Pengingat aktif! Iuran Bulanan Rp ${monthlyFee.toLocaleString('id-ID')} + Sosial Rp ${sosialFee.toLocaleString('id-ID')} = Rp ${total.toLocaleString('id-ID')}/bulan.`,
      '/?tab=warga-iuran',
      { tag: 'rukunku-uji-' + Date.now() }
    );
    if (ok) {
      this.setTestFeedbackHtml(
        `<span style="color:#047857; font-weight:600;">✅ Notifikasi uji (${waktu}) telah dikirim ke HP! Tarik bilah atas layar HP untuk melihatnya. Jika tidak berbunyi, cek Setelan HP &gt; Aplikasi &gt; Chrome/RukunKu &gt; Notifikasi.</span>`
      );
    } else {
      this.setTestFeedbackHtml(
        '<span style="color:#dc2626; font-weight:600;">❌ Gagal memunculkan notifikasi sistem. Muat ulang aplikasi atau periksa izin notifikasi HP Anda.</span>'
      );
      alert('Gagal memunculkan notifikasi sistem. Silakan tutup & buka ulang RukunKu lalu coba lagi.');
    }
    return ok;
  },

  async checkAndScheduleTanggal10Reminder() {
    return this.checkAndScheduleMonthlyReminders();
  },

  async checkAndScheduleMonthlyReminders() {
    const app = window.App;
    const state = window.AppState;
    if (!app || state?.currentRole !== 'warga' || !state.currentResidentId) return;

    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth() + 1;
    const curDay = now.getDate();
    const monthNames = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    const curMonthName = monthNames[curMonth - 1];

    const stW = app.getDuesStatus(state.currentResidentId, curYear, curMonth, 'wajib');
    const stS = app.getDuesStatus(state.currentResidentId, curYear, curMonth, 'sosial');
    const isFullyPaid = stW === 'Lunas' && stS === 'Lunas';

    const monthlyFee = Number(app.data?.settings?.iuranWajibBulanan) || 50000;
    const sosialFee = Number(app.data?.settings?.iuranSosialKematian) || 5000;

    // Untuk APK Android (bila digunakan): jadwalkan/batalkan pengingat lokal tanggal 1 bulan berikutnya jam 08:00
    const LocalNotifications = this.isNativeApk() ? window.Capacitor?.Plugins?.LocalNotifications : null;
    const notifScheduleId = curYear * 100 + curMonth;

    if (isFullyPaid) {
      if (LocalNotifications && typeof LocalNotifications.cancel === 'function') {
        try {
          await LocalNotifications.cancel({ notifications: [{ id: notifScheduleId }] });
        } catch {}
      }
      return;
    }

    const parts = [];
    let total = 0;
    if (stW !== 'Lunas') { parts.push(`Bulanan Rp ${monthlyFee.toLocaleString('id-ID')}`); total += monthlyFee; }
    if (stS !== 'Lunas') { parts.push(`Sosial Rp ${sosialFee.toLocaleString('id-ID')}`); total += sosialFee; }
    const msgTitle = curDay >= 10
      ? `Pengingat Iuran RT • Tgl 10 ${curMonthName}`
      : `Tagihan Iuran RT • ${curMonthName} ${curYear}`;
    const msgBody = `Iuran ${curMonthName} ${curYear} (${parts.join(' + ')}) sebesar Rp ${total.toLocaleString('id-ID')} belum tercatat lunas. Ketuk untuk bayar / konfirmasi.`;

    if (LocalNotifications && this.getPermissionStatus() === 'granted') {
      try {
        const nextMonth = curMonth === 12 ? 0 : curMonth;
        const nextYear = curMonth === 12 ? curYear + 1 : curYear;
        const atDate = new Date(nextYear, nextMonth, 1, 8, 0, 0);
        await this.ensureAndroidChannel();
        await LocalNotifications.schedule({
          notifications: [{
            id: notifScheduleId,
            title: msgTitle,
            body: msgBody,
            channelId: 'rukunku_iuran',
            schedule: { at: atDate, allowWhileIdle: true },
            extra: { url: '/?tab=warga-iuran' }
          }]
        });
      } catch (e) {
        console.warn('[PushNotif] Schedule tgl 1 skip:', e);
      }
    }

    // Jika memasuki bulan berjalan (tgl 1 s.d akhir bulan) & belum diingatkan bulan/fase ini -> ingatkan 1x saat warga membuka app
    if (this.getPermissionStatus() === 'granted') {
      const phase = curDay >= 10 ? 'tgl10' : 'tgl1';
      const monthPhaseKey = `${curYear}-${curMonth}-${phase}-${state.currentResidentId}`;
      const lastKey = localStorage.getItem(this.DAILY_LOCAL_REMIND_KEY);
      if (lastKey !== monthPhaseKey) {
        localStorage.setItem(this.DAILY_LOCAL_REMIND_KEY, monthPhaseKey);
        await this.showDeviceNotification(msgTitle, msgBody, '/?tab=warga-iuran', { tag: `rukunku-${curYear}-${curMonth}-${phase}` });
      }
    }
  },

  async fetchLatestWargaNotifications() {
    if (!window.SupabaseSync || !window.SupabaseSync.isConfigured()) return [];
    const ident = this.getCurrentIdentity();
    if (!ident.residentId) return [];

    try {
      const res = await fetch(
        window.SupabaseSync.getRestUrl('rt_notifications?select=*&order=created_at.desc&limit=10'),
        { headers: window.SupabaseSync.getHeaders() }
      );
      if (!res.ok) return [];
      const rows = await res.json();
      if (!Array.isArray(rows)) return [];

      const relevant = rows.filter(n => {
        if (n.target_type === 'all') return true;
        const ids = Array.isArray(n.target_resident_ids) ? n.target_resident_ids.map(String) : [];
        return ids.includes(String(ident.residentId));
      });

      this._inAppNotices = relevant.slice(0, 3);

      // Munculkan banner OS untuk notifikasi baru dari pengurus/petugas yang belum pernah dilihat perangkat ini
      let seen = [];
      try { seen = JSON.parse(localStorage.getItem(this.SEEN_NOTIF_KEY) || '[]'); } catch {}
      const newest = relevant[0];
      if (newest && !seen.includes(newest.id)) {
        seen.unshift(newest.id);
        localStorage.setItem(this.SEEN_NOTIF_KEY, JSON.stringify(seen.slice(0, 30)));
        if (this.getPermissionStatus() === 'granted') {
          await this.showDeviceNotification(newest.title, newest.body);
        }
      }
      this.refreshWargaCard();
      return relevant;
    } catch {
      return [];
    }
  },

  refreshWargaCard() {
    const html = this.buildWargaNotifCardHtml();
    const slot = document.getElementById('wargaPushNotifSlot');
    if (slot) {
      slot.innerHTML = html;
      slot.style.display = html ? '' : 'none';
    }
    const profSlot = document.getElementById('wargaProfileNotifSlot');
    if (profSlot) {
      profSlot.innerHTML = html;
      profSlot.style.display = html ? '' : 'none';
    }
  },

  buildWargaNotifCardHtml() {
    const perm = this.getPermissionStatus();
    const subscribed = this.isSubscribed();

    let noticesHtml = '';
    if (Array.isArray(this._inAppNotices) && this._inAppNotices.length > 0) {
      const top = this._inAppNotices[0];
      const tgl = top.created_at ? new Date(top.created_at).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }) : '';
      noticesHtml = `
        <div class="warga-notif-inbox-item">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:4px;">
            <strong style="font-size:12.5px; color:#9a3412;">📣 ${top.title}</strong>
            <span style="font-size:11px; color:#b45309; white-space:nowrap;">${tgl}</span>
          </div>
          <div style="font-size:12px; color:#7c2d12; line-height:1.45;">${top.body}</div>
        </div>
      `;
    }

    // Jika warga sudah mengaktifkan notifikasi, sembunyikan kartu aktivasi & uji coba agar layar lebih bersih
    if (perm === 'granted') {
      return noticesHtml;
    }

    if (perm === 'denied') {
      return `
        <div class="warga-push-card is-denied">
          <div class="warga-push-card-row">
            <div>
              <div class="warga-push-title">🔕 Notifikasi HP Masih Diblokir</div>
              <div class="warga-push-desc">Buka Setelan Situs / Izin Aplikasi HP &gt; ubah Notifikasi menjadi <strong>Izinkan</strong> agar pengingat otomatis setiap tanggal 1 tidak terlewat.</div>
            </div>
          </div>
          ${noticesHtml}
        </div>
      `;
    }

    if (perm === 'unsupported') {
      return `
        <div class="warga-push-card">
          <div class="warga-push-card-row">
            <div>
              <div class="warga-push-title">📲 Install ke Layar Utama untuk Notifikasi HP</div>
              <div class="warga-push-desc">Jika membuka link dari WhatsApp, pilih titik tiga (⋮) &gt; <strong>Buka di Chrome</strong> (Android) atau buka di <strong>Safari &gt; Share &gt; Tambah ke Layar Utama</strong> (iPhone iOS 16.4+) untuk mengaktifkan notifikasi otomatis setiap tanggal 1.</div>
            </div>
          </div>
          ${noticesHtml}
        </div>
      `;
    }

    return `
      <div class="warga-push-card">
        <div class="warga-push-card-row">
          <div>
            <div class="warga-push-title">🔔 Aktifkan Notifikasi Pengingat Iuran di HP</div>
            <div class="warga-push-desc">Terima pemberitahuan otomatis setiap <strong>tanggal 1</strong> untuk Iuran Bulanan (Rp 50rb) &amp; Sosial (Rp 5rb) walau aplikasi ditutup.</div>
          </div>
          <button type="button" class="btn-teal-pill warga-push-btn" onclick="PushNotif.enableNotifications()">Aktifkan</button>
        </div>
        ${noticesHtml}
      </div>
    `;
  },

  // =========================================================================
  // MODAL PENGIRIM NOTIFIKASI TAGIHAN TGL 10 (UNTUK ADMIN RT & PETUGAS BLOK)
  // =========================================================================
  _subCache: [],
  _statusCache: null,

  getUnpaidTargets({ year, month, jenisFilter = 'all' } = {}) {
    const app = window.App;
    if (!app) return [];
    const curYear = year || window.AppState?.selectedYear || new Date().getFullYear();
    const curMonth = month || window.AppState?.selectedMonth || (new Date().getMonth() + 1);
    const residents = typeof app.getScopedResidents === 'function' ? app.getScopedResidents() : (app.data?.residents || []);
    const monthlyFee = Number(app.data?.settings?.iuranWajibBulanan) || 50000;
    const sosialFee = Number(app.data?.settings?.iuranSosialKematian) || 5000;

    const list = [];
    for (const r of residents) {
      const stW = app.getDuesStatus(r.id, curYear, curMonth, 'wajib');
      const stS = app.getDuesStatus(r.id, curYear, curMonth, 'sosial');
      const unpaidW = stW !== 'Lunas';
      const unpaidS = stS !== 'Lunas';

      let match = false;
      if (jenisFilter === 'wajib') match = unpaidW;
      else if (jenisFilter === 'sosial') match = unpaidS;
      else match = unpaidW || unpaidS;

      if (!match) continue;

      const items = [];
      let total = 0;
      if (unpaidW && (jenisFilter === 'all' || jenisFilter === 'wajib')) {
        items.push(`Bulanan (${Utils.formatRupiah(monthlyFee)})`);
        total += monthlyFee;
      }
      if (unpaidS && (jenisFilter === 'all' || jenisFilter === 'sosial')) {
        items.push(`Sosial (${Utils.formatRupiah(sosialFee)})`);
        total += sosialFee;
      }

      list.push({ resident: r, stW, stS, unpaidW, unpaidS, items, total });
    }
    return list;
  },

  async openPushReminderModal() {
    const app = window.App;
    if (!app) return;
    const role = window.AppState?.currentRole;
    if (role !== 'pengurus' && role !== 'petugas') {
      alert('Fitur kirim pengingat hanya tersedia untuk Admin Pengurus RT & Petugas Penagih.');
      return;
    }

    app.openModal('modalPushReminder');
    this.renderPushReminderBody();

    // Ambil status API & daftar device subscriber secara paralel
    try {
      const [statusRes, subRes] = await Promise.all([
        fetch(this.getApiUrl('action=status')).then(r => r.ok ? r.json() : null).catch(() => null),
        fetch(this.getApiUrl('action=list-subscriptions')).then(r => r.ok ? r.json() : null).catch(() => null)
      ]);
      this._statusCache = statusRes;
      this._subCache = Array.isArray(subRes?.subscriptions) ? subRes.subscriptions : [];
      this.renderPushReminderBody();
    } catch {}
  },

  renderPushReminderBody() {
    const app = window.App;
    const bodyEl = document.getElementById('pushReminderModalBody');
    if (!app || !bodyEl) return;

    const now = new Date();
    const todayDay = now.getDate();
    const curYear = window.AppState?.selectedYear || now.getFullYear();
    const curMonth = window.AppState?.selectedMonth || (now.getMonth() + 1);
    const monthNames = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    const curMonthName = monthNames[curMonth - 1];

    const jenisSelect = document.getElementById('pushReminderJenisFilter');
    const jenisFilter = jenisSelect ? jenisSelect.value : 'all';
    const unpaidList = this.getUnpaidTargets({ year: curYear, month: curMonth, jenisFilter });

    const subMap = new Map();
    (this._subCache || []).forEach(s => {
      if (!s.resident_id) return;
      const arr = subMap.get(String(s.resident_id)) || [];
      arr.push(s.platform || 'pwa');
      subMap.set(String(s.resident_id), arr);
    });

    const dateBanner = `
      <div style="background:#f0fdfa; border:1px solid #5eead4; color:#115e59; border-radius:12px; padding:10px 14px; font-size:12.5px; margin-bottom:12px;">
        <strong>📅 Jadwal Otomatis Tanggal 1 &amp; Kirim Manual Kapan Saja:</strong><br>
        Sistem otomatis mengirim pengingat iuran setiap <strong>tanggal 1 (08.00 WIB)</strong> dan susulan tanggal 10 ke HP warga yang belum lunas. Pengurus &amp; Petugas juga dapat langsung mengirim notifikasi pembayaran kapan saja lewat menu ini sebagai alternatif selain WhatsApp.
      </div>`;

    let sqlNotice = '';
    if (this._statusCache && this._statusCache.needsSqlSetup) {
      sqlNotice = `
        <div style="background:#fff1f2; border:1px solid #fda4af; color:#9f1239; border-radius:12px; padding:10px 14px; font-size:12px; margin-bottom:12px;">
          <strong>⚠️ Tabel Push Notification belum dibuat di Supabase:</strong> Jalankan 1x skema SQL di Supabase SQL Editor agar subscription PWA & APK tersimpan permanen.
          <div style="margin-top:6px;">
            <button type="button" class="btn-outline-pill" style="padding:4px 12px; font-size:11.5px; border-color:#be123c; color:#be123c;" onclick="PushNotif.copySqlSetup()">📋 Salin Skema SQL Supabase</button>
          </div>
        </div>
      `;
    }

    const defaultTitle = `Pengingat Iuran RT • ${curMonthName} ${curYear}`;
    const titleVal = document.getElementById('pushReminderTitleInput')?.value || defaultTitle;

    const listRowsHtml = unpaidList.length === 0
      ? `<div style="text-align:center; padding:22px; color:#059669; font-weight:700;">🎉 Semua KK di cakupan Anda sudah lunas Iuran Bulanan &amp; Iuran Sosial ${curMonthName} ${curYear}!</div>`
      : unpaidList.map(item => {
          const plats = subMap.get(String(item.resident.id)) || [];
          const badges = [];
          if (plats.includes('pwa')) badges.push('<span class="push-dev-badge is-pwa">✅ Push HP Aktif (PWA)</span>');
          if (plats.includes('android')) badges.push('<span class="push-dev-badge is-apk">✅ Push HP Aktif (APK)</span>');
          if (badges.length === 0) badges.push('<span class="push-dev-badge is-inapp">ℹ️ Warga belum aktifkan notif HP (masuk ke Inbox Aplikasi)</span>');
          return `
            <div class="push-target-row">
              <div style="min-width:0;">
                <div style="font-weight:700; font-size:13px; color:#0f172a;">
                  ${item.resident.nama} <span class="badge-block">${item.resident.blok}/${item.resident.noRumah}</span>
                </div>
                <div style="font-size:11.5px; color:#64748b; margin-top:2px;">
                  Belum: ${item.items.join(' + ')} • <strong>${Utils.formatRupiah(item.total)}</strong>
                </div>
                <div style="display:flex; flex-wrap:wrap; gap:4px; margin-top:4px;">${badges.join('')}</div>
              </div>
              <button type="button" class="btn-outline-pill" style="padding:6px 12px; font-size:11.5px; white-space:nowrap; border-color:#0d9488; color:#0f766e; font-weight:700;" onclick="PushNotif.sendToTargets(['${item.resident.id}'])">
                🔔 Kirim
              </button>
            </div>
          `;
        }).join('');

    bodyEl.innerHTML = `
      ${dateBanner}
      ${sqlNotice}
      <div class="form-row" style="margin-bottom:10px;">
        <div class="form-group">
          <label class="form-label">Filter Tagihan Belum Lunas (${curMonthName} ${curYear})</label>
          <select id="pushReminderJenisFilter" class="form-control" onchange="PushNotif.renderPushReminderBody()">
            <option value="all" ${jenisFilter === 'all' ? 'selected' : ''}>Bulanan &amp; Sosial (${unpaidList.length} KK)</option>
            <option value="wajib" ${jenisFilter === 'wajib' ? 'selected' : ''}>Belum Iuran Bulanan (Rp 50rb)</option>
            <option value="sosial" ${jenisFilter === 'sosial' ? 'selected' : ''}>Belum Iuran Sosial (Rp 5rb)</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Judul Notifikasi HP</label>
          <input type="text" id="pushReminderTitleInput" class="form-control" value="${titleVal.replace(/"/g, '&quot;')}">
        </div>
      </div>

      <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:8px; font-size:12px; color:#475569;">
        <span><strong>Daftar KK Belum Bayar (${unpaidList.length}):</strong></span>
        <button type="button" class="btn-outline-pill" style="padding:4px 10px; font-size:11px;" onclick="PushNotif.enableNotifications()">
          🔔 Aktifkan Notif di HP Saya
        </button>
      </div>

      <div id="pushTargetScrollList" style="max-height:270px; overflow-y:auto; padding-right:2px;">
        ${listRowsHtml}
      </div>

      <div id="pushSendFeedback" style="margin-top:10px; font-size:12px;"></div>
    `;

    const sendAllBtn = document.getElementById('btnSendAllPushTgl10');
    if (sendAllBtn) {
      sendAllBtn.disabled = unpaidList.length === 0;
      sendAllBtn.innerHTML = `🔔 Kirim Notif ke ${unpaidList.length} KK Belum Bayar`;
    }
  },

  copySqlSetup() {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(this.SQL_SETUP_SNIPPET).then(() => {
        alert('✅ Skema SQL berhasil disalin! Silakan tempel (Paste) lalu klik Run di Supabase SQL Editor Anda.');
      }).catch(() => alert(this.SQL_SETUP_SNIPPET));
    } else {
      alert(this.SQL_SETUP_SNIPPET);
    }
  },

  async sendToTargets(onlyResidentIds = null) {
    const app = window.App;
    const now = new Date();
    const todayDay = now.getDate();

    const curYear = window.AppState?.selectedYear || now.getFullYear();
    const curMonth = window.AppState?.selectedMonth || (now.getMonth() + 1);
    const monthNames = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    const curMonthName = monthNames[curMonth - 1];
    const jenisFilter = document.getElementById('pushReminderJenisFilter')?.value || 'all';

    let items = this.getUnpaidTargets({ year: curYear, month: curMonth, jenisFilter });
    if (Array.isArray(onlyResidentIds) && onlyResidentIds.length > 0) {
      const setIds = new Set(onlyResidentIds.map(String));
      items = items.filter(it => setIds.has(String(it.resident.id)));
    }

    if (items.length === 0) {
      alert('Tidak ada KK yang memenuhi target pengiriman notifikasi.');
      return;
    }

    const customTitle = (document.getElementById('pushReminderTitleInput')?.value || '').trim() ||
      `Pengingat Iuran RT • ${curMonthName} ${curYear}`;

    const targets = items.map(it => ({
      residentId: it.resident.id,
      title: customTitle,
      body: `Yth. Bpk/Ibu ${it.resident.nama} (${it.resident.blok}/${it.resident.noRumah}), hingga tgl ${todayDay} ${curMonthName} ${curYear} belum ada pembayaran ${it.items.join(' + ')} total ${Utils.formatRupiah(it.total)}. Mohon segera diselesaikan.`
    }));

    const feedbackEl = document.getElementById('pushSendFeedback');
    if (feedbackEl) {
      feedbackEl.innerHTML = '<div style="color:#0369a1; font-weight:600;">⏳ Mengirim notifikasi push ke perangkat warga...</div>';
    }

    try {
      const res = await fetch(this.getApiUrl('action=send'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: customTitle,
          body: `Pengingat Iuran RT bulan ${curMonthName} ${curYear}: ${items.length} KK tercatat belum lunas Iuran Bulanan/Sosial.`,
          url: '/?tab=warga-iuran',
          kategori: todayDay >= 10 ? 'tgl10_reminder' : 'tagihan_iuran',
          residentIds: items.map(it => it.resident.id),
          targets,
          periodeBulan: curMonth,
          periodeTahun: curYear,
          sentBy: window.AppState?.currentUser?.nama || (window.AppState?.currentRole === 'petugas' ? 'Petugas Penagih' : 'Pengurus RT'),
          sentRole: window.AppState?.currentRole || 'pengurus'
        })
      });
      const result = await res.json();

      if (result?.needsSqlSetup) {
        if (feedbackEl) {
          feedbackEl.innerHTML = '<div style="color:#be123c; font-weight:700;">❌ Tabel Supabase rt_push_subscriptions & rt_notifications belum dibuat. Klik "Salin Skema SQL Supabase" di atas lalu Run di Supabase SQL Editor.</div>';
        }
        return;
      }

      if (result?.ok) {
        const pwaSent = result.pwaSent || 0;
        const pwaTargeted = result.pwaTargeted || 0;
        const fcmSent = result.fcmSent || 0;
        const fcmTargeted = result.fcmTargeted || 0;
        const hintHtml = (pwaSent + fcmSent) === 0
          ? '<div style="margin-top:6px; font-size:11.5px; color:#9a3412;">💡 <strong>Info:</strong> Status warga tersebut masih <em>belum aktifkan notif HP</em>, sehingga pesan hanya masuk ke Inbox di dalam aplikasi. Minta warga membuka aplikasi RukunKu di HP-nya 1x (dengan notifikasi diizinkan) agar status berubah menjadi <strong>Push HP Aktif</strong>.</div>'
          : '';
        const msg = `✅ Notifikasi dikirim untuk <strong>${items.length} KK</strong>! ` +
          `(Push HP PWA terkirim: <strong>${pwaSent}/${pwaTargeted}</strong>, ` +
          `Push APK: <strong>${fcmSent}/${fcmTargeted}</strong>, tersimpan di inbox aplikasi warga).${hintHtml}`;
        if (feedbackEl) {
          feedbackEl.innerHTML = `<div style="background:#ecfdf5; border:1px solid #6ee7b7; color:#065f46; padding:10px 12px; border-radius:10px;">${msg}</div>`;
        }
      } else {
        throw new Error(result?.message || 'Gagal mengirim notifikasi.');
      }
    } catch (err) {
      if (feedbackEl) {
        feedbackEl.innerHTML = `<div style="color:#dc2626; font-weight:600;">❌ ${err.message}</div>`;
      }
    }
  }
};

window.PushNotif = PushNotif;
