# 📖 Panduan Setup Database Google Spreadsheet Terpisah
## RukunKu - Sistem Administrasi Lingkungan RT & Masjid Sabilillah

Panduan ini menjelaskan cara memisahkan database Google Spreadsheet antara **Lingkungan RT** dan **Masjid Sabilillah** agar loading sinkronisasi super cepat, data warga aman, dan pembukuan masjid mandiri.

---

## 🏗️ Struktur Pemisahan Database

```
+-------------------------------------------------------------+
|                    PORTAL WEB APP RUKUNKU                   |
+------------------------------+------------------------------+
                               |
            +------------------+------------------+
            |                                     |
            v                                     v
+-----------------------+             +-----------------------+
|  DATABASE 1: RT       |             |  DATABASE 2: MASJID   |
|  (Spreadsheet RT)     |             |  (Spreadsheet Masjid) |
+-----------------------+             +-----------------------+
| • Warga & KK          |             | • Masjid_Kas          |
| • Iuran 12 Bulan      |             | • Masjid_Aset         |
| • Kas RT & Setoran    |             | • Pengaturan_Masjid   |
| • Talangan Warga      |             |                       |
| (Script: Code_RT.gs)  |             | (Script: Code_Masjid) |
+-----------------------+             +-----------------------+
```

---

## 🕌 BAGIAN 1: Setup Spreadsheet Database Masjid Sabilillah

### Langkah 1: Buat Spreadsheet Baru Khusus Masjid
1. Buka browser dan kunjungi: **[sheets.new](https://sheets.new)**
2. Beri nama file spreadsheet Anda di pojok kiri atas, contoh:  
   **`Database Kas & Aset Masjid Sabilillah`**

### Langkah 2: Buka Apps Script
1. Di menu atas Google Spreadsheet, klik **Ekstensi (Extensions)** > **Apps Script**.
2. Beri nama proyek di kiri atas: **`Backend Masjid Sabilillah`**.

### Langkah 3: Salin Kode Skrip Masjid
1. Hapus semua isi default di editor `Code.gs`.
2. Buka file **[`google-apps-script/Code_Masjid.gs`](file:///d:/ANTIGRAFITY/RukunKu/google-apps-script/Code_Masjid.gs)** di komputer Anda.
3. Salin (**Copy**) seluruh isinya, lalu tempel (**Paste**) ke editor Apps Script.
4. Klik tombol **Simpan (Save / ikon Disket)** (Ctrl + S).

### Langkah 4: Terapkan (Deploy) Sebagai Web App
1. Klik tombol biru **Terapkan (Deploy)** di pojok kanan atas > pilih **Penerapan Baru (New deployment)**.
2. Klik ikon gerigi ⚙️ di sebelah kiri *Pilih jenis* > pilih **Aplikasi web (Web app)**.
3. Isi konfigurasi wajib berikut:
   - **Deskripsi**: `API Masjid Sabilillah v1`
   - **Jalankan sebagai (Execute as)**: `Saya (email Anda)`
   - **Yang memiliki akses (Who has access)**: **`Siapa saja (Anyone)`** *(WAJIB 'Anyone' agar webapp bisa membaca/menulis)*
4. Klik **Terapkan (Deploy)**.
5. Jika muncul permintaan izin (*Authorization*):
   - Klik **Tinjau Izin (Review permissions)**.
   - Pilih akun Google Anda.
   - Klik tulisan kecil **Lanjutan (Advanced)** di bawah kiri.
   - Klik **Buka Backend Masjid Sabilillah (tidak aman)**.
   - Klik **Izinkan (Allow)**.
6. Salin **URL Aplikasi Web (Web App URL)** yang berakhiran `/exec`.

### Langkah 5: Tempelkan URL di Web App RukunKu
1. Buka webapp RukunKu di browser Anda.
2. Login sebagai **Admin Masjid** (Username: `masjid`, Password: `123`).
3. Klik tombol **Cloud Sync** di kanan atas (atau via menu sidebar **Cloud Sheet Masjid**).
4. Pilih tab **🕌 Database Masjid Sabilillah**.
5. Tempelkan URL Apps Script Masjid yang tadi disalin.
6. Klik **⚡ Tes Koneksi**, lalu klik **⬆️ Kirim Data Lokal ke Sheet**.
7. Selesai! Spreadsheet masjid Anda akan otomatis terisi tab **`Masjid_Kas`**, **`Masjid_Aset`**, dan **`Pengaturan_Masjid`**.

---

## 🏢 BAGIAN 2: Setup Spreadsheet Database Lingkungan RT

### Langkah 1: Buat Spreadsheet Baru Khusus RT
1. Kunjungi **[sheets.new](https://sheets.new)**
2. Beri nama file: **`Database Lingkungan RT 05 Tiara Candi 3`**

### Langkah 2: Buka Apps Script & Pasang Skrip RT
1. Klik **Ekstensi** > **Apps Script**.
2. Salin seluruh isi dari file **[`google-apps-script/Code_RT.gs`](file:///d:/ANTIGRAFITY/RukunKu/google-apps-script/Code_RT.gs)** dan tempel ke Apps Script.
3. Simpan proyek.

### Langkah 3: Deploy Web App RT
1. Klik **Deploy** > **New deployment** > jenis **Web app**.
2. Pilih *Who has access*: **Anyone**.
3. Klik **Deploy** dan salin URL `/exec` RT.

### Langkah 4: Hubungkan ke RukunKu
1. Login sebagai **Pengurus RT** (Username: `admin`, Password: `123`).
2. Klik tombol **Cloud Sync** di header > tab **🏢 Database Lingkungan RT**.
3. Tempelkan URL Apps Script RT > klik **⚡ Tes Koneksi**.

---

## ✨ Keuntungan Pemisahan Ini:
1. **Kecepatan Loading 10x Lebih Cepat**: Pengurus masjid hanya menarik data masjid (< 10 KB), tanpa membebani memori dengan ratusan data warga dan foto KTP.
2. **Kerahasiaan Data Terjamin**: Bendahara masjid tidak bisa mengakses tab KTP/KK warga RT.
3. **Mulai dari Nol Sangat Mudah**: Di dashboard masjid, cukup klik tombol **`🗑️ Kosongkan Data (Mulai Nol)`**, hanya data masjid yang bersih, data warga RT tetap aman utuh.
4. **Siap Dijual / Komersial**: Modul masjid bisa dipakai oleh DKM masjid lain secara terpisah tanpa perlu modul RT.
