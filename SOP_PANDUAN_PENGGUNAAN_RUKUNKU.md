# STANDAR OPERASIONAL PROSEDUR (SOP)
## PANDUAN PENGGUNAAN SISTEM MANAJEMEN LINGKUNGAN TERPADU RUKUNKU
**Lingkungan: RT 05 / RW 02 - Perumahan Tiara Candi 3**  
*Versi Dokumen: 2.5 (Revisi Sistem Google-Style & Supabase Cloud PostgreSQL)*  
*Tanggal Berlaku: 2026*

---

```mermaid
flowchart TD
    Start([Pengguna Mengakses RukunKu]) --> Login[Halaman Masuk Terpadu Google-Style]
    Login --> Detect{Sistem Auto-Detect Identitas & Peran}
    
    Detect -->|admin / 123| RolePengurus[🛡️ Dashboard Pengurus & Bendahara RT]
    Detect -->|Akun Petugas| RolePetugas[📋 Portal Petugas Penagih Blok]
    Detect -->|masjid / 123| RoleMasjid[🕌 Dashboard DKM Masjid Sabilillah]
    Detect -->|No WA / NIK Warga| RoleWarga[👨‍👩‍👧‍👦 Portal Warga Mandiri]
    
    RolePengurus --> OpsPengurus[Kelola Warga, Matriks Iuran 12 Bulan, Kas Masuk/Keluar, Verifikasi Pembayaran, Cetak LPJ PDF]
    RolePetugas --> OpsPetugas[Penagihan Lapangan Door-to-Door, Kas di Tangan, Setor Kas ke Bendahara]
    RoleMasjid --> OpsMasjid[Pencatatan Infaq/Jumat, Pengeluaran Masjid, Inventarisasi Aset Fisik]
    RoleWarga --> OpsWarga[Cek Status Tagihan, Konfirmasi Bayar Transfer/QRIS/Tunai, Cetak Kwitansi, Biodata Keluarga]
    
    OpsPengurus <--> Cloud[(Database Cloud Supabase & Local Cache)]
    OpsPetugas <--> Cloud
    OpsMasjid <--> Cloud
    OpsWarga <--> Cloud
```

---

## DAFTAR ISI
1. [BAB I: KETENTUAN UMUM & MATRIKS HAK AKSES](#bab-i-ketentuan-umum--matriks-hak-akses)
2. [BAB II: SOP AUTENTIKASI & MANAJEMEN AKUN](#bab-ii-sop-autentikasi--manajemen-akun)
3. [BAB III: SOP PENGURUS RT & BENDAHARA UMUM (SUPER ADMIN)](#bab-iii-sop-pengurus-rt--bendahara-umum-super-admin)
4. [BAB IV: SOP PETUGAS PENAGIH BLOK (KOLEKTOR LAPANGAN)](#bab-iv-sop-petugas-penagih-blok-kolektor-lapangan)
5. [BAB V: SOP WARGA LINGKUNGAN (PELAYANAN MANDIRI)](#bab-v-sop-warga-lingkungan-pelayanan-mandiri)
6. [BAB VI: SOP DKM MASJID SABILILLAH (MANAJEMEN MASJID)](#bab-vi-sop-dkm-masjid-sabilillah-manajemen-masjid)
7. [BAB VII: SOP PEMELIHARAAN SISTEM & DATABASE CLOUD](#bab-vii-sop-pemeliharaan-sistem--database-cloud)
8. [BAB VIII: LAMPIRAN KREDENSIAL & FORMAT PESAN RESMI](#bab-viii-lampiran-kredensial--format-pesan-resmi)

---

## BAB I: KETENTUAN UMUM & MATRIKS HAK AKSES

### 1.1 Latar Belakang & Tujuan
Aplikasi **RukunKu** adalah sistem aplikasi web responsif terintegrasi yang dirancang untuk mewujudkan:
1. **Transparansi Mutlak**: Seluruh perputaran dana kas RT dan kas Masjid tercatat secara *real-time* dan dapat diaudit secara terbuka oleh warga.
2. **Ketertiban Kas & Akuntabilitas**: Menghilangkan risiko selisih dana kas fisik di tangan penagih melalui sistem kunci status lunas (*locked status*) dan serah terima kas bertingkat.
3. **Kemudahan Layanan Warga**: Memberikan kemudahan bagi warga untuk mengecek iuran rumah, membayar via transfer/QRIS/tunai, mencetak kwitansi digital mandiri, serta memperbarui berkas kependudukan (KK & KTP) tanpa birokrasi manual yang rumit.

### 1.2 Matriks Peran Pengguna (Role-Based Access Control)

| Menu & Fitur | Pengurus RT / Bendahara | Petugas Penagih Blok | Warga Lingkungan | DKM Masjid Sabilillah |
| :--- | :---: | :---: | :---: | :---: |
| **Login Google-Style Auto-Detect** | ✅ Akses Penuh | ✅ Akses Penuh | ✅ Akses Penuh | ✅ Akses Penuh |
| **Pendaftaran Akun Warga Mandiri** | ✅ | ❌ | ✅ | ❌ |
| **Dashboard Keuangan RT & Grafik Arus Kas** | ✅ Lengkap + Input | ✅ Khusus Blok | ✅ Transparansi Baca | ❌ |
| **Manajemen Data Warga (CRUD KK & Anggota)** | ✅ Semua Blok | ❌ (Hanya Baca) | ❌ (Hanya Profil Sendiri) | ❌ |
| **Matriks Iuran 12 Bulan (Checklist Lunas)** | ✅ Semua Blok | ✅ Khusus Blok Tugas | ❌ (Hanya Riwayat Rumah) | ❌ |
| **Buka Kunci (Unlock) Status Lunas** | ✅ Berwenang Penuh | ❌ (Wajib Izin Admin) | ❌ | ❌ |
| **Verifikasi Pembayaran Transfer/Tunai Warga** | ✅ Validasi & Approve | ❌ | ❌ (Pengajuan) | ❌ |
| **Pencatatan Kas Masuk & Keluar RT** | ✅ | ❌ | ❌ | ❌ |
| **Pencatatan Kasbon / Talangan Darurat** | ✅ | ❌ | ❌ | ❌ |
| **Manajemen Petugas Penagih Blok** | ✅ | ❌ | ❌ | ❌ |
| **Serah Terima Kas Blok ke Kas Utama RT** | ✅ Verifikasi Penerimaan | ✅ Buat Setoran | ❌ | ❌ |
| **Cetak LPJ Keuangan Resmi (PDF 1-Klik)** | ✅ Unduh & Cetak | ❌ | ❌ | ❌ |
| **Cetak Kwitansi Iuran Digital** | ✅ Semua Warga | ✅ Warga Blok Tugas | ✅ Rumah Sendiri | ❌ |
| **Biodata Keluarga & Upload KK/KTP** | ✅ Verifikasi Berkas | ❌ | ✅ Unggah Mandiri | ❌ |
| **Dashboard Kas & Aset Masjid Sabilillah** | ❌ (Terpisah) | ❌ | ✅ Transparansi Baca | ✅ Akses Penuh |
| **Pengaturan RT & Sinkronisasi Supabase** | ✅ | ❌ | ❌ | ❌ |

---

## BAB II: SOP AUTENTIKASI & MANAJEMEN AKUN

```mermaid
sequenceDiagram
    autonumber
    actor User as Pengguna (Warga / Petugas / Pengurus / Takmir)
    participant UI as Halaman Masuk Google-Style
    participant System as Mesin Autentikasi Cerdas
    participant DB as Database (LocalStorage & Supabase)

    User->>UI: Input WhatsApp / NIK / Username & Password
    User->>UI: Klik Tombol "Masuk"
    UI->>System: loginSubmit(identifier, password)
    System->>DB: Validasi Kredensial & Deteksi Role
    alt Kredensial Pengurus (admin)
        System-->>UI: Role: 'pengurus'
        UI->>User: Buka Dashboard Ketua RT & Bendahara Umum
    else Kredensial Petugas Blok
        System-->>UI: Role: 'petugas'
        UI->>User: Buka Lembar Tagihan Blok Tugas & Kas di Tangan
    else Kredensial Masjid (masjid / takmir)
        System-->>UI: Role: 'admin_masjid'
        UI->>User: Buka Dashboard Keuangan & Aset Masjid Sabilillah
    else Kredensial Warga (NIK / No. WA)
        System-->>UI: Role: 'warga'
        UI->>User: Buka Portal Warga Mandiri & Status Tagihan Rumah
    else Kredensial Tidak Cocok
        System-->>User: Tampilkan Peringatan Spesifik (Password Salah / Akun Belum Terdaftar)
    end
```

### 2.1 Alur Masuk Sistem (Login)
1. Buka aplikasi RukunKu pada peramban (*Google Chrome / Safari / Edge*).
2. Sistem akan menampilkan kartu masuk bergaya **Google Sign-In**:
   - Logo RukunKu dan informasi lingkungan (*RT 05 / RW 02 Perum Tiara Candi 3*).
   - Judul: **Masuk** | Sub-judul: **Gunakan Akun RukunKu Anda**.
3. **Kolom Identitas Akun**:
   - Masukkan **Username**, **Nomor WhatsApp**, atau **16 Digit NIK**.
4. **Kolom Password**:
   - Masukkan kata sandi akun Anda. Gunakan tombol mata (👁️) di sisi kanan untuk memeriksa ketepatan karakter sandi.
5. Klik tombol utama **"Masuk"**.
6. Sistem di belakang layar secara otomatis mendeteksi tingkat wewenang Anda tanpa perlu memilih kartu peran manual:
   - Jika Anda Pengurus RT ➡️ Otomatis membuka Dashboard Pengurus.
   - Jika Anda Petugas Penagih ➡️ Otomatis membuka Portal Penagihan Blok.
   - Jika Anda Admin Masjid ➡️ Otomatis membuka Dashboard Masjid.
   - Jika Anda Warga Lingkungan ➡️ Otomatis membuka Portal Warga Rumah Anda.

### 2.2 Alur Pendaftaran Warga Baru ("Buat Akun")
> [!NOTE]
> Prosedur ini digunakan bagi warga baru yang belum didaftarkan oleh Pengurus RT agar dapat langsung memiliki akun portal warga mandiri.

1. Pada halaman masuk, klik tautan teks **"Buat akun"** di pojok kiri bawah kartu.
2. Sistem akan beralih ke formulir **"Buat Akun RukunKu"**:
   - **Nama Lengkap Kepala Keluarga (KK)\***: Masukkan nama kepala keluarga sesuai KTP (contoh: *Bpk. Hendra Pratama*).
   - **Nomor WhatsApp Aktif\***: Nomor WA yang dapat menerima pesan konfirmasi (contoh: `081234567890`).
   - **Status Hunian**: Pilih salah satu (*Pemilik Tetap, Kontrak / Sewa, Kos*).
   - **Pilihan Blok Rumah\***: Pilih blok perumahan dari daftar dropdown (*Blok A s/d Blok H*).
   - **Nomor Rumah\***: Masukkan nomor unit rumah (contoh: `18` atau `12A`).
   - **NIK Kepala Keluarga (16 Digit)\***: Masukkan nomor NIK kepala keluarga.
   - **Nomor Kartu Keluarga (No KK)**: Bersifat opsional, dapat dilengkapi nanti.
   - **Buat Password\***: Minimal 6 karakter demi keamanan akun.
   - **Ulangi Password\***: Masukkan ulang password yang sama persis.
3. Klik tombol **"Daftar Akun"**.
4. Sistem akan melakukan validasi:
   - Mencegah duplikasi NIK atau nomor WhatsApp.
   - Otomatis mencatat Kepala Keluarga ke dalam daftar warga dan matriks iuran 12 bulan.
   - Otomatis melakukan sinkronisasi data ke cloud database Supabase.
5. Pengguna akan langsung diarahkan masuk ke Dashboard Warga dan dapat melengkapi anggota keluarga di menu **Biodata Keluarga**.

---

## BAB III: SOP PENGURUS RT & BENDAHARA UMUM (SUPER ADMIN)

```mermaid
flowchart LR
    A[Pengurus Masuk Sistem] --> B[Kelola Master Data Warga]
    A --> C[Pencatatan Kas Masuk / Keluar RT]
    A --> D[Matriks Iuran 12 Bulan]
    A --> E[Verifikasi Pembayaran Transfer/Tunai Warga]
    A --> F[Verifikasi Setoran Kas Petugas Blok]
    A --> G[Cetak Laporan LPJ PDF 1-Klik]
    
    E -->|Disetujui| D
    F -->|Diterima| C
    C --> G
    D --> G
```

### 3.1 Pengaturan Profil Lingkungan & Rekening Kas
1. Buka menu samping (sidebar): **Pengaturan RT**.
2. Periksa dan perbarui data lingkungan:
   - Nama RT / RW (*RT 05 / RW 02*).
   - Nama Perumahan (*Perumahan Tiara Candi 3*).
   - Susunan Pejabat: Nama Ketua RT, Bendahara, dan Sekretaris.
   - **Nominal Iuran Wajib Bulanan**: Contoh `Rp 50.000` / bulan.
   - **Nomor Rekening Kas RT**: Contoh *BCA 123-456-7890 a.n Kas RT 05*.
   - **QRIS RT**: Tautan gambar atau kode QRIS lingkungan untuk pembayaran digital warga.
3. Klik tombol **Simpan Pengaturan Lingkungan**.

### 3.2 Prosedur Manajemen Data Kependudukan (Warga RT)
1. Buka menu: **Data Warga**.
2. **Menambah Warga Baru Secara Manual**:
   - Klik tombol **"+ Tambah Warga Baru"**.
   - Isi identitas KK: Nama, NIK, No KK, Blok, Nomor Rumah, Nomor WhatsApp, dan Status Hunian.
   - Klik **Simpan Data Warga**. Sistem otomatis membuat ID unik (contoh: `W-021`) dan menyiapkan lembar iuran 12 bulan warga tersebut.
3. **Mengedit Data Warga**:
   - Cari nama warga melalui kolom pencarian atau filter blok.
   - Klik tombol pensil (✏️) pada baris warga yang bersangkutan.
   - Lakukan koreksi, lalu klik **Simpan Perubahan**.
4. **Verifikasi Anggota Keluarga & KTP Warga**:
   - Klik tombol detail pada baris warga untuk melihat pratinjau kartu keluarga, anggota keluarga yang tinggal serumah, serta foto scan KTP/KK yang diunggah warga.

### 3.3 Pencatatan Transaksi Keuangan Kas RT
1. Klik tombol **"+ Catat Kas"** (atau floating action button di mobile).
2. **Pencatatan Kas Masuk (Penerimaan)**:
   - Pilih jenis: **Kas Masuk**.
   - Pilih Kategori: *Iuran Bulanan, Iuran Sosial, Donasi Warga, Pengembalian Talangan, Kas Awal, atau Penerimaan Lainnya*.
   - Masukkan nominal dana dalam Rupiah.
   - Masukkan tanggal transaksi dan keterangan peruntukan.
   - Pilih metode pembayaran (*Kas Tunai, Transfer BCA, QRIS*).
   - Unggah foto nota/struk bukti transaksi fisik jika tersedia.
   - Klik **Simpan Transaksi Kas**.
3. **Pencatatan Kas Keluar (Pengeluaran Operasional)**:
   - Pilih jenis: **Kas Keluar**.
   - Pilih Kategori: *Honor Satpam/Keamanan, Kebersihan & Armada Sampah DLHK, Penerangan Jalan & Fasum, Konsumsi Kerja Bakti, Santunan Duka, atau Perawatan Lingkungan*.
   - Masukkan nominal pengeluaran dan nama pihak penerima (*vendor/petugas*).
   - Unggah nota bon/kuitansi pembelian barang/jasa.
   - Klik **Simpan Transaksi Kas**. Saldo Kas Utama RT akan otomatis terpotong secara *real-time*.

### 3.4 Operasional Matriks Iuran 12 Bulan
1. Buka menu: **Iuran Warga**.
2. Tabel matriks menyajikan seluruh rumah/KK pada baris vertikal dan 12 bulan (Januari s/d Desember) pada kolom horizontal.
3. **Arti Kode Indikator**:
   - ✅ **Centang Hijau (*Lunas*)**: Iuran telah diterima dan terverifikasi sah.
   - ⏳ **Kuning (*Pending / Menunggu Verifikasi*)**: Warga telah mengajukan konfirmasi bayar, menunggu persetujuan bendahara.
   - ✗ **Merah / Titik Abu-abu (*Belum Bayar*)**: Warga belum melakukan pembayaran untuk bulan tersebut.
4. **Mencatat Pembayaran Warga Secara Langsung (Tunai di Meja Bendahara)**:
   - Klik pada sel bulan warga yang bersangkutan (misal: Bpk. Ahmad, bulan Oktober).
   - Sistem akan mengonfirmasi pencatatan kas:
     > *"Catat iuran Bpk. Ahmad bulan Oktober 2026 sebesar Rp 50.000 LUNAS?"*
   - Begitu Anda menyetujui, sistem akan:
     1. Mengubah status sel menjadi **Lunas** (✅) dan mengunci status secara otomatis demi keamanan kas.
     2. Membuat transaksi kas masuk resmi dengan nomor kwitansi otomatis.
     3. Menambahkan saldo ke Kas Utama RT.
     4. Menampilkan tombol pintasan kirim kwitansi WhatsApp ke nomor warga.

### 3.5 Prosedur Buka Kunci (Unlock) Status Lunas Bila Keliru Checklist
> [!CAUTION]
> Status Lunas sengaja dikunci oleh sistem agar tidak terjadi manipulasi data atau ketidaksengajaan saat menggulir layar. Petugas Lapangan TIDAK DAPAT membuka kunci secara mandiri dan wajib meminta bantuan Pengurus RT.

1. Hanya akun **Pengurus RT / Bendahara Umum** yang memiliki wewenang membuka kunci.
2. Klik ikon centang hijau (✅) pada nama warga dan bulan yang keliru dicentang.
3. Kotak konfirmasi keamanan tingkat tinggi akan muncul:
   > *"⚠️ KONFIRMASI BUKA KUNCI (ADMIN RT) Apakah Anda yakin ingin membatalkan status LUNAS untuk Bpk. X bulan Y? Tindakan ini akan mengembalikan status menjadi Belum Bayar dan mengurangi kas tercatat Rp 50.000."*
4. Klik **OK / Setuju**.
5. Sistem akan:
   - Mengembalikan status sel iuran menjadi "Belum Bayar" (✗).
   - Menghapus transaksi kas terkait dari pembukuan agar saldo tetap akurat.
   - Melakukan sinkronisasi pembaruan ke database cloud Supabase.

### 3.6 Prosedur Verifikasi Pembayaran Warga (Transfer / Titip Tunai)
```mermaid
sequenceDiagram
    autonumber
    actor Warga as Warga RT
    actor Bendahara as Bendahara / Pengurus RT
    participant App as Sistem RukunKu
    participant Cloud as Database Supabase

    Warga->>App: Ajukan Konfirmasi Pembayaran (Transfer/Tunai)
    App->>Cloud: Simpan Transaksi (Status: Pending) & Matriks (Pending)
    App-->>Bendahara: Tampilkan Notifikasi Badge Lencana Merah
    Bendahara->>App: Buka Transaksi Kas / Sel Matriks Pending (⏳)
    App->>Bendahara: Buka Modal "Pratinjau Bukti Pembayaran"
    alt Bukti Valid & Dana Masuk Rekening / Diterima
        Bendahara->>App: Klik "✓ Setujui & Lunaskan"
        App->>Cloud: Update Transaksi (Approved) & Matriks (Lunas)
        App-->>Warga: Status di HP Warga Otomatis Menjadi "✅ Lunas"
        App-->>Bendahara: Munculkan Opsi Kirim Kwitansi Resmi via WA
    else Bukti Tidak Valid / Dana Belum Diterima
        Bendahara->>App: Klik "✗ Tolak Pembayaran"
        App->>Cloud: Update Transaksi (Batal) & Matriks (Belum)
        App-->>Warga: Status di HP Warga Kembali Menjadi "Belum Bayar"
    end
```

1. Ketika ada warga yang mengirim bukti transfer atau konfirmasi titip tunai, lonceng notifikasi di pojok kanan atas akan menampilkan tanda merah angka.
2. Buka menu **Kas Masuk** atau buka tabel **Iuran Warga** (sel yang berstatus kuning ⏳).
3. Klik tombol **"Verifikasi"** pada transaksi yang berstatus `Pending`.
4. Jendela dialog **Pratinjau Bukti Pembayaran** akan terbuka:
   - Menampilkan nama warga, alamat/blok, nominal, periode bulan, dan metode pembayaran.
   - Menampilkan foto bukti transfer bank / struk QRIS / catatan titipan uang.
5. **Pemeriksaan Rekening**:
   - Pastikan dana benar-benar telah masuk ke rekening bank RT atau kas fisik bendahara.
6. **Keputusan Verifikasi**:
   - **Jika Sah**: Klik tombol hijau **"✓ Setujui & Lunaskan"**. Sistem langsung mengubah transaksi menjadi `Approved`, mengubah status iuran warga di Supabase menjadi **LUNAS**, dan menampilkan dialog konfirmasi kirim tanda terima ke WhatsApp warga.
   - **Jika Tidak Sah / Palsu**: Klik tombol merah **"✗ Tolak Pembayaran"**. Sistem membatalkan transaksi dan mengembalikan status warga menjadi "Belum Bayar".

### 3.7 Verifikasi Serah Terima Kas Petugas Blok
1. Petugas penagih yang telah menarik uang tunai dari warga blok akan menyerahkan uang fisik ke Bendahara RT.
2. Buka menu: **Rekap Iuran Blok**.
3. Di bagian bawah terdapat tabel **"Riwayat Serah Terima Kas Lapangan"**.
4. Baris setoran petugas yang belum diverifikasi akan berstatus **"Menunggu Konfirmasi"**.
5. Hitung kecocokan uang tunai fisik yang diserahkan petugas dengan angka di sistem.
6. Klik tombol **"Verifikasi & Masukkan ke Kas Utama"**.
7. Uang kas fisik petugas akan berpindah status menjadi telah disetor, dan otomatis menambah saldo Kas Utama RT.

### 3.8 Penerbitan Laporan Keuangan LPJ (PDF 1-Klik)
1. Buka menu: **Laporan Keuangan**.
2. Pilih periode laporan: **Bulan Tertentu** atau **Rekap Tahunan**.
3. Sistem secara otomatis menyusun:
   - Kop Surat Resmi RT 05 / RW 02 Perumahan Tiara Candi 3.
   - Ringkasan Eksekutif: Saldo Awal, Total Penerimaan, Total Pengeluaran, dan Saldo Akhir.
   - Persentase Capaian Warga Sadar Iuran.
   - Tabel Rincian Buku Kas Masuk & Kas Keluar lengkap dengan nomor nota dan tanggal.
   - Kolom Pengesahan Tanda Tangan: Ketua RT dan Bendahara.
4. Klik tombol **"Download Report (PDF)"** di pojok kanan atas untuk langsung mengunduh atau mencetak berkas untuk edaran rapat warga.

---

## BAB IV: SOP PETUGAS PENAGIH BLOK (KOLEKTOR LAPANGAN)

> [!IMPORTANT]
> Petugas Penagih Blok adalah garda terdepan penagihan iuran warga secara *door-to-door*. Akun petugas dirancang fokus hanya menampilkan data blok tanggung jawabnya demi kenyamanan penagihan lewat smartphone.

### 4.1 Login Petugas Lapangan
1. Masuk ke aplikasi RukunKu menggunakan Username petugas (contoh: `petugas_a`) dan Password akun.
2. Sistem akan menyapa:
   > *"Selamat bertugas, Bpk. Rizal! Anda masuk sebagai Petugas Penagih Blok H."*
3. Dashboard Petugas langsung menampilkan:
   - **Kas Fisik di Tangan Saya**: Jumlah uang tunai warga yang saat ini Anda pegang.
   - **Progres Penagihan Blok**: Jumlah KK yang sudah lunas vs belum bayar di blok Anda.

### 4.2 Prosedur Penagihan Door-to-Door
1. Bawa smartphone Anda saat berkeliling ke rumah warga di blok tugas.
2. Buka menu: **Lembar Tagihan Blok** (atau menu *Iuran*).
3. Cari nama warga atau nomor rumah warga yang dikunjungi.
4. Ketika warga menyerahkan uang iuran tunai (misal Rp 50.000):
   - Klik sel bulan yang dibayarkan.
   - Status seketika berubah menjadi **Centang Hijau (Lunas)**.
   - Nilai kas di tangan Anda otomatis bertambah Rp 50.000 di sistem.
5. **Kirim Kwitansi Instan ke WhatsApp Warga**:
   - Begitu dicentang, sistem akan menampilkan dialog:
     > *"Kirim bukti pembayaran ke WhatsApp warga sekarang?"*
   - Klik **OK**. Aplikasi WhatsApp di smartphone Anda akan otomatis terbuka dengan draf pesan kwitansi resmi yang rapi:
     ```text
     Terima kasih Bpk/Ibu Mokhamat Ekhsan (Blok H No. 18), 
     iuran Oktober 2026 telah diterima oleh Petugas Blok H (Bpk. Rizal). 
     No. Kwitansi: KW-IURAN-W-020-2026-10-1234. 
     Salam hangat, Pengurus RT 05 / RW 02.
     ```
   - Tekan tombol kirim pada WhatsApp warga. Warga merasa tenang dan memiliki bukti bayar sah.

### 4.3 Prosedur Serah Terima Kas Fisik ke Bendahara RT
```mermaid
flowchart TD
    A[Petugas Menagih Uang Tunai ke Warga] --> B[Kas Fisik Terkumpul di Tangan Petugas]
    B --> C[Petugas Membuka Menu 'Setor Kas ke Bendahara']
    C --> D[Pilih Periode Bulan & Input Catatan Penyerahan]
    D --> E[Klik 'Kirim Pengajuan Setoran']
    E --> F[Status: 'Menunggu Konfirmasi']
    F --> G[Petugas Menyerahkan Fisik Uang ke Bendahara RT]
    G --> H[Bendahara Menghitung Uang & Klik 'Verifikasi']
    H --> I[Kas Fisik Petugas Reset Jadi Rp 0 & Uang Masuk ke Kas Utama RT]
```

1. Setelah penagihan selesai atau setiap akhir pekan, petugas wajib menyetorkan uang fisik yang dipegang kepada Bendahara RT.
2. Buka menu: **Setoran Blok** (atau klik tombol *"📤 Setor Kas ke Bendahara"* di dashboard).
3. Sistem otomatis menghitung total penerimaan yang belum disetorkan berdasarkan data centang lunas Anda.
4. Pilih periode bulan penagihan, periksa nominal uang fisik yang akan diserahkan.
5. Klik tombol **"Kirim Pengajuan Setoran Kas"**.
6. Status setoran akan tertulis **"Menunggu Konfirmasi Bendahara"**.
7. Bawa uang fisik dan temui Bendahara RT untuk diverifikasi. Begitu Bendahara menekan tombol verifikasi, angka kas di tangan Anda akan otomatis kembali menjadi `Rp 0`.

---

## BAB V: SOP WARGA LINGKUNGAN (PELAYANAN MANDIRI)

### 5.1 Akses & Instalasi Aplikasi di HP Warga (PWA Mode)
1. Buka tautan resmi RukunKu di Google Chrome Android atau Safari iPhone.
2. **Jadikan Aplikasi HP (PWA Tanpa Download Play Store)**:
   - Di Chrome: Klik menu titik tiga di kanan atas ➡️ pilih **"Tambahkan ke Layar Utama" (Add to Home screen)** / **"Install Aplikasi"**.
   - Di Safari: Klik ikon Bagikan (Share) di bilah bawah ➡️ pilih **"Add to Home Screen"**.
3. Ikon aplikasi RukunKu akan muncul di beranda HP warga seperti aplikasi resmi.

### 5.2 Memeriksa Status Tagihan Rumah
1. Masuk menggunakan Nomor WhatsApp aktif atau NIK Anda.
2. Di bagian atas **Portal Warga**, Anda akan langsung melihat kotak status tagihan rumah:
   - Contoh: **Tagihan Rumah Anda (Blok H No. 18)**
   - Jika belum bayar: Tampil lencana merah **Belum** dengan tombol hijau **"💳 Konfirmasi / Bayar Iuran"**.
   - Jika sedang diverifikasi: Tampil lencana kuning **Pending**.
   - Jika sudah lunas: Tampil lencana hijau **Lunas** dengan tombol **"✅ Lunas • Cetak Bukti Kwitansi"**.

### 5.3 Prosedur Pembayaran Iuran Mandiri

#### A. Pembayaran Non-Tunai (Transfer Bank / QRIS Lingkungan)
1. Klik tombol **"💳 Konfirmasi / Bayar Iuran"**.
2. Pilih metode: **Transfer Bank BCA** atau **QRIS RT**.
3. Lakukan pembayaran ke nomor rekening RT atau scan QRIS yang tercantum di layar.
4. Simpan foto bukti pembayaran (*screenshot m-banking / resi transfer*).
5. Pada formulir konfirmasi di webapp:
   - Klik area upload foto: **"Pilih Foto Bukti Transfer"** ➡️ unggah foto resi pembayaran Anda.
   - Tambahkan catatan jika diperlukan (contoh: *"Transfer dari rekening Bpk. Ekhsan"*).
6. Klik tombol **"Kirim Konfirmasi Pembayaran"**.
7. Status iuran Anda seketika berubah menjadi **Pending** (Menunggu verifikasi Bendahara). Begitu Bendahara memvalidasi mutasi bank, status Anda langsung otomatis berubah menjadi **Lunas**.

#### B. Pembayaran Titip Tunai ke Petugas / Bendahara
1. Jika Anda menitipkan uang tunai ke Bendahara atau tetangga yang bertugas:
2. Buka menu **Konfirmasi / Bayar Iuran**.
3. Pilih metode: **Titip Tunai ke Bendahara**.
4. Lampiran bukti transfer bersifat opsional (tidak wajib).
5. Tuliskan catatan penerima titipan uang (contoh: *"Uang iuran dititipkan tunai lewat Mas Rizal"*).
6. Klik **Kirim Konfirmasi**. Status Anda akan tercatat Pending agar Bendahara dapat langsung mencocokkan fisik uang dan mencentang Lunas.

### 5.4 Mencetak & Mengunduh Bukti Kwitansi Pembayaran
1. Ketika status iuran bulan bersangkutan sudah berstatus **Lunas**:
2. Klik tombol **"✅ Lunas • Cetak Bukti Kwitansi"** (atau buka menu riwayat iuran).
3. Jendela pratinjau Kwitansi Digital resmi akan muncul lengkap dengan:
   - Nomor Kwitansi Resmi.
   - Nama Kepala Keluarga dan Alamat Rumah.
   - Rincian Nominal dan Keterangan Bulan Iuran.
   - Cap digital dan tanda tangan pengurus RT.
4. Klik tombol **Cetak / Simpan PDF** untuk mengunduh bukti kwitansi ke memori HP Anda.

### 5.5 SOP Pembaruan Biodata Keluarga & Dokumen Kependudukan
1. Buka menu: **Biodata Keluarga** (pada bilah navigasi bawah atau sidebar).
2. **Menambahkan Anggota Keluarga yang Tinggal Serumah**:
   - Klik tombol **"+ Tambah Anggota Keluarga"**.
   - Masukkan nama lengkap anggota keluarga (istri, anak, orang tua).
   - Pilih hubungan keluarga (*Istri, Anak, Orang Tua, Famili Lain*).
   - Masukkan NIK (16 digit), jenis kelamin, dan tanggal lahir.
   - Status KTP: Jika usia wajib KTP (17 tahun ke atas), pilih *"Sudah Memiliki KTP"* dan Anda dapat melampirkan foto KTP asli.
   - Klik **Simpan Data Anggota**.
3. Data kependudukan ini sangat berguna bagi Pengurus RT untuk validasi data pemilih pemilu, bantuan sosial, sensus berkala, maupun urusan surat pengantar domisili warga.

---

## BAB VI: SOP DKM MASJID SABILILLAH (MANAJEMEN MASJID)

> [!NOTE]
> Sistem RukunKu menyediakan ruang khusus bagi pengurus DKM Masjid Sabilillah untuk mengelola keuangan masjid secara terpisah dan profesional dari kas RT.

### 6.1 Akses Khusus Admin Masjid
1. Masuk pada layar login menggunakan Username `masjid` (atau `admin_masjid` / `takmir`) dan Password `123`.
2. Sistem secara otomatis membuka **Dashboard Keuangan & Inventaris Masjid Sabilillah**.

### 6.2 Pencatatan Arus Kas Masjid
1. Buka menu: **Kas Masjid**.
2. **Pencatatan Kas Masuk (Penerimaan Infaq)**:
   - Klik **"+ Tambah Kas Masjid"** (Pemasukan).
   - Pilih Kantong Kas: *Kas Umum Masjid, Kas Pembangunan, Kas Sosial / Yatim, Kas Zakat/Qurban*.
   - Pilih Kategori: *Infaq Kotak Amal Jumat, Donasi Pembangunan, Zakat Fitrah, Sedekah Subuh, Sumbangan Hamba Allah*.
   - Masukkan nominal uang dan nama donatur (atau *"Hamba Allah"*).
   - Klik **Simpan**.
3. **Pencatatan Kas Keluar (Operasional Masjid)**:
   - Pilih jenis pengeluaran: *Bisyarah Penceramah / Khotib Jumat, Listrik PLN & Air Masjid, Honor Marbot / Kebersihan, Pembelian Perlengkapan Ibadah, Konsumsi Pengajian*.
   - Masukkan nominal pengeluaran dan lampirkan bukti nota/bon.
   - Klik **Simpan**.

### 6.3 Inventarisasi & Manajemen Aset Fisik Masjid
1. Buka menu: **Aset Masjid**.
2. Klik tombol **"+ Tambah Data Aset"**.
3. Daftarkan barang inventaris milik masjid:
   - Nama Barang: contoh *Sound System Wireless Yamaha, Karpet Sholat Turki 6 Rol, AC Daikin 2 PK, Genset 5000 Watt*.
   - Kategori Aset: *Elektronik, Fasilitas Ibadah, Bangunan, Kendaraan Jenazah*.
   - Jumlah unit dan kondisi fisik barang (*Baik, Rusak Ringan, Rusak Berat*).
   - Tahun pengadaan dan sumber dana perolehan barang.
4. Klik **Simpan Aset**. Aset ini menjadi pegangan resmi DKM saat serah terima kepengurusan periode berikutnya.

### 6.4 Transparansi Ke Warga & Jamaah
1. Data saldo akhir dan mutasi penerimaan infaq masjid secara otomatis tampil pada **Portal Transparansi Warga**.
2. Pengurus DKM dapat mencetak laporan rekap penerimaan infaq setiap hari Jumat untuk dibacakan menjelang salat Jumat secara akuntabel.

---

## BAB VII: SOP PEMELIHARAAN SISTEM & DATABASE CLOUD

```mermaid
graph TD
    LocalData[Penyimpanan Lokal Browser / LocalStorage] <--> SyncEngine[Modul Sinkronisasi: js/supabase-sync.js]
    SyncEngine <--> SupabaseCloud[(PostgreSQL Cloud Supabase Realtime)]
    SyncEngine -. Cadangan Arsip .-> GoogleSheets[(Google Sheets Backup Spreadsheet)]
```

### 7.1 Arsitektur Dual-Storage (Online-Offline Hybrid)
RukunKu mengadopsi mekanisme penyimpanan berlapis yang sangat andal:
1. **Penyimpanan Lokal (*LocalStorage*)**: Memastikan aplikasi dapat dibuka secepat kilat (*0 detik*) tanpa menunggu loading jaringan dan tetap berfungsi meskipun sinyal internet warga lambat.
2. **Database Cloud PostgreSQL (*Supabase*)**: Menyimpan seluruh data transaksi, status iuran 12 bulan, dan profil warga di server cloud terpusat sehingga seluruh HP pengurus dan HP warga tersinkronisasi otomatis dalam hitungan milidetik (*real-time WebSocket*).

### 7.2 Prosedur Sinkronisasi & Migrasi Data Cloud
1. Hanya akun **Pengurus RT** yang memiliki akses ke panel Database Cloud.
2. Buka menu profil ➡️ klik **Database Cloud (Supabase)**.
3. Status koneksi akan menampilkan indikator hijau: **"Terhubung ke Supabase PostgreSQL"**.
4. **Tombol "Tarik Data Terbaru"**: Menarik pembaruan data terkini dari cloud jika Anda baru saja mengganti perangkat laptop/HP.
5. **Tombol "Tes Koneksi"**: Memastikan komunikasi API REST PostgreSQL cloud berjalan normal.
6. **Cadangan Google Sheets**: Aplikasi tetap menyediakan opsi ekspor cadangan spreadsheet berkala sebagai arsip sekunder fisik pengurus lingkungan.

---

## BAB VIII: LAMPIRAN KREDENSIAL & FORMAT PESAN RESMI

### 8.1 Daftar Kredensial Default Sistem

| Peran Akun | Identifier / Username | Kata Sandi Bawaan | Tujuan Akses |
| :--- | :--- | :--- | :--- |
| **Pengurus RT / Bendahara Umum** | `admin` | `123` | Akses penuh pembukuan, data warga, dan LPJ |
| **Admin / DKM Masjid Sabilillah** | `masjid` *(atau takmir)* | `123` | Akses kas infaq, pengeluaran, dan aset masjid |
| **Petugas Penagih Blok H** | `6281333400702` / `rizal` | `123` | Akses lembar tagihan lapangan Blok H |
| **Warga RT Terdaftar** | NIK (contoh: `35755020812880001`) atau No. WA (`081333400702`) | Password yang dibuat saat daftar *(default: `123456`)* | Akses tagihan rumah, konfirmasi bayar & kwitansi |

### 8.2 Standar Format Pesan Kwitansi WhatsApp Otomatis

#### A. Pembayaran Diterima Petugas di Lapangan:
> *"Terima kasih Bpk/Ibu [Nama Warga] ([Alamat Rumah]), iuran [Bulan] [Tahun] sebesar Rp 50.000 telah diterima oleh Petugas [Nama Petugas]. No. Kwitansi: [No. Kwitansi]. Salam hangat, Pengurus RT 05 / RW 02 Perumahan Tiara Candi 3."*

#### B. Konfirmasi Transfer Warga Diverifikasi Bendahara:
> *"Halo Bpk/Ibu [Nama Warga], Pembayaran iuran bulanan [Bulan] [Tahun] sebesar Rp 50.000 telah kami verifikasi dan dinyatakan LUNAS. Terima kasih atas partisipasi aktif Anda dalam membangun ketertiban dan kenyamanan lingkungan kita! - Pengurus RT 05 / RW 02."*

---

*Dokumen Standar Operasional Prosedur ini disahkan dan diberlakukan secara resmi untuk lingkungan RT 05 / RW 02 Perumahan Tiara Candi 3.*
