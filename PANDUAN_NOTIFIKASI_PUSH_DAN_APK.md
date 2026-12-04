# Panduan Notifikasi Push HP (PWA & APK Android) — RukunKu

Fitur notifikasi pengingat **Iuran Bulanan (Rp 50.000)** & **Iuran Sosial (Rp 5.000)** serta pengiriman notifikasi oleh **Admin / Petugas jika sampai tanggal 10 belum ada pembayaran** sudah terpasang di kode RukunKu untuk **PWA** dan **Capacitor APK Android**.

---

## 1. Setup 1x di Supabase SQL Editor (Wajib untuk Simpan Perangkat & Riwayat Push)

1. Buka [Supabase Dashboard](https://supabase.com/dashboard) → pilih project **tiaracandi-source** (`jzskyaftklluymxjnxwy`).
2. Masuk ke menu **SQL Editor** → klik **New query**.
3. Copy isi file `supabase/push_notifications_schema.sql` lalu klik **Run**.
   *(File ini membuat tabel `rt_push_subscriptions` dan `rt_notifications` beserta policy & publikasi Realtime).*

---

## 2. Cara Kerja di PWA (Install dari Browser Chrome / Safari)

- Warga membuka **https://rukunku-ptc3.vercel.app/** (lebih disarankan setelah klik **Install Aplikasi / Tambahkan ke Layar Utama**).
- Di halaman utama Dashboard Warga maupun menu **Profil**, ketuk tombol **Aktifkan** pada kartu **Notifikasi Pengingat Iuran di HP**.
- Khusus **iPhone / iPad (`iOS 16.4+`)**: warga wajib mengetuk **Share → Tambah ke Layar Utama (Add to Home Screen)** di Safari terlebih dahulu, lalu buka RukunKu dari ikon beranda sebelum menekan **Aktifkan**.
- **VAPID Keys Web Push** sudah dikonfigurasi di Vercel Environment Variables (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`).
- **Otomatis Tanggal 10:** `vercel.json` menjalankan Cron `/api/push?action=cron-tgl10` setiap **tanggal 10 pukul 08.00 WIB** untuk menembakkan Web Push & FCM ke KK yang belum melunasi Bulanan/Sosial.
- **Manual oleh Admin & Petugas:** Dari menu **Iuran** atau **Dashboard**, klik tombol **`🔔 Kirim Notif Tgl 10`** (`#modalPushReminder`) untuk mengirim notifikasi ke semua KK belum bayar (atau per KK/blok).

---

## 3. Cara Build APK Android dengan Push Notification Native (FCM + LocalNotifications)

Kode sisi aplikasi sudah siap di `js/push-notif.js`, `package.json` (`@capacitor/push-notifications` & `@capacitor/local-notifications`), dan `capacitor.config.json`. Karena kompilasi `.apk` membutuhkan **Android Studio / Java JDK + Firebase `google-services.json`**, ikuti langkah berikut di komputer yang terpasang Android Studio:

### A. Siapkan Firebase Cloud Messaging (FCM)
1. Buat project gratis di [Firebase Console](https://console.firebase.google.com/).
2. Tambahkan aplikasi **Android** dengan Package Name: `id.rukunku.tiaracandi3` (sesuai `capacitor.config.json`).
3. Download **`google-services.json`**.
4. *(Untuk kirim push saat APK ditutup)* Di Firebase Console → **Project Settings → Service Accounts** → klik **Generate new private key** (JSON), lalu simpan ke Vercel Environment Variables dengan nama **`FIREBASE_SERVICE_ACCOUNT_JSON`**.

### B. Generate & Build APK
Jalankan perintah di folder `d:\ANTIGRAFITY\RukunKu`:
```bash
npm install
npm run cap:init-android   # Membuat folder android/ dan sync www
```
*(Jika folder `android/` sudah pernah dibuat, cukup jalankan `npm run cap:sync`.)*

Lalu:
1. Salin file `google-services.json` ke `android/app/google-services.json`.
2. Pastikan di `android/app/src/main/AndroidManifest.xml` terdapat permission:
   ```xml
   <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
   ```
3. Buka Android Studio (`npm run cap:open`) → **Build → Build Bundle(s) / APK(s) → Build APK(s)**.

> **Catatan:** Di dalam APK Android, **pengingat lokal tanggal 10 jam 08.00** juga otomatis dijadwalkan melalui `@capacitor/local-notifications` selama warga sudah mengaktifkan izin notifikasi, bahkan tanpa koneksi server FCM sekalipun.
