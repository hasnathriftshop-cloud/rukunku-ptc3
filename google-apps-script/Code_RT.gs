/**
 * ============================================================================
 * RukunKu - Google Apps Script Backend API: KHUSUS LINGKUNGAN RT
 * Database Mandiri untuk Data Warga, Iuran 12 Bulan, Kas RT, & Petugas Blok
 * ============================================================================
 * 
 * Lembar Kerja (Sheets) yang Dikelola:
 * 1. Warga      : Data kepala keluarga, NIK, alamat, WhatsApp, dan dokumen KK/KTP
 * 2. Transaksi  : Buku kas masuk dan keluar RT
 * 3. Iuran      : Matriks checklist status pembayaran iuran 12 bulan
 * 4. Talangan   : Catatan kasbon / dana talangan warga
 * 5. Pengaturan : Identitas RT, nama perumahan, blok, dan kategori kas
 * 6. Petugas    : Akun petugas penagih iuran per blok RT
 * 7. Setoran    : Riwayat serah terima setoran kas dari petugas ke bendahara
 */

// Nama-nama sheet yang digunakan khusus lingkungan RT
const SHEET_NAMES_RT = {
  WARGA: 'Warga',
  TRANSAKSI: 'Transaksi',
  IURAN: 'Iuran',
  TALANGAN: 'Talangan',
  PENGATURAN: 'Pengaturan',
  PETUGAS: 'Petugas',
  SETORAN: 'Setoran'
};

/**
 * Handle GET Request (Tarik Data & Healthcheck API RT)
 */
function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) || 'getData';

    if (action === 'ping') {
      return jsonResponse({
        status: 'success',
        scope: 'rt',
        message: 'API Database Lingkungan RT aktif & siap digunakan!',
        timestamp: new Date().toISOString()
      });
    }

    if (action === 'initSheets') {
      ensureRtSheetsExist();
      return jsonResponse({
        status: 'success',
        scope: 'rt',
        message: 'Inisialisasi 7 sheet RT RukunKu berhasil dilakukan.'
      });
    }

    if (action === 'getData') {
      const allData = fetchRtData();
      return jsonResponse({
        status: 'success',
        scope: 'rt',
        data: allData
      });
    }

    return jsonResponse({
      status: 'error',
      message: 'Aksi GET tidak dikenali: ' + action
    });

  } catch (err) {
    return jsonResponse({
      status: 'error',
      message: err.toString(),
      stack: err.stack
    });
  }
}

/**
 * Handle POST Request (Simpan / Sinkronisasi Data RT)
 */
function doPost(e) {
  try {
    ensureRtSheetsExist();
    
    let payload = {};
    if (e && e.postData && e.postData.contents) {
      payload = JSON.parse(e.postData.contents);
    } else if (e && e.parameter) {
      payload = e.parameter;
    }

    const action = payload.action || 'syncAll';

    // 1. Simpan Snapshot Penuh RT
    if (action === 'syncAll' && payload.data) {
      saveRtData(payload.data);
      return jsonResponse({
        status: 'success',
        scope: 'rt',
        message: 'Data lingkungan RT berhasil disinkronkan ke Google Sheets.',
        timestamp: new Date().toISOString()
      });
    }

    // 2. Tambah / Edit Transaksi Kas RT
    if (action === 'addTransaction' && payload.transaction) {
      let buktiTransferUrl = payload.transaction.buktiTransfer || payload.transaction.buktiFoto || '';
      if (buktiTransferUrl && buktiTransferUrl.startsWith('data:image/')) {
        const cleanJudul = (payload.transaction.judul || 'tx').replace(/[^a-zA-Z0-9]/g, '_');
        buktiTransferUrl = uploadBase64ToDrive(buktiTransferUrl, 'Bukti_Transfer_' + cleanJudul + '_' + (payload.transaction.id || Date.now()), 'Bukti Transfer Iuran');
        payload.transaction.buktiTransfer = buktiTransferUrl;
        payload.transaction.buktiFoto = buktiTransferUrl;
      }
      addRtTransactionRow(payload.transaction);
      return jsonResponse({
        status: 'success',
        scope: 'rt',
        message: 'Transaksi kas RT berhasil dicatat.',
        transaction: payload.transaction
      });
    }

    // 3. Tambah / Edit Data Warga
    if (action === 'saveResident' && payload.resident) {
      const savedRes = upsertResidentRow(payload.resident);
      return jsonResponse({
        status: 'success',
        scope: 'rt',
        message: 'Data warga berhasil disimpan di Google Sheets.',
        resident: savedRes
      });
    }

    // 4. Hapus Warga
    if (action === 'deleteResident' && payload.residentId) {
      deleteResidentRow(payload.residentId);
      return jsonResponse({
        status: 'success',
        scope: 'rt',
        message: 'Data warga berhasil dihapus dari Google Sheets.'
      });
    }

    // 5. Tambah / Edit Petugas Penagih Blok
    if (action === 'saveCollector' && payload.collector) {
      upsertCollectorRow(payload.collector);
      return jsonResponse({
        status: 'success',
        scope: 'rt',
        message: 'Data petugas penagih berhasil disimpan.'
      });
    }

    // 6. Hapus Petugas
    if (action === 'deleteCollector' && payload.collectorId) {
      deleteCollectorRow(payload.collectorId);
      return jsonResponse({
        status: 'success',
        scope: 'rt',
        message: 'Data petugas berhasil dihapus.'
      });
    }

    // 7. Simpan Setoran Kas
    if (action === 'saveSetoran' && payload.setoran) {
      upsertSetoranRow(payload.setoran);
      return jsonResponse({
        status: 'success',
        scope: 'rt',
        message: 'Data setoran kas berhasil dicatat.'
      });
    }

    // 8. Update Matriks Iuran
    if (action === 'updateDues' && payload.residentId && payload.month && payload.status) {
      updateDuesStatus(payload.residentId, payload.month, payload.status);
      return jsonResponse({
        status: 'success',
        scope: 'rt',
        message: 'Status iuran berhasil diperbarui.'
      });
    }

    // 9. Simpan Talangan
    if (action === 'saveTalangan' && payload.talangan) {
      upsertTalanganRow(payload.talangan);
      return jsonResponse({
        status: 'success',
        scope: 'rt',
        message: 'Catatan talangan berhasil disimpan.'
      });
    }

    return jsonResponse({
      status: 'error',
      message: 'Aksi POST tidak valid: ' + action
    });

  } catch (err) {
    return jsonResponse({
      status: 'error',
      message: err.toString()
    });
  }
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// ============================================================================
// LOGIKA DATABASE GOOGLE SHEETS KHUSUS RT
// ============================================================================

function ensureRtSheetsExist() {
  const activeSS = SpreadsheetApp.getActiveSpreadsheet();
  const sheets = [
    SHEET_NAMES_RT.WARGA,
    SHEET_NAMES_RT.TRANSAKSI,
    SHEET_NAMES_RT.IURAN,
    SHEET_NAMES_RT.TALANGAN,
    SHEET_NAMES_RT.PENGATURAN,
    SHEET_NAMES_RT.PETUGAS,
    SHEET_NAMES_RT.SETORAN
  ];

  sheets.forEach(name => {
    let sheet = activeSS.getSheetByName(name);
    if (!sheet) {
      sheet = activeSS.insertSheet(name);
      setupRtSheetHeaders(sheet, name);
    } else {
      ensureRtSheetHeadersOnly(sheet, name);
    }
  });

  const defaultSheet = activeSS.getSheetByName('Sheet1') || activeSS.getSheetByName('Sheet 1');
  if (defaultSheet && activeSS.getSheets().length > 1) {
    try { activeSS.deleteSheet(defaultSheet); } catch (e) {}
  }
}

function getRtHeaders(name) {
  if (name === SHEET_NAMES_RT.WARGA) {
    return ['ID', 'Nama Kepala Keluarga', 'NIK', 'No KK', 'Blok', 'No Rumah', 'Alamat', 'No WhatsApp', 'Jumlah Jiwa', 'Status Hunian', 'Pekerjaan', 'Status Aktif', 'Tanggal Masuk', 'Avatar Bg', 'Password', 'Anggota Keluarga (JSON)', 'Foto KK (URL Drive)'];
  } else if (name === SHEET_NAMES_RT.TRANSAKSI) {
    return ['ID Transaksi', 'Tanggal', 'Waktu', 'Jenis', 'Kategori', 'Judul Transaksi', 'Keterangan', 'ID Warga', 'Blok / Alamat', 'Nominal (Rp)', 'Metode Bayar', 'Status', 'No Kwitansi', 'Pencatat', 'Bukti Transfer (URL Drive)'];
  } else if (name === SHEET_NAMES_RT.IURAN) {
    return ['ID Warga', 'Nama KK', 'Blok/Rumah', 'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Ags', 'Sep', 'Okt', 'Nov', 'Des'];
  } else if (name === SHEET_NAMES_RT.TALANGAN) {
    return ['ID', 'ID Warga', 'Nama Peminjam', 'Blok', 'WhatsApp', 'Total Pinjaman', 'Terbayar', 'Sisa Saldo', 'Tgl Pinjam', 'Jatuh Tempo', 'Keperluan', 'Status', 'Keterangan'];
  } else if (name === SHEET_NAMES_RT.PENGATURAN) {
    return ['Kunci (Key)', 'Nilai (Value)'];
  } else if (name === SHEET_NAMES_RT.PETUGAS) {
    return ['ID Petugas', 'ID Warga Terkait', 'Nama Petugas', 'Blok Asal', 'Username Akun', 'Password', 'No WhatsApp', 'Blok Tugas', 'Blok Ditugaskan (JSON)', 'Peran'];
  } else if (name === SHEET_NAMES_RT.SETORAN) {
    return ['ID Setoran', 'ID Petugas', 'Nama Petugas', 'Blok Tugas', 'Bulan', 'Tahun', 'Jumlah KK', 'Total Nominal (Rp)', 'Metode', 'Tanggal Setor', 'Status', 'Catatan', 'Tanggal Diterima', 'Diterima Oleh', 'Bukti Foto'];
  }
  return [];
}

function formatRtHeaderRow(sheet, colCount) {
  if (colCount <= 0) return;
  const headerRange = sheet.getRange(1, 1, 1, colCount);
  headerRange.setBackground('#148878')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold')
    .setHorizontalAlignment('center');
  sheet.setFrozenRows(1);
}

function setupRtSheetHeaders(sheet, name) {
  const headers = getRtHeaders(name);
  if (headers.length > 0) {
    sheet.appendRow(headers);
    formatRtHeaderRow(sheet, headers.length);
  }
}

function ensureRtSheetHeadersOnly(sheet, name) {
  const headers = getRtHeaders(name);
  if (headers.length === 0) return;

  const maxCols = sheet.getMaxColumns();
  if (maxCols < headers.length) {
    sheet.insertColumnsAfter(maxCols, headers.length - maxCols);
  }

  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    formatRtHeaderRow(sheet, headers.length);
  } else {
    const curCols = sheet.getLastColumn();
    if (curCols < headers.length) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      formatRtHeaderRow(sheet, headers.length);
    }
  }
}

function fetchRtData() {
  const activeSS = SpreadsheetApp.getActiveSpreadsheet();

  // 1. Pengaturan
  const settingsSheet = activeSS.getSheetByName(SHEET_NAMES_RT.PENGATURAN);
  const settings = {};
  let blocks = null;
  let categories = null;

  if (settingsSheet && settingsSheet.getLastRow() > 1) {
    const sRows = settingsSheet.getRange(2, 1, settingsSheet.getLastRow() - 1, 2).getValues();
    sRows.forEach(row => {
      if (row[0]) {
        const key = String(row[0]).trim();
        if (key === '_blocks_json') {
          try { blocks = JSON.parse(row[1]); } catch(e){}
        } else if (key === '_categories_json') {
          try { categories = JSON.parse(row[1]); } catch(e){}
        } else {
          let val = row[1];
          if (typeof val === 'string' && !isNaN(val) && val.trim() !== '') {
            val = Number(val);
          }
          settings[key] = val;
        }
      }
    });
  }

  // 2. Warga
  const residentsSheet = activeSS.getSheetByName(SHEET_NAMES_RT.WARGA);
  const residents = [];
  if (residentsSheet && residentsSheet.getLastRow() > 1) {
    const maxCols = Math.max(17, residentsSheet.getLastColumn());
    const rRows = residentsSheet.getRange(2, 1, residentsSheet.getLastRow() - 1, maxCols).getValues();
    rRows.forEach(row => {
      if (row[0]) {
        const id = String(row[0]).trim();
        const nama = String(row[1] || '').trim();
        const nik = String(row[2] || '').replace(/^'/, '').trim();
        let familyMembers = [];
        if (row[15]) {
          try { familyMembers = JSON.parse(row[15]); } catch(e) {}
        }
        residents.push({
          id: id,
          nama: nama,
          nik: nik,
          noKk: String(row[3] || '').replace(/^'/, '').trim(),
          blok: String(row[4] || '').trim(),
          noRumah: String(row[5] || '').trim(),
          alamat: String(row[6] || '').trim(),
          phone: String(row[7] || '').replace(/^'/, '').trim(),
          jumlahAnggota: Math.max(Number(row[8]) || 1, familyMembers.length || 1),
          statusHunian: String(row[9] || 'Pemilik Tetap'),
          pekerjaan: String(row[10] || ''),
          statusAktif: row[11] !== false && String(row[11]).toLowerCase() !== 'false',
          tanggalMasuk: formatRtDate(row[12]),
          avatarBg: String(row[13] || 'bg-pastel-teal'),
          password: String(row[14] || '123456'),
          familyMembers: familyMembers,
          fotoKk: String(row[16] || '')
        });
      }
    });
  }

  // 3. Transaksi
  const txSheet = activeSS.getSheetByName(SHEET_NAMES_RT.TRANSAKSI);
  const transactions = [];
  if (txSheet && txSheet.getLastRow() > 1) {
    const tRows = txSheet.getRange(2, 1, txSheet.getLastRow() - 1, 15).getValues();
    tRows.forEach(row => {
      if (row[0]) {
        const rowId = String(row[0]).toUpperCase();
        const kat = String(row[4] || '').toLowerCase();
        const jud = String(row[5] || '').toLowerCase();
        const isMasjid = rowId.startsWith('MSJ-') || rowId.startsWith('MSJ_') ||
          ['kotak amal', 'jariyah', 'infaq', 'infak', 'wakaf', 'marbot', 'muazin', 'masjid', 'zis', 'zakat', 'dkm', 'phbi'].some(function(kw) {
            return kat.indexOf(kw) !== -1 || jud.indexOf(kw) !== -1;
          });
        if (isMasjid) return; // Abaikan transaksi kas masjid pada database kas RT

        transactions.push({
          id: String(row[0]),
          tanggal: formatRtDate(row[1]),
          waktu: String(row[2] || '10:00'),
          tipe: String(row[3] || 'masuk'),
          kategori: String(row[4] || ''),
          judul: String(row[5] || ''),
          keterangan: String(row[6] || ''),
          residentId: row[7] ? String(row[7]) : null,
          blok: String(row[8] || ''),
          nominal: Number(row[9] || 0),
          metode: String(row[10] || 'Kas Tunai'),
          status: String(row[11] || 'Approved'),
          kwitansi: String(row[12] || ''),
          pencatat: String(row[13] || 'Bendahara RT'),
          buktiTransfer: String(row[14] || '')
        });
      }
    });
  }

  // 4. Matriks Iuran
  const iuranSheet = activeSS.getSheetByName(SHEET_NAMES_RT.IURAN);
  const duesMatrix = {};
  if (iuranSheet && iuranSheet.getLastRow() > 1) {
    const iRows = iuranSheet.getRange(2, 1, iuranSheet.getLastRow() - 1, 15).getValues();
    const curYear = new Date().getFullYear();
    const curYearMap = {};
    iRows.forEach(row => {
      const resId = String(row[0]);
      if (resId) {
        duesMatrix[resId] = {};
        curYearMap[resId] = {};
        for (let m = 1; m <= 12; m++) {
          const val = String(row[2 + m] || 'Belum');
          duesMatrix[resId][m] = val;
          curYearMap[resId][m] = val;
        }
      }
    });
    duesMatrix[String(curYear)] = curYearMap;
  }

  // 5. Talangan
  const talanganSheet = activeSS.getSheetByName(SHEET_NAMES_RT.TALANGAN);
  const talangan = [];
  if (talanganSheet && talanganSheet.getLastRow() > 1) {
    const tlRows = talanganSheet.getRange(2, 1, talanganSheet.getLastRow() - 1, 13).getValues();
    tlRows.forEach(row => {
      if (row[0]) {
        talangan.push({
          id: String(row[0]),
          residentId: row[1] ? String(row[1]) : null,
          namaPeminjam: String(row[2] || ''),
          blok: String(row[3] || ''),
          phone: String(row[4] || ''),
          nominalTotal: Number(row[5] || 0),
          terbayar: Number(row[6] || 0),
          sisa: Number(row[7] || 0),
          tanggalPinjam: formatRtDate(row[8]),
          jatuhTempo: formatRtDate(row[9]),
          keperluan: String(row[10] || ''),
          status: String(row[11] || 'Belum Lunas'),
          keterangan: String(row[12] || '')
        });
      }
    });
  }

  // 6. Petugas
  const colSheet = activeSS.getSheetByName(SHEET_NAMES_RT.PETUGAS);
  const collectors = [];
  if (colSheet && colSheet.getLastRow() > 1) {
    const colRows = colSheet.getRange(2, 1, colSheet.getLastRow() - 1, 10).getValues();
    colRows.forEach(row => {
      if (row[0]) {
        let assigned = [];
        try { assigned = JSON.parse(row[8]); } catch(e) { assigned = [String(row[7] || '')]; }
        collectors.push({
          id: String(row[0]),
          residentId: String(row[1] || ''),
          nama: String(row[2] || ''),
          blokAsal: String(row[3] || ''),
          username: String(row[4] || ''),
          password: String(row[5] || '123'),
          phone: String(row[6] || '').replace(/^'/, ''),
          blokTugas: String(row[7] || ''),
          assignedBlocks: Array.isArray(assigned) ? assigned : [String(row[7] || '')],
          role: String(row[9] || 'petugas')
        });
      }
    });
  }

  // 7. Setoran
  const setoranSheet = activeSS.getSheetByName(SHEET_NAMES_RT.SETORAN);
  const setoranBlok = [];
  if (setoranSheet && setoranSheet.getLastRow() > 1) {
    const setRows = setoranSheet.getRange(2, 1, setoranSheet.getLastRow() - 1, 15).getValues();
    setRows.forEach(row => {
      if (row[0]) {
        setoranBlok.push({
          id: String(row[0]),
          collectorId: String(row[1] || ''),
          collectorName: String(row[2] || ''),
          blokTugas: String(row[3] || ''),
          periodeBulan: Number(row[4] || 1),
          periodeTahun: Number(row[5] || 2026),
          jumlahKkTerbayar: Number(row[6] || 0),
          nominalTotal: Number(row[7] || 0),
          metode: String(row[8] || 'Tunai Fisik'),
          tanggalSetor: formatRtDate(row[9]),
          status: String(row[10] || 'Menunggu Konfirmasi'),
          catatan: String(row[11] || ''),
          tanggalDiterima: String(row[12] || ''),
          diterimaOleh: String(row[13] || ''),
          buktiFoto: String(row[14] || '')
        });
      }
    });
  }

  return {
    settings: Object.keys(settings).length > 0 ? settings : null,
    blocks: blocks,
    categories: categories,
    residents: residents,
    transactions: transactions,
    duesMatrix: Object.keys(duesMatrix).length > 0 ? duesMatrix : null,
    talangan: talangan,
    collectors: collectors,
    setoranBlok: setoranBlok
  };
}

function saveRtData(data) {
  const activeSS = SpreadsheetApp.getActiveSpreadsheet();

  // Simpan Warga
  if (data.residents && Array.isArray(data.residents)) {
    const sheet = activeSS.getSheetByName(SHEET_NAMES_RT.WARGA);
    if (sheet) {
      ensureRtSheetHeadersOnly(sheet, SHEET_NAMES_RT.WARGA);
      if (sheet.getLastRow() > 1) sheet.getRange(2, 1, sheet.getLastRow() - 1, 17).clearContent();
      if (data.residents.length > 0) {
        const rows = data.residents.map(r => [
          r.id,
          r.nama || '',
          "'" + (r.nik || ''),
          "'" + (r.noKk || ''),
          r.blok || '',
          r.noRumah || '',
          r.alamat || '',
          "'" + (r.phone || ''),
          Math.max(Number(r.jumlahAnggota) || 1, (r.familyMembers ? r.familyMembers.length : 1)),
          r.statusHunian || 'Pemilik Tetap',
          r.pekerjaan || '',
          r.statusAktif !== false,
          r.tanggalMasuk || '',
          r.avatarBg || 'bg-pastel-teal',
          r.password || '123456',
          JSON.stringify(r.familyMembers || []),
          r.fotoKk || ''
        ]);
        sheet.getRange(2, 1, rows.length, 17).setValues(rows);
      }
    }
  }

  // Simpan Transaksi RT
  if (data.transactions && Array.isArray(data.transactions)) {
    const sheet = activeSS.getSheetByName(SHEET_NAMES_RT.TRANSAKSI);
    if (sheet) {
      ensureRtSheetHeadersOnly(sheet, SHEET_NAMES_RT.TRANSAKSI);
      if (sheet.getLastRow() > 1) sheet.getRange(2, 1, sheet.getLastRow() - 1, 15).clearContent();
      if (data.transactions.length > 0) {
        const rows = data.transactions.map(t => [
          t.id,
          t.tanggal || '',
          t.waktu || '10:00',
          t.tipe || 'masuk',
          t.kategori || '',
          t.judul || '',
          t.keterangan || '',
          t.residentId || '',
          t.blok || '',
          Number(t.nominal || 0),
          t.metode || 'Kas Tunai',
          t.status || 'Approved',
          t.kwitansi || '',
          t.pencatat || 'Bendahara RT',
          t.buktiTransfer || ''
        ]);
        sheet.getRange(2, 1, rows.length, 15).setValues(rows);
      }
    }
  }

  // Simpan Iuran
  if (data.residents && Array.isArray(data.residents) && data.duesMatrix) {
    const sheet = activeSS.getSheetByName(SHEET_NAMES_RT.IURAN);
    if (sheet) {
      ensureRtSheetHeadersOnly(sheet, SHEET_NAMES_RT.IURAN);
      if (sheet.getLastRow() > 1) sheet.getRange(2, 1, sheet.getLastRow() - 1, 15).clearContent();
      const curYear = String(new Date().getFullYear());
      const curMatrix = data.duesMatrix[curYear] || data.duesMatrix;
      const rows = data.residents.map(r => {
        const row = [r.id, r.nama, `${r.blok} No. ${r.noRumah}`];
        const rDues = curMatrix[r.id] || {};
        for (let m = 1; m <= 12; m++) {
          row.push(rDues[m] || 'Belum');
        }
        return row;
      });
      if (rows.length > 0) {
        sheet.getRange(2, 1, rows.length, 15).setValues(rows);
      }
    }
  }

  // Simpan Pengaturan RT
  if (data.settings) {
    const sheet = activeSS.getSheetByName(SHEET_NAMES_RT.PENGATURAN);
    if (sheet) {
      ensureRtSheetHeadersOnly(sheet, SHEET_NAMES_RT.PENGATURAN);
      if (sheet.getLastRow() > 1) sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).clearContent();
      const rows = [];
      Object.keys(data.settings).forEach(k => {
        rows.push([k, data.settings[k]]);
      });
      if (data.blocks && Array.isArray(data.blocks)) {
        rows.push(['_blocks_json', JSON.stringify(data.blocks)]);
      }
      if (data.categories) {
        rows.push(['_categories_json', JSON.stringify(data.categories)]);
      }
      if (rows.length > 0) {
        sheet.getRange(2, 1, rows.length, 2).setValues(rows);
      }
    }
  }
}

function addRtTransactionRow(t) {
  const activeSS = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = activeSS.getSheetByName(SHEET_NAMES_RT.TRANSAKSI);
  if (!sheet) return;
  ensureRtSheetHeadersOnly(sheet, SHEET_NAMES_RT.TRANSAKSI);
  sheet.appendRow([
    t.id,
    t.tanggal || '',
    t.waktu || '10:00',
    t.tipe || 'masuk',
    t.kategori || '',
    t.judul || '',
    t.keterangan || '',
    t.residentId || '',
    t.blok || '',
    Number(t.nominal || 0),
    t.metode || 'Kas Tunai',
    t.status || 'Approved',
    t.kwitansi || '',
    t.pencatat || 'Bendahara RT',
    t.buktiTransfer || ''
  ]);
}

function upsertResidentRow(resident) {
  const activeSS = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = activeSS.getSheetByName(SHEET_NAMES_RT.WARGA);
  if (!sheet) return resident;
  ensureRtSheetHeadersOnly(sheet, SHEET_NAMES_RT.WARGA);

  const lastRow = sheet.getLastRow();
  let foundRow = -1;
  if (lastRow > 1) {
    const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < ids.length; i++) {
      if (String(ids[i][0]).trim() === String(resident.id).trim()) {
        foundRow = i + 2;
        break;
      }
    }
  }

  const row = [
    resident.id,
    resident.nama || '',
    "'" + (resident.nik || ''),
    "'" + (resident.noKk || ''),
    resident.blok || '',
    resident.noRumah || '',
    resident.alamat || '',
    "'" + (resident.phone || ''),
    Math.max(Number(resident.jumlahAnggota) || 1, (resident.familyMembers ? resident.familyMembers.length : 1)),
    resident.statusHunian || 'Pemilik Tetap',
    resident.pekerjaan || '',
    resident.statusAktif !== false,
    resident.tanggalMasuk || '',
    resident.avatarBg || 'bg-pastel-teal',
    resident.password || '123456',
    JSON.stringify(resident.familyMembers || []),
    resident.fotoKk || ''
  ];

  if (foundRow > 1) {
    sheet.getRange(foundRow, 1, 1, row.length).setValues([row]);
  } else {
    sheet.appendRow(row);
  }
  return resident;
}

function deleteResidentRow(id) {
  const activeSS = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = activeSS.getSheetByName(SHEET_NAMES_RT.WARGA);
  if (!sheet) return;
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return;
  const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (let i = ids.length - 1; i >= 0; i--) {
    if (String(ids[i][0]).trim() === String(id).trim()) {
      sheet.deleteRow(i + 2);
      break;
    }
  }
}

function upsertCollectorRow(col) {
  const activeSS = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = activeSS.getSheetByName(SHEET_NAMES_RT.PETUGAS);
  if (!sheet) return;
  ensureRtSheetHeadersOnly(sheet, SHEET_NAMES_RT.PETUGAS);
  sheet.appendRow([
    col.id,
    col.residentId || '',
    col.nama || '',
    col.blokAsal || '',
    col.username || '',
    col.password || '123',
    "'" + (col.phone || ''),
    col.blokTugas || '',
    JSON.stringify(col.assignedBlocks || [col.blokTugas]),
    col.role || 'petugas'
  ]);
}

function deleteCollectorRow(id) {
  const activeSS = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = activeSS.getSheetByName(SHEET_NAMES_RT.PETUGAS);
  if (!sheet) return;
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return;
  const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (let i = ids.length - 1; i >= 0; i--) {
    if (String(ids[i][0]).trim() === String(id).trim()) {
      sheet.deleteRow(i + 2);
      break;
    }
  }
}

function upsertSetoranRow(s) {
  const activeSS = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = activeSS.getSheetByName(SHEET_NAMES_RT.SETORAN);
  if (!sheet) return;
  ensureRtSheetHeadersOnly(sheet, SHEET_NAMES_RT.SETORAN);
  sheet.appendRow([
    s.id,
    s.collectorId || '',
    s.collectorName || '',
    s.blokTugas || '',
    Number(s.periodeBulan || 1),
    Number(s.periodeTahun || 2026),
    Number(s.jumlahKkTerbayar || 0),
    Number(s.nominalTotal || 0),
    s.metode || 'Tunai Fisik',
    s.tanggalSetor || '',
    s.status || 'Menunggu Konfirmasi',
    s.catatan || '',
    s.tanggalDiterima || '',
    s.diterimaOleh || '',
    s.buktiFoto || ''
  ]);
}

function updateDuesStatus(residentId, month, status) {
  const activeSS = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = activeSS.getSheetByName(SHEET_NAMES_RT.IURAN);
  if (!sheet) return;
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return;
  const colIndex = 3 + parseInt(month);
  const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0]).trim() === String(residentId).trim()) {
      sheet.getRange(i + 2, colIndex).setValue(status);
      break;
    }
  }
}

function upsertTalanganRow(talangan) {
  const activeSS = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = activeSS.getSheetByName(SHEET_NAMES_RT.TALANGAN);
  if (!sheet) return;
  ensureRtSheetHeadersOnly(sheet, SHEET_NAMES_RT.TALANGAN);
  sheet.appendRow([
    talangan.id,
    talangan.residentId || '',
    talangan.namaPeminjam || '',
    talangan.blok || '',
    "'" + (talangan.phone || ''),
    talangan.nominalTotal || 0,
    talangan.terbayar || 0,
    talangan.sisa || 0,
    talangan.tanggalPinjam || '',
    talangan.jatuhTempo || '',
    talangan.keperluan || '',
    talangan.status || 'Belum Lunas',
    talangan.keterangan || ''
  ]);
}

function formatRtDate(d) {
  if (!d) return '';
  if (d instanceof Date) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  return String(d).split('T')[0];
}

function uploadBase64ToDrive(base64DataWithPrefix, fileName, folderName) {
  try {
    const rootFolder = getOrCreateDriveFolder('RukunKu_TiaraCandi3');
    const targetFolder = folderName ? getOrCreateSubFolder(rootFolder, folderName) : rootFolder;
    const parts = base64DataWithPrefix.split(',');
    const header = parts[0];
    const base64Data = parts[1];
    const mimeMatch = header.match(/:(.*?);/);
    const contentType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
    const decodedBytes = Utilities.base64Decode(base64Data);
    let ext = 'jpg';
    if (contentType.includes('png')) ext = 'png';
    const fullFileName = (fileName || ('dokumen_' + Date.now())) + '.' + ext;
    const blob = Utilities.newBlob(decodedBytes, contentType, fullFileName);
    const file = targetFolder.createFile(blob);
    try {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch(e) {}
    return 'https://lh3.googleusercontent.com/d/' + file.getId();
  } catch (err) {
    return '';
  }
}

function getOrCreateDriveFolder(folderName) {
  const folders = DriveApp.getFoldersByName(folderName);
  if (folders.hasNext()) return folders.next();
  return DriveApp.createFolder(folderName);
}

function getOrCreateSubFolder(parentFolder, subFolderName) {
  const subFolders = parentFolder.getFoldersByName(subFolderName);
  if (subFolders.hasNext()) return subFolders.next();
  return parentFolder.createFolder(subFolderName);
}
