/**
 * ============================================================================
 * RukunKu - Google Apps Script Backend API: KHUSUS MASJID SABILILLAH
 * Database Mandiri & Terpisah untuk Kas, Infaq, & Inventaris Aset DKM
 * ============================================================================
 * 
 * Script ini berfungsi sebagai REST API backend gratis menggunakan Google Sheets
 * terpisah khusus untuk pembukuan dan administrasi Masjid Sabilillah.
 * 
 * Lembar Kerja (Sheets) yang Dikelola Otomatis:
 * 1. Masjid_Kas         : Buku kas masuk, infaq jumat, kotak ahad, dan pengeluaran
 * 2. Masjid_Aset        : Manajemen inventaris & aset tetap sarana ibadah
 * 3. Pengaturan_Masjid  : Profil DKM, rekening resmi, pengurus, dan saldo kas awal
 */

// Nama-nama sheet khusus masjid
const SHEET_NAMES_MASJID = {
  KAS: 'Masjid_Kas',
  ASET: 'Masjid_Aset',
  PENGATURAN: 'Pengaturan_Masjid'
};

/**
 * Handle GET Request (Tarik Data & Healthcheck API Masjid)
 */
function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) || 'getData';

    // 1. Healthcheck / Tes Koneksi
    if (action === 'ping') {
      return jsonResponse({
        status: 'success',
        scope: 'masjid',
        message: 'API Database Masjid Sabilillah aktif & siap digunakan!',
        timestamp: new Date().toISOString()
      });
    }

    // 2. Inisialisasi Sheet Masjid
    if (action === 'initSheets') {
      ensureMasjidSheetsExist();
      return jsonResponse({
        status: 'success',
        scope: 'masjid',
        message: 'Inisialisasi 3 lembar kerja Masjid Sabilillah berhasil.'
      });
    }

    // 3. Tarik Seluruh Data Masjid (Kas, Aset, Pengaturan)
    if (action === 'getData') {
      const data = fetchMasjidData();
      return jsonResponse({
        status: 'success',
        scope: 'masjid',
        data: data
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
 * Handle POST Request (Simpan / Sinkronisasi Data Masjid)
 */
function doPost(e) {
  try {
    ensureMasjidSheetsExist();
    
    let payload = {};
    if (e && e.postData && e.postData.contents) {
      payload = JSON.parse(e.postData.contents);
    } else if (e && e.parameter) {
      payload = e.parameter;
    }

    const action = payload.action || 'syncAll';

    // 1. Simpan Snapshot Penuh Data Masjid
    if (action === 'syncAll' && payload.data) {
      saveMasjidData(payload.data);
      return jsonResponse({
        status: 'success',
        scope: 'masjid',
        message: 'Seluruh data kas & aset masjid berhasil disinkronkan ke Google Sheets.',
        timestamp: new Date().toISOString()
      });
    }

    // 2. Tambah Transaksi Kas Masuk / Keluar Langsung
    if (action === 'addTransaction' && payload.transaction) {
      appendMasjidTransactionRow(payload.transaction);
      return jsonResponse({
        status: 'success',
        scope: 'masjid',
        message: 'Transaksi kas masjid berhasil dicatat.',
        transaction: payload.transaction
      });
    }

    // 3. Tambah / Edit Aset Inventaris Masjid
    if (action === 'saveAsset' && payload.asset) {
      upsertMasjidAssetRow(payload.asset);
      return jsonResponse({
        status: 'success',
        scope: 'masjid',
        message: 'Data inventaris aset masjid berhasil disimpan.',
        asset: payload.asset
      });
    }

    // 4. Hapus Transaksi Kas Masjid
    if ((action === 'deleteTransaction' || action === 'deleteMasjidTransaction') && payload.id) {
      deleteMasjidTransactionRow(payload.id);
      return jsonResponse({
        status: 'success',
        scope: 'masjid',
        message: 'Transaksi kas masjid berhasil dihapus dari Google Sheets.'
      });
    }

    // 5. Hapus Aset Inventaris
    if ((action === 'deleteAsset' || action === 'deleteMasjidAsset') && payload.id) {
      deleteMasjidAssetRow(payload.id);
      return jsonResponse({
        status: 'success',
        scope: 'masjid',
        message: 'Aset masjid berhasil dihapus dari Google Sheets.'
      });
    }

    // 6. Kosongkan Seluruh Data Kas & Aset (Mulai dari Nol)
    if (action === 'resetData' || action === 'resetMasjidData') {
      clearMasjidAllData();
      return jsonResponse({
        status: 'success',
        scope: 'masjid',
        message: 'Seluruh data kas & aset masjid di Google Sheets telah dikosongkan (Saldo Rp 0).'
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
// LOGIKA DATABASE GOOGLE SHEETS KHUSUS MASJID
// ============================================================================

/**
 * Pastikan 3 lembar kerja masjid telah dibuat dengan format rapi
 */
function ensureMasjidSheetsExist() {
  const activeSS = SpreadsheetApp.getActiveSpreadsheet();
  const sheets = [
    SHEET_NAMES_MASJID.KAS,
    SHEET_NAMES_MASJID.ASET,
    SHEET_NAMES_MASJID.PENGATURAN
  ];

  sheets.forEach(name => {
    let sheet = activeSS.getSheetByName(name);
    if (!sheet) {
      sheet = activeSS.insertSheet(name);
      setupMasjidSheetHeaders(sheet, name);
    } else {
      ensureMasjidSheetHeadersOnly(sheet, name);
    }
  });

  // Hapus sheet bawaan "Sheet1" jika masih kosong
  const defaultSheet = activeSS.getSheetByName('Sheet1') || activeSS.getSheetByName('Sheet 1');
  if (defaultSheet && activeSS.getSheets().length > 1) {
    try { activeSS.deleteSheet(defaultSheet); } catch (e) {}
  }
}

function getMasjidHeaders(name) {
  if (name === SHEET_NAMES_MASJID.KAS) {
    return ['ID Transaksi', 'Tanggal', 'Tipe (Masuk/Keluar)', 'Kantong Dana', 'Kategori', 'Uraian / Judul', 'Donatur / Penerima', 'Nominal (Rp)', 'Metode Bayar', 'Keterangan'];
  } else if (name === SHEET_NAMES_MASJID.ASET) {
    return ['ID Aset', 'Kode', 'Nama Barang / Fasilitas', 'Kategori', 'Jumlah / Unit', 'Kondisi', 'Lokasi Penyimpanan', 'Tahun Pengadaan', 'Sumber Dana', 'Keterangan Spesifikasi'];
  } else if (name === SHEET_NAMES_MASJID.PENGATURAN) {
    return ['Kunci (Key)', 'Nilai (Value)'];
  }
  return [];
}

function formatMasjidHeaderRow(sheet, colCount) {
  if (colCount <= 0) return;
  const headerRange = sheet.getRange(1, 1, 1, colCount);
  headerRange.setBackground('#047857') // Hijau Zamrud Khas Masjid
    .setFontColor('#FFFFFF')
    .setFontWeight('bold')
    .setHorizontalAlignment('center');
  sheet.setFrozenRows(1);
}

function setupMasjidSheetHeaders(sheet, name) {
  const headers = getMasjidHeaders(name);
  if (headers.length > 0) {
    sheet.appendRow(headers);
    formatMasjidHeaderRow(sheet, headers.length);
  }
}

function ensureMasjidSheetHeadersOnly(sheet, name) {
  const headers = getMasjidHeaders(name);
  if (headers.length === 0) return;

  const maxCols = sheet.getMaxColumns();
  if (maxCols < headers.length) {
    sheet.insertColumnsAfter(maxCols, headers.length - maxCols);
  }

  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    formatMasjidHeaderRow(sheet, headers.length);
  } else {
    const curCols = sheet.getLastColumn();
    if (curCols < headers.length) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      formatMasjidHeaderRow(sheet, headers.length);
    }
  }
}

/**
 * Tarik seluruh data dari 3 sheet masjid
 */
function fetchMasjidData() {
  const activeSS = SpreadsheetApp.getActiveSpreadsheet();

  // 1. Profil & Pengaturan DKM
  const pSheet = activeSS.getSheetByName(SHEET_NAMES_MASJID.PENGATURAN);
  let masjidSettings = {};
  let masjidAdmin = { username: 'masjid', password: '123' };

  if (pSheet && pSheet.getLastRow() > 1) {
    const pRows = pSheet.getRange(2, 1, pSheet.getLastRow() - 1, 2).getValues();
    pRows.forEach(r => {
      const k = String(r[0] || '').trim();
      const v = r[1];
      if (k === '_admin_json') {
        try { masjidAdmin = JSON.parse(v); } catch(e){}
      } else if (k) {
        let val = v;
        if (typeof val === 'string' && !isNaN(val) && val.trim() !== '') {
          val = Number(val);
        }
        masjidSettings[k] = val;
      }
    });
  }

  // 2. Transaksi Kas Masjid
  const kasSheet = activeSS.getSheetByName(SHEET_NAMES_MASJID.KAS);
  const masjidTransactions = [];
  if (kasSheet && kasSheet.getLastRow() > 1) {
    const kRows = kasSheet.getRange(2, 1, kasSheet.getLastRow() - 1, 10).getValues();
    kRows.forEach(r => {
      if (r[0]) {
        masjidTransactions.push({
          id: String(r[0]),
          tanggal: formatMasjidDate(r[1]),
          tipe: String(r[2] || 'masuk'),
          kantong: String(r[3] || 'Kas Umum'),
          kategori: String(r[4] || ''),
          uraian: String(r[5] || ''),
          pihak: String(r[6] || ''),
          nominal: Number(r[7] || 0),
          metode: String(r[8] || 'Tunai'),
          keterangan: String(r[9] || '')
        });
      }
    });
  }

  // 3. Inventaris & Aset Masjid
  const asetSheet = activeSS.getSheetByName(SHEET_NAMES_MASJID.ASET);
  const masjidAssets = [];
  if (asetSheet && asetSheet.getLastRow() > 1) {
    const aRows = asetSheet.getRange(2, 1, asetSheet.getLastRow() - 1, 10).getValues();
    aRows.forEach(r => {
      if (r[0]) {
        masjidAssets.push({
          id: String(r[0]),
          kode: String(r[1] || r[0]),
          nama: String(r[2] || ''),
          kategori: String(r[3] || ''),
          jumlah: String(r[4] || ''),
          kondisi: String(r[5] || 'Baik'),
          lokasi: String(r[6] || ''),
          tahun: String(r[7] || ''),
          sumber: String(r[8] || ''),
          keterangan: String(r[9] || '')
        });
      }
    });
  }

  return {
    masjidSettings: Object.keys(masjidSettings).length > 0 ? masjidSettings : null,
    masjidAdmin: masjidAdmin,
    masjidTransactions: masjidTransactions,
    masjidAssets: masjidAssets
  };
}

/**
 * Simpan data snapshot penuh ke Sheets Masjid
 */
function saveMasjidData(data) {
  const activeSS = SpreadsheetApp.getActiveSpreadsheet();

  // 1. Simpan Transaksi Kas (Sheet Masjid_Kas)
  if (data.masjidTransactions !== undefined && Array.isArray(data.masjidTransactions)) {
    const sheet = activeSS.getSheetByName(SHEET_NAMES_MASJID.KAS);
    if (sheet) {
      ensureMasjidSheetHeadersOnly(sheet, SHEET_NAMES_MASJID.KAS);
      if (sheet.getLastRow() > 1) {
        sheet.getRange(2, 1, sheet.getLastRow() - 1, 10).clearContent();
      }
      if (data.masjidTransactions.length > 0) {
        const rows = data.masjidTransactions.map(t => [
          t.id || '',
          t.tanggal || '',
          t.tipe || 'masuk',
          t.kantong || 'Kas Umum',
          t.kategori || '',
          t.uraian || t.judul || '',
          t.pihak || t.donatur || '',
          Number(t.nominal || 0),
          t.metode || 'Tunai',
          t.keterangan || ''
        ]);
        sheet.getRange(2, 1, rows.length, 10).setValues(rows);
      }
    }
  }

  // 2. Simpan Aset (Sheet Masjid_Aset)
  if (data.masjidAssets !== undefined && Array.isArray(data.masjidAssets)) {
    const sheet = activeSS.getSheetByName(SHEET_NAMES_MASJID.ASET);
    if (sheet) {
      ensureMasjidSheetHeadersOnly(sheet, SHEET_NAMES_MASJID.ASET);
      if (sheet.getLastRow() > 1) {
        sheet.getRange(2, 1, sheet.getLastRow() - 1, 10).clearContent();
      }
      if (data.masjidAssets.length > 0) {
        const rows = data.masjidAssets.map(a => [
          a.id || '',
          a.kode || a.id || '',
          a.nama || '',
          a.kategori || '',
          a.jumlah || '',
          a.kondisi || 'Baik',
          a.lokasi || '',
          a.tahun || '',
          a.sumber || '',
          a.keterangan || ''
        ]);
        sheet.getRange(2, 1, rows.length, 10).setValues(rows);
      }
    }
  }

  // 3. Simpan Profil DKM (Sheet Pengaturan_Masjid)
  if (data.masjidSettings) {
    const sheet = activeSS.getSheetByName(SHEET_NAMES_MASJID.PENGATURAN);
    if (sheet) {
      ensureMasjidSheetHeadersOnly(sheet, SHEET_NAMES_MASJID.PENGATURAN);
      if (sheet.getLastRow() > 1) {
        sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).clearContent();
      }
      const rows = [];
      Object.keys(data.masjidSettings).forEach(k => {
        rows.push([k, data.masjidSettings[k]]);
      });
      if (data.masjidAdmin) {
        rows.push(['_admin_json', JSON.stringify(data.masjidAdmin)]);
      }
      if (rows.length > 0) {
        sheet.getRange(2, 1, rows.length, 2).setValues(rows);
      }
    }
  }
}

/**
 * Tambah 1 transaksi kas langsung
 */
function appendMasjidTransactionRow(t) {
  const activeSS = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = activeSS.getSheetByName(SHEET_NAMES_MASJID.KAS);
  if (!sheet) return;
  ensureMasjidSheetHeadersOnly(sheet, SHEET_NAMES_MASJID.KAS);
  sheet.appendRow([
    t.id || '',
    t.tanggal || '',
    t.tipe || 'masuk',
    t.kantong || 'Kas Umum',
    t.kategori || '',
    t.uraian || t.judul || '',
    t.pihak || t.donatur || '',
    Number(t.nominal || 0),
    t.metode || 'Tunai',
    t.keterangan || ''
  ]);
}

/**
 * Tambah / Update 1 aset inventaris langsung
 */
function upsertMasjidAssetRow(a) {
  const activeSS = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = activeSS.getSheetByName(SHEET_NAMES_MASJID.ASET);
  if (!sheet) return;
  ensureMasjidSheetHeadersOnly(sheet, SHEET_NAMES_MASJID.ASET);

  const lastRow = sheet.getLastRow();
  let foundRow = -1;
  if (lastRow > 1) {
    const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < ids.length; i++) {
      if (String(ids[i][0]).trim() === String(a.id).trim()) {
        foundRow = i + 2;
        break;
      }
    }
  }

  const row = [
    a.id || '',
    a.kode || a.id || '',
    a.nama || '',
    a.kategori || '',
    a.jumlah || '',
    a.kondisi || 'Baik',
    a.lokasi || '',
    a.tahun || '',
    a.sumber || '',
    a.keterangan || ''
  ];

  if (foundRow > 1) {
    sheet.getRange(foundRow, 1, 1, row.length).setValues([row]);
  } else {
    sheet.appendRow(row);
  }
}

function deleteMasjidTransactionRow(id) {
  const activeSS = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = activeSS.getSheetByName(SHEET_NAMES_MASJID.KAS);
  if (!sheet) return;
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return;
  const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  const targetId = String(id || '').trim().toLowerCase();
  for (let i = ids.length - 1; i >= 0; i--) {
    if (String(ids[i][0] || '').trim().toLowerCase() === targetId) {
      sheet.deleteRow(i + 2);
      break;
    }
  }
}

function deleteMasjidAssetRow(id) {
  const activeSS = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = activeSS.getSheetByName(SHEET_NAMES_MASJID.ASET);
  if (!sheet) return;
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return;
  const data = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
  const targetId = String(id || '').trim().toLowerCase();
  for (let i = data.length - 1; i >= 0; i--) {
    const colId = String(data[i][0] || '').trim().toLowerCase();
    const colKode = String(data[i][1] || '').trim().toLowerCase();
    if (colId === targetId || colKode === targetId) {
      sheet.deleteRow(i + 2);
      break;
    }
  }
}

/**
 * Kosongkan seluruh data kas & aset masjid (Mulai dari Nol)
 */
function clearMasjidAllData() {
  const activeSS = SpreadsheetApp.getActiveSpreadsheet();
  const kasSheet = activeSS.getSheetByName(SHEET_NAMES_MASJID.KAS);
  if (kasSheet && kasSheet.getLastRow() > 1) {
    kasSheet.getRange(2, 1, kasSheet.getLastRow() - 1, 10).clearContent();
  }
  const asetSheet = activeSS.getSheetByName(SHEET_NAMES_MASJID.ASET);
  if (asetSheet && asetSheet.getLastRow() > 1) {
    asetSheet.getRange(2, 1, asetSheet.getLastRow() - 1, 10).clearContent();
  }
}

function formatMasjidDate(d) {
  if (!d) return '';
  if (d instanceof Date) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  return String(d).split('T')[0];
}
