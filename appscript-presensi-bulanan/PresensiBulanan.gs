/**
 * Google Apps Script — Sinkronisasi Rekap Bulanan Presensi Donattour (3 Sheet Tetap)
 * -----------------------------------------------------------------------------------
 * Layout Rekap Presensi:
 *   Baris 3 : No | Nama | Divisi | [←─── 1 Nov ───→] | [←─── 2 Nov ───→] | ...
 *   Baris 4 :              IN | OUT | Lembur | Waktu | IN | OUT | Lembur | Waktu | ...
 *   Baris 5+ : data per karyawan
 *
 * Setiap tanggal = 4 kolom (IN / OUT / Lembur / Waktu).
 * - "Riwayat Presensi"     = Master Data harian dari API (auto-sync via webhook)
 * - "Rekap Presensi"       = Kalender per tanggal, 4 kol/hari (tgl 1 s/d akhir bulan)
 * - "Rekap Telat & Lembur" = Ringkasan per karyawan
 * - Tahun otomatis mengikuti tahun berjalan
 */

const API_BASE_URL   = 'https://presensidonattour.vercel.app';
const SHEET_REKAP    = 'Rekap Presensi';
const SHEET_RINGKASAN = 'Rekap Telat & Lembur';
const SHEET_RIWAYAT  = 'Riwayat Presensi';
const SHEET_IZIN     = 'Riwayat Izin';

const BULAN_INDO = [
  'Januari','Februari','Maret','April','Mei','Juni',
  'Juli','Agustus','September','Oktober','November','Desember'
];
const BULAN_SINGKAT = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];

// ═══════════════════════════════════════════════════════════════
//  Webhook handlers
// ═══════════════════════════════════════════════════════════════

function doPost(e) {
  try {
    syncPresensi();
    return ContentService.createTextOutput(JSON.stringify({ success: true }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ success: false, error: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function doGet() {
  syncPresensi();
  return ContentService.createTextOutput('Sync Rekap Presensi Bulanan selesai!')
    .setMimeType(ContentService.MimeType.TEXT);
}

/**
 * Jalankan fungsi ini 1x di editor Apps Script agar sheet otomatis sync
 * setiap hari jam 00:00–01:00 WIB (untuk menandai "Tidak Hadir" hari sebelumnya).
 */
function setupAutoSyncTrigger() {
  ScriptApp.getProjectTriggers().forEach(t => {
    if (t.getHandlerFunction() === 'syncPresensi') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('syncPresensi').timeBased().everyDays(1).atHour(0).create();
  Logger.log('Trigger harian syncPresensi jam 00:00 WIB berhasil dipasang!');
}

// ═══════════════════════════════════════════════════════════════
//  onEdit — ganti bulan di salah satu rekap → render ulang
// ═══════════════════════════════════════════════════════════════

function onEdit(e) {
  if (!e || !e.range) return;
  const sheetName = e.range.getSheet().getName();
  const cell = e.range.getA1Notation();
  if ((sheetName === SHEET_REKAP || sheetName === SHEET_RINGKASAN) && cell === 'B1') {
    const val = String(e.range.getValue()).trim();
    const idx = BULAN_INDO.findIndex(b => b.toLowerCase() === val.toLowerCase());
    if (idx !== -1) renderFromRiwayat(idx);
  }
}

// ═══════════════════════════════════════════════════════════════
//  Helpers
// ═══════════════════════════════════════════════════════════════

function getSelectedMonthIdx(ss, overrideIdx) {
  if (overrideIdx !== undefined && overrideIdx !== null) return overrideIdx;
  const sh = ss.getSheetByName(SHEET_REKAP);
  if (sh) {
    const v = String(sh.getRange('B1').getValue()).trim();
    const i = BULAN_INDO.findIndex(b => b.toLowerCase() === v.toLowerCase());
    if (i !== -1) return i;
  }
  return new Date().getMonth();
}

function getPeriodDates(year, monthIdx) {
  const start = new Date(year, monthIdx, 1);
  const end   = new Date(year, monthIdx + 1, 0);
  const dates = [];
  const cur = new Date(start);
  while (cur <= end) {
    const iso   = cur.getFullYear() + '-' + pad(cur.getMonth() + 1) + '-' + pad(cur.getDate());
    const label = cur.getDate() + ' ' + BULAN_SINGKAT[cur.getMonth()];
    dates.push({ iso, label });
    cur.setDate(cur.getDate() + 1);
  }
  return { startIso: dates[0].iso, endIso: dates[dates.length - 1].iso, dates };
}

function pad(n) { return String(n).padStart(2, '0'); }

/**
 * Ambil HH:MM:SS dari string waktu API atau Date object Google Sheets.
 * Nilai tidak valid ("Scan Out (0 Jam...)", "", "-", null) → return null.
 */
function cleanTime(val) {
  if (!val) return null;
  if (val instanceof Date) {
    return Utilities.formatDate(val, 'Asia/Jakarta', 'HH:mm:ss');
  }
  const s = String(val).trim();
  if (!s || s === '-' || s === 'null' || s === 'undefined') return null;
  if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(s)) return s;
  return null;
}

/** Format menit → "Xj Ym" */
function fmtMenit(mnt) {
  if (!mnt || mnt <= 0) return '';
  const j = Math.floor(mnt / 60);
  const m = mnt % 60;
  return (j > 0 ? j + 'j ' : '') + m + 'm';
}

/** Format detik → "Xj Ym Zd" (jam, menit, detik) */
function fmtDetik(sec) {
  if (!sec || sec <= 0) return '-';
  const j = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const d = Math.round(sec % 60);
  const parts = [];
  if (j > 0) parts.push(j + 'j');
  if (m > 0 || j > 0) parts.push(m + 'm');
  parts.push(d + 'd');
  return parts.join(' ');
}

/** Konversi "HH:MM:SS" → total detik sejak tengah malam */
function parseTimeSeconds(timeStr) {
  if (!timeStr) return null;
  const parts = timeStr.split(':').map(Number);
  if (parts.length < 2 || parts.some(isNaN)) return null;
  return parts[0] * 3600 + parts[1] * 60 + (parts[2] || 0);
}

function getOrCreateSheet(ss, name) {
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  return sh;
}

// ═══════════════════════════════════════════════════════════════
//  Main sync: ambil API → Riwayat → Rekap
// ═══════════════════════════════════════════════════════════════

function syncPresensi() {
  const ss        = SpreadsheetApp.getActiveSpreadsheet();
  const now       = new Date();
  const year      = now.getFullYear();
  const monthIdx  = getSelectedMonthIdx(ss);
  const selectedYm = year + '-' + pad(monthIdx + 1);

  // Ambil 4 bulan terakhir (bulan ini & 3 bulan sebelumnya) + bulan yang sedang dipilih
  // agar saat ganti bulan di dropdown (mis. November, Oktober, Desember), datanya sudah tersedia di Riwayat Presensi
  const ymSet = {};
  ymSet[selectedYm] = true;
  for (let offset = 0; offset < 4; offset++) {
    const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    ymSet[d.getFullYear() + '-' + pad(d.getMonth() + 1)] = true;
  }
  const monthsToFetch = Object.keys(ymSet).sort();

  Logger.log('syncPresensi: ' + monthsToFetch.join(', '));

  const responses = UrlFetchApp.fetchAll(
    monthsToFetch.map(ym => ({
      url: API_BASE_URL + '/api/reports/monthly-detail?month=' + ym,
      muteHttpExceptions: true
    }))
  );

  const jsonList = responses.map(res => {
    try { return JSON.parse(res.getContentText()); } catch(e) { return {}; }
  });

  const userMap = {};
  const records = [];
  const seenKeys = {};

  jsonList.forEach(json => {
    (json.users || []).forEach(item => {
      const u   = item.user || {};
      const uid = u.id || u.userId || u.name;
      if (!uid) return;
      if (!userMap[uid]) userMap[uid] = { userId: uid, nama: u.name || '-', divisi: (u.division && u.division.name) || '-' };

      Object.keys(item.dailyData || {}).forEach(dateKey => {
        const d = item.dailyData[dateKey];
        if (!d || d.status === 'upcoming' || d.status === 'unscheduled') return;
        const dedupKey = dateKey + '|' + uid;
        if (seenKeys[dedupKey]) return;
        seenKeys[dedupKey] = true;

        const lateSec = d.isLate && d.diffSeconds
          ? Math.round(Math.abs(d.diffSeconds)) : 0;
        const lateMin = lateSec > 0 ? Math.max(1, Math.round(lateSec / 60)) : 0;
        const otSec   = d.isOvertime && d.outDiffSeconds
          ? Math.round(Math.abs(d.outDiffSeconds)) : 0;
        const otMin   = otSec > 0 ? Math.round(otSec / 60) : 0;
        records.push({
          tanggal: dateKey,
          userId:  uid,
          nama:    userMap[uid].nama,
          divisi:  userMap[uid].divisi,
          status:  d.statusText || d.status || '-',
          checkIn:         d.inTime        || '',
          checkOut:        d.outTime || d.actualOutTime || '',
          diffText:        d.diffText      || '',
          outDiffText:     d.outDiffText   || '',
          lateMinutes:     lateMin,
          lateSeconds:     lateSec,
          isOvertime:      Boolean(d.isOvertime),
          overtimeMinutes: otMin,
          overtimeSeconds: otSec,
          note:            d.overtimeNote || ''
        });
      });
    });
  });

  Logger.log('Total records (' + monthsToFetch.join(', ') + '): ' + records.length);
  PropertiesService.getScriptProperties().setProperty('PRESENSI_USERS', JSON.stringify(Object.values(userMap)));

  writeRiwayatSheet(ss, records);

  // Sync Sheet Izin (Riwayat Izin)
  const leaveData = fetchLeaveData();
  writeIzinSheet(ss, leaveData);

  renderFromRiwayat(monthIdx);
}

// ═══════════════════════════════════════════════════════════════
//  Sheet: Riwayat Presensi (master data)
// ═══════════════════════════════════════════════════════════════

function writeRiwayatSheet(ss, records) {
  const sheet = getOrCreateSheet(ss, SHEET_RIWAYAT);
  sheet.clear();
  sheet.getRange('A1').setValue('Master Riwayat Presensi (Auto Sync dari Aplikasi)').setFontWeight('bold').setFontSize(12);

  const headers = [
    'Tanggal','UserID','Nama','Divisi','Status',
    'Jam Masuk','Ket. Masuk',
    'Jam Pulang','Ket. Pulang',
    'Telat (Menit)','Lembur','Lembur (Menit)','Catatan',
    'Telat (Detik)','Lembur (Detik)'
  ];
  sheet.getRange(3, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#f3f4f6');

  if (!records || records.length === 0) { Logger.log('Riwayat: 0 records'); return; }

  const rows = records.map(r => [
    r.tanggal, r.userId, r.nama, r.divisi, r.status,
    r.checkIn  || '-',
    r.diffText || '',
    r.checkOut || '-',
    r.outDiffText || '',
    r.lateMinutes || 0,
    r.isOvertime ? 'Ya' : '-',
    r.overtimeMinutes || 0,
    r.note || '',
    r.lateSeconds || 0,
    r.overtimeSeconds || 0
  ]);

  // Set format teks (@) SEBELUM setValues agar tanggal & jam (HH:MM:SS) tidak diubah jadi Date oleh Sheets
  sheet.getRange(4, 1, rows.length, 1).setNumberFormat('@');
  sheet.getRange(4, 6, rows.length, 1).setNumberFormat('@');
  sheet.getRange(4, 8, rows.length, 1).setNumberFormat('@');
  sheet.getRange(4, 1, rows.length, headers.length).setValues(rows);
  sheet.setFrozenRows(3);
  Logger.log('Riwayat: ' + rows.length + ' rows ditulis');
}

// ═══════════════════════════════════════════════════════════════
//  renderFromRiwayat — baca Riwayat → tulis Rekap & Ringkasan
// ═══════════════════════════════════════════════════════════════

function renderFromRiwayat(overrideMonthIdx) {
  const ss        = SpreadsheetApp.getActiveSpreadsheet();
  const year      = new Date().getFullYear();
  const monthIdx  = getSelectedMonthIdx(ss, overrideMonthIdx);
  const bulanNama = BULAN_INDO[monthIdx];
  const period    = getPeriodDates(year, monthIdx);

  Logger.log('renderFromRiwayat: ' + bulanNama + ' ' + year + ' | ' + period.startIso + ' ~ ' + period.endIso);

  const baseUsers = JSON.parse(
    PropertiesService.getScriptProperties().getProperty('PRESENSI_USERS') || '[]'
  );

  const riwayatSh = ss.getSheetByName(SHEET_RIWAYAT);
  const allRec    = [];
  if (riwayatSh && riwayatSh.getLastRow() >= 4) {
    const numCols = Math.min(15, Math.max(13, riwayatSh.getLastColumn()));
    riwayatSh.getRange(4, 1, riwayatSh.getLastRow() - 3, numCols).getValues().forEach(row => {
      let tgl = row[0];
      if (tgl instanceof Date) tgl = Utilities.formatDate(tgl, 'Asia/Jakarta', 'yyyy-MM-dd');
      else tgl = String(tgl).trim();
      if (!tgl || tgl < period.startIso || tgl > period.endIso) return;
      const lateMin = Number(row[9])  || 0;
      const otMin   = Number(row[11]) || 0;
      const lateSec = row.length > 13 && row[13] !== '' ? Number(row[13]) || 0 : lateMin * 60;
      const otSec   = row.length > 14 && row[14] !== '' ? Number(row[14]) || 0 : otMin * 60;
      allRec.push({
        tanggal:         tgl,
        userId:          String(row[1]),
        nama:            String(row[2]),
        divisi:          String(row[3]),
        status:          String(row[4]),
        checkIn:         row[5] || '',
        diffText:        String(row[6] || ''),
        checkOut:        row[7] || '',
        outDiffText:     String(row[8] || ''),
        lateMinutes:     lateMin,
        lateSeconds:     lateSec,
        isOvertime:      String(row[10]) === 'Ya',
        overtimeMinutes: otMin,
        overtimeSeconds: otSec,
        note:            String(row[12] || '')
      });
    });
  }
  Logger.log('renderFromRiwayat: ' + allRec.length + ' records dalam periode');

  // Bangun userMap
  const userMap = {};
  const initUser = (uid, nama, divisi) => ({
    userId: uid, nama, divisi,
    hadir: 0, telatCount: 0, telatMenit: 0, telatDetik: 0,
    izin: 0, sakit: 0, lembur: 0, lemburMenit: 0, lemburDetik: 0,
    kerjaDetik: 0, alpha: 0,
    byDate: {}
  });

  baseUsers.forEach(u => {
    userMap[u.userId] = initUser(u.userId, u.nama, u.divisi);
  });

  allRec.forEach(r => {
    const key = r.userId || r.nama;
    if (!userMap[key]) {
      userMap[key] = initUser(key, r.nama, r.divisi);
    }
    const u  = userMap[key];
    const st = r.status.toLowerCase();
    if (st.includes('sakit')) {
      u.sakit += 1;
    } else if (st.includes('izin') || st.includes('cuti')) {
      u.izin += 1;
    } else if (st.includes('alpha') || (st.includes('tidak') && st.includes('hadir'))) {
      u.alpha += 1;
    } else {
      u.hadir += 1;
      if (r.lateSeconds > 0 || r.lateMinutes > 0 || st.includes('telat') || st.includes('terlambat')) {
        u.telatCount += 1;
        u.telatMenit += r.lateMinutes;
        u.telatDetik += r.lateSeconds;
      }
      // Hitung total jam kerja (IN -> OUT)
      const inSec  = parseTimeSeconds(cleanTime(r.checkIn));
      const outSec = parseTimeSeconds(cleanTime(r.checkOut));
      if (inSec !== null && outSec !== null) {
        u.kerjaDetik += outSec >= inSec ? (outSec - inSec) : (86400 - inSec + outSec);
      }
    }
    if (r.isOvertime) {
      u.lembur      += 1;
      u.lemburMenit += r.overtimeMinutes;
      u.lemburDetik += r.overtimeSeconds;
    }
    u.byDate[r.tanggal] = r;
  });

  const sortedUsers = Object.values(userMap).sort((a, b) => a.nama.localeCompare(b.nama));
  writeRekapSheet(ss, bulanNama, year, period, sortedUsers);
  writeRingkasanSheet(ss, bulanNama, year, period, sortedUsers);
}

// ═══════════════════════════════════════════════════════════════
//  Sheet: Rekap Presensi
//  Layout: setiap tanggal = 3 kolom → IN | OUT | Lembur
//  Persis tampilan aplikasi (TANGGAL di atas, IN/OUT di bawah, Lembur di bawahnya)
// ═══════════════════════════════════════════════════════════════

function writeRekapSheet(ss, bulanNama, year, period, users) {
  const sheet = getOrCreateSheet(ss, SHEET_REKAP);
  sheet.clear();
  // Reset freeze dulu agar merge tidak error "baris beku vs tak beku"
  sheet.setFrozenRows(0);
  sheet.setFrozenColumns(0);

  // ── Hitung dimensi lebih dulu ──
  // Summary 9 kolom: Hadir(2) | Telat(2) | Lembur(2) | Alpha(1) | Izin(1) | Sakit(1)
  const SUMMARY_COL_COUNT = 9;
  const COL_FIXED = 3;         // No, Nama, Divisi
  const COLS_PER_DATE = 4;     // IN, OUT, Lembur, Waktu
  const COL_DATE_START = COL_FIXED + 1;
  const NUM_DATES = period.dates.length;
  const COL_SUMMARY_START = COL_DATE_START + NUM_DATES * COLS_PER_DATE;
  const TOTAL_COLS = COL_SUMMARY_START + SUMMARY_COL_COUNT;
  const DATA_ROW_START = 5;

  // ── Pastikan sheet punya cukup kolom (default hanya 26) ──
  const currentMaxCols = sheet.getMaxColumns();
  if (currentMaxCols < TOTAL_COLS) {
    sheet.insertColumnsAfter(currentMaxCols, TOTAL_COLS - currentMaxCols);
  }

  // ── Baris 1: selector bulan ──
  sheet.getRange('A1').setValue('Pilih Bulan:').setFontWeight('bold').setBackground('#dbeafe');
  const b1 = sheet.getRange('B1');
  b1.clearDataValidations();
  SpreadsheetApp.flush();
  b1.setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(BULAN_INDO, true).setAllowInvalid(true).build()
  );
  b1.setValue(bulanNama).setFontWeight('bold').setBackground('#dbeafe').setHorizontalAlignment('center');
  SpreadsheetApp.flush();
  sheet.getRange('C1')
    .setValue('Tahun ' + year + ' (Periode: ' + period.dates[0].label + ' – ' + period.dates[period.dates.length - 1].label + ')')
    .setFontColor('#1e40af').setFontStyle('italic');

  // ── Baris 3: header tanggal (merge 3 kol per tanggal) ──
  // Merge dulu sebelum isi nilai
  // No/Nama/Divisi: merge baris 3-4
  sheet.getRange(3, 1, 2, 1).mergeVertically();  // No
  sheet.getRange(3, 2, 2, 1).mergeVertically();  // Nama
  sheet.getRange(3, 3, 2, 1).mergeVertically();  // Divisi

  // Merge tiap date header (3 kol) di baris 3
  period.dates.forEach((d, i) => {
    const c = COL_DATE_START + i * COLS_PER_DATE;
    sheet.getRange(3, c, 1, COLS_PER_DATE).merge();
  });

  // Summary header: merge baris 3 untuk Hadir(2), Telat(2), Lembur(2); Alpha(1), Izin(1)
  sheet.getRange(3, COL_SUMMARY_START,     1, 2).merge(); // Hadir
  sheet.getRange(3, COL_SUMMARY_START + 2, 1, 2).merge(); // Telat
  sheet.getRange(3, COL_SUMMARY_START + 4, 1, 2).merge(); // Lembur

  // Isi nilai baris 3
  sheet.getRange(3, 1).setValue('No');
  sheet.getRange(3, 2).setValue('Nama');
  sheet.getRange(3, 3).setValue('Divisi');
  period.dates.forEach((d, i) => {
    sheet.getRange(3, COL_DATE_START + i * COLS_PER_DATE).setValue(d.label);
  });
  sheet.getRange(3, COL_SUMMARY_START).setValue('Hadir');
  sheet.getRange(3, COL_SUMMARY_START + 2).setValue('Telat');
  sheet.getRange(3, COL_SUMMARY_START + 4).setValue('Lembur');
  sheet.getRange(3, COL_SUMMARY_START + 6).setValue('Alpha');
  sheet.getRange(3, COL_SUMMARY_START + 7).setValue('Izin\n(Potong Gaji)');
  sheet.getRange(3, COL_SUMMARY_START + 8).setValue('Sakit\n(Tdk Potong)');

  // ── Baris 4: sub-header IN / OUT / Lembur / Waktu & sub-header Summary ──
  period.dates.forEach((d, i) => {
    const c = COL_DATE_START + i * COLS_PER_DATE;
    sheet.getRange(4, c).setValue('IN');
    sheet.getRange(4, c + 1).setValue('OUT');
    sheet.getRange(4, c + 2).setValue('Lembur');
    sheet.getRange(4, c + 3).setValue('Waktu');
  });
  sheet.getRange(4, COL_SUMMARY_START, 1, SUMMARY_COL_COUNT).setValues([[
    'JUMLAH', 'TOTAL JAM,\nMENIT, DETIK',
    'JUMLAH', 'TOTAL JAM,\nMENIT, DETIK',
    'JUMLAH', 'TOTAL JAM,\nMENIT, DETIK',
    'JUMLAH', 'JUMLAH', 'JUMLAH'
  ]]);

  // ── Format header baris 3-4 ──
  const headerRange = sheet.getRange(3, 1, 2, TOTAL_COLS - 1);
  headerRange.setFontWeight('bold')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle')
    .setWrap(true)
    .setBackground('#1e3a5f')
    .setFontColor('#ffffff');

  // Warna sub-header IN/OUT/Lembur baris 4
  period.dates.forEach((d, i) => {
    const c = COL_DATE_START + i * COLS_PER_DATE;
    const bg = i % 2 === 0 ? '#1d4ed8' : '#2563eb';
    sheet.getRange(4, c, 1, COLS_PER_DATE).setBackground(bg);
  });
  // Sub-header summary baris 4: putih/abu muda teks gelap agar kontras & jelas seperti contoh
  sheet.getRange(4, COL_SUMMARY_START, 1, SUMMARY_COL_COUNT)
    .setBackground('#e2e8f0')
    .setFontColor('#0f172a');

  // ── Baris data (mulai baris 5) ──
  if (!users || users.length === 0) {
    sheet.setFrozenRows(4); sheet.setFrozenColumns(COL_FIXED);
    return;
  }

  // Bangun array data + warna + daftar sel yang harus di-merge (Tidak Hadir / OFF / Izin)
  const statusMerges = []; // { row, col, vAlign }
  const bgGrid = [];
  const fgGrid = [];
  const fwGrid = [];

  const dataArr = users.map((u, idx) => {
    const rowNum = DATA_ROW_START + idx;
    const zebraBg = idx % 2 === 0 ? '#ffffff' : '#f0f4ff';
    const row = [idx + 1, u.nama, u.divisi];
    const bgs = [zebraBg, zebraBg, zebraBg];
    const fgs = ['#0f172a', '#0f172a', '#0f172a'];
    const fws = ['normal', 'normal', 'normal'];

    period.dates.forEach((d, di) => {
      const colStart = COL_DATE_START + di * COLS_PER_DATE;
      const rec = u.byDate[d.iso];
      if (!rec) {
        row.push('', '', '', '');
        bgs.push(zebraBg, zebraBg, zebraBg, zebraBg);
        fgs.push('#0f172a', '#0f172a', '#0f172a', '#0f172a');
        fws.push('normal', 'normal', 'normal', 'normal');
        return;
      }

      const inTime  = cleanTime(rec.checkIn);
      const outTime = cleanTime(rec.checkOut);

      if (!inTime) {
        // Tidak ada jam masuk (Tidak Hadir / OFF / IZIN / Cuti / Sakit) → merge IN, OUT, Lembur, Waktu!
        const stText = rec.status || '';
        const stLow  = stText.toLowerCase();
        let stBg = zebraBg, stFg = '#334155';
        if (stLow.includes('tidak') || stLow.includes('alpha')) {
          stBg = '#fee2e2'; stFg = '#b91c1c';
        } else if (stLow.includes('off') || stLow.includes('libur')) {
          stBg = '#dcfce7'; stFg = '#15803d';
        } else if (stLow.includes('sakit')) {
          stBg = '#dbeafe'; stFg = '#1d4ed8';
        } else if (stLow.includes('izin') || stLow.includes('cuti')) {
          stBg = '#fef3c7'; stFg = '#b45309';
        }
        row.push(stText, '', '', '');
        bgs.push(stBg, stBg, stBg, stBg);
        fgs.push(stFg, stFg, stFg, stFg);
        fws.push('bold', 'bold', 'bold', 'bold');
        statusMerges.push({ row: rowNum, col: colStart });
        return;
      }

      // Kolom IN: jam masuk + keterangan
      let inTxt = inTime;
      if (rec.diffText && rec.diffText.trim()) inTxt += '\n' + rec.diffText;

      // Kolom OUT: jam pulang + keterangan
      let outTxt = outTime ? outTime : '-';
      if (rec.outDiffText && rec.outDiffText.trim()) outTxt += '\n' + rec.outDiffText;

      // Kolom Lembur: jika disetujui admin, tampilkan jam terakhir OUT + durasi lembur di bawahnya
      const lemTxt = (rec.isOvertime && rec.overtimeSeconds > 0)
        ? (outTime ? outTime + '\n' : '') + '🔥 +' + fmtDetik(rec.overtimeSeconds)
        : '';

      // Kolom Waktu: total durasi kerja (jam, menit, detik) dari IN hingga OUT di hari itu
      const inSec  = parseTimeSeconds(inTime);
      const outSec = parseTimeSeconds(outTime);
      let waktuTxt = '-';
      if (inSec !== null && outSec !== null) {
        const durSec = outSec >= inSec ? (outSec - inSec) : (86400 - inSec + outSec);
        waktuTxt = fmtDetik(durSec);
      }

      row.push(inTxt, outTxt, lemTxt, waktuTxt);
      bgs.push(zebraBg, zebraBg, zebraBg, zebraBg);
      fgs.push('#0f172a', '#0f172a', '#0f172a', '#0369a1');
      fws.push('normal', 'normal', lemTxt ? 'bold' : 'normal', waktuTxt !== '-' ? 'bold' : 'normal');
    });

    // Kolom ringkasan: Hadir(jumlah, total) | Telat(jumlah, total) | Lembur(jumlah, total) | Alpha(jumlah) | Izin(jumlah) | Sakit(jumlah)
    row.push(
      u.hadir,  fmtDetik(u.kerjaDetik),
      u.telatCount, fmtDetik(u.telatDetik),
      u.lembur, fmtDetik(u.lemburDetik),
      u.alpha,  u.izin, u.sakit
    );
    for (let s = 0; s < SUMMARY_COL_COUNT; s++) {
      bgs.push(zebraBg); fgs.push('#0f172a'); fws.push('normal');
    }
    bgGrid.push(bgs);
    fgGrid.push(fgs);
    fwGrid.push(fws);
    return row;
  });

  // Tulis semua data + warna sekaligus (batch)
  const dataRange = sheet.getRange(DATA_ROW_START, 1, dataArr.length, TOTAL_COLS - 1);
  dataRange
    .setValues(dataArr)
    .setVerticalAlignment('top')
    .setHorizontalAlignment('center')
    .setWrap(true)
    .setBackgrounds(bgGrid)
    .setFontColors(fgGrid)
    .setFontWeights(fwGrid);
  sheet.getRange(DATA_ROW_START, 2, dataArr.length, 2).setHorizontalAlignment('left');

  // Merge 3 kolom (IN | OUT | Lembur) untuk status Tidak Hadir / OFF / Izin agar penuh & rata tengah
  statusMerges.forEach(m => {
    sheet.getRange(m.row, m.col, 1, COLS_PER_DATE)
      .merge()
      .setVerticalAlignment('middle')
      .setHorizontalAlignment('center');
  });

  // ── Lebar kolom ──
  sheet.setColumnWidth(1, 40);   // No
  sheet.setColumnWidth(2, 130);  // Nama
  sheet.setColumnWidth(3, 110);  // Divisi
  period.dates.forEach((d, i) => {
    const c = COL_DATE_START + i * COLS_PER_DATE;
    sheet.setColumnWidth(c,     95);  // IN (HH:MM:SS + ket)
    sheet.setColumnWidth(c + 1, 95);  // OUT (HH:MM:SS + ket)
    sheet.setColumnWidth(c + 2, 85);  // Lembur
    sheet.setColumnWidth(c + 3, 90);  // Waktu (durasi kerja)
  });
  // Ringkasan: JUMLAH (75px) & TOTAL JAM, MENIT, DETIK (125px)
  [75, 125, 75, 125, 75, 125, 75, 95, 95].forEach((w, i) => {
    sheet.setColumnWidth(COL_SUMMARY_START + i, w);
  });

  // ── Tinggi baris header ──
  sheet.setRowHeight(3, 32);
  sheet.setRowHeight(4, 34);

  sheet.setFrozenRows(4);
  sheet.setFrozenColumns(COL_FIXED);
}

// ═══════════════════════════════════════════════════════════════
//  Sheet: Rekap Telat & Lembur (ringkasan per karyawan)
// ═══════════════════════════════════════════════════════════════

function writeRingkasanSheet(ss, bulanNama, year, period, users) {
  const sheet = getOrCreateSheet(ss, SHEET_RINGKASAN);
  sheet.clear();
  sheet.setFrozenRows(0);
  sheet.setFrozenColumns(0);

  // Baris 1: selector bulan
  sheet.getRange('A1').setValue('Pilih Bulan:').setFontWeight('bold').setBackground('#fee2e2');
  const b1 = sheet.getRange('B1');
  b1.clearDataValidations();
  SpreadsheetApp.flush();
  b1.setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(BULAN_INDO, true).setAllowInvalid(true).build()
  );
  b1.setValue(bulanNama).setFontWeight('bold').setBackground('#fee2e2').setHorizontalAlignment('center');
  SpreadsheetApp.flush();
  sheet.getRange('C1')
    .setValue('Tahun ' + year + ' (Periode: ' + period.dates[0].label + ' – ' + period.dates[period.dates.length - 1].label + ')')
    .setFontColor('#991b1b').setFontStyle('italic');

  // Baris 3-4: grouped header persis Rekap Presensi
  const TOTAL_COLS = 12; // No, Nama, Divisi + 9 summary cols
  sheet.getRange(3, 1, 2, 1).mergeVertically();
  sheet.getRange(3, 2, 2, 1).mergeVertically();
  sheet.getRange(3, 3, 2, 1).mergeVertically();
  sheet.getRange(3, 4, 1, 2).merge(); // Hadir
  sheet.getRange(3, 6, 1, 2).merge(); // Telat
  sheet.getRange(3, 8, 1, 2).merge(); // Lembur

  sheet.getRange(3, 1, 1, TOTAL_COLS).setValues([[
    'No', 'Nama', 'Divisi',
    'Hadir', '', 'Telat', '', 'Lembur', '', 'Alpha', 'Izin\n(Potong Gaji)', 'Sakit\n(Tdk Potong)'
  ]]);
  sheet.getRange(4, 4, 1, 9).setValues([[
    'JUMLAH', 'TOTAL JAM,\nMENIT, DETIK',
    'JUMLAH', 'TOTAL JAM,\nMENIT, DETIK',
    'JUMLAH', 'TOTAL JAM,\nMENIT, DETIK',
    'JUMLAH', 'JUMLAH', 'JUMLAH'
  ]]);

  sheet.getRange(3, 1, 2, TOTAL_COLS)
    .setFontWeight('bold')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle')
    .setWrap(true)
    .setBackground('#1e3a5f')
    .setFontColor('#ffffff');
  sheet.getRange(4, 4, 1, 9).setBackground('#e2e8f0').setFontColor('#0f172a');

  if (!users || users.length === 0) return;

  const rows = users.map((u, idx) => [
    idx + 1, u.nama, u.divisi,
    u.hadir,      fmtDetik(u.kerjaDetik),
    u.telatCount, fmtDetik(u.telatDetik),
    u.lembur,     fmtDetik(u.lemburDetik),
    u.alpha,      u.izin, u.sakit
  ]);

  sheet.getRange(5, 1, rows.length, TOTAL_COLS)
    .setValues(rows)
    .setHorizontalAlignment('center');
  sheet.getRange(5, 2, rows.length, 2).setHorizontalAlignment('left');

  // Zebra
  rows.forEach((r, i) => {
    sheet.getRange(5 + i, 1, 1, TOTAL_COLS)
      .setBackground(i % 2 === 0 ? '#ffffff' : '#f8fafc');
  });

  sheet.setColumnWidth(1, 40);
  sheet.setColumnWidth(2, 130);
  sheet.setColumnWidth(3, 110);
  [75, 125, 75, 125, 75, 125, 75, 95, 95].forEach((w, i) => sheet.setColumnWidth(4 + i, w));
  sheet.setRowHeight(3, 30);
  sheet.setRowHeight(4, 34);
  sheet.setFrozenColumns(3);
  sheet.setFrozenRows(4);
}

// ═══════════════════════════════════════════════════════════════
//  Fetch data izin dari API
// ═══════════════════════════════════════════════════════════════
function fetchLeaveData() {
  try {
    const url = API_BASE_URL + '/api/leave-requests';
    const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) {
      Logger.log('fetchLeaveData error: ' + res.getResponseCode());
      return [];
    }
    const json = JSON.parse(res.getContentText());
    return json.requests || json.data || [];
  } catch (e) {
    Logger.log('fetchLeaveData exception: ' + e);
    return [];
  }
}

// ═══════════════════════════════════════════════════════════════
//  Sheet: Riwayat Izin
// ═══════════════════════════════════════════════════════════════
function writeIzinSheet(ss, leaveData) {
  const sheet = getOrCreateSheet(ss, SHEET_IZIN);
  sheet.clear();
  sheet.setFrozenRows(0);
  sheet.setFrozenColumns(0);
  SpreadsheetApp.flush();

  const TOTAL_COLS = 10;

  // Expand columns if needed
  const currentCols = sheet.getMaxColumns();
  if (currentCols < TOTAL_COLS) {
    sheet.insertColumnsAfter(currentCols, TOTAL_COLS - currentCols);
  }

  // ── Header utama ──
  const headerRange = sheet.getRange(1, 1, 1, TOTAL_COLS);
  headerRange.merge()
    .setValue('RIWAYAT IZIN & SAKIT KARYAWAN')
    .setBackground('#1e3a5f')
    .setFontColor('#ffffff')
    .setFontWeight('bold')
    .setFontSize(13)
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');
  sheet.setRowHeight(1, 36);

  // ── Baris header kolom ──
  const colHeaders = [
    'No', 'Nama', 'Divisi', 'Tanggal', 'Jenis', 'Keterangan',
    'Status', 'Disetujui/Ditolak Oleh', 'Tanggal Diajukan', 'Bukti Foto'
  ];
  const colHeaderRange = sheet.getRange(2, 1, 1, TOTAL_COLS);
  colHeaderRange.setValues([colHeaders])
    .setBackground('#2d5986')
    .setFontColor('#ffffff')
    .setFontWeight('bold')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle')
    .setWrap(true);
  sheet.setRowHeight(2, 32);

  if (!leaveData || leaveData.length === 0) {
    sheet.getRange(3, 1).setValue('Belum ada data izin.');
    sheet.setFrozenRows(2);
    return;
  }

  // Sort: terbaru dulu
  leaveData.sort((a, b) => {
    const da = a.requestDate || a.createdAt || '';
    const db = b.requestDate || b.createdAt || '';
    return db.localeCompare(da);
  });

  const rows = leaveData.map((item, idx) => {
    const nama   = (item.user && item.user.name) ? item.user.name : (item.userName || '-');
    const divisi = (item.user && item.user.division && item.user.division.name)
                    ? item.user.division.name
                    : (item.divisi || '-');
    const tglIzin    = item.requestDate || '-';
    const isSakit    = (item.type || '').toLowerCase() === 'sakit';
    const jenisLabel = isSakit ? 'Sakit (Tdk Potong Gaji)' : 'Izin (Potong Gaji)';
    const jenisBg    = isSakit ? '#dbeafe' : '#fef3c7';
    const jenisFg    = isSakit ? '#1d4ed8' : '#b45309';
    const keterangan = item.reason || '-';

    let statusLabel = 'Menunggu';
    let statusBg    = '#fef3c7'; // kuning
    if (item.status === 'approved') { statusLabel = 'Disetujui'; statusBg = '#d1fae5'; }
    if (item.status === 'rejected') { statusLabel = 'Ditolak';   statusBg = '#fee2e2'; }

    const approvedBy  = item.approvedBy || '-';
    const diajukanPad = item.createdAt ? item.createdAt.split('T')[0] : '-';
    const photoUrl    = item.photo
                          ? API_BASE_URL + '/api/leave-requests/' + item.id + '/photo'
                          : '';

    return { idx, nama, divisi, tglIzin, jenisLabel, jenisBg, jenisFg, keterangan, statusLabel, statusBg, approvedBy, diajukanPad, photoUrl, id: item.id };
  });

  // Tulis baris data (kecuali kolom foto)
  const dataValues = rows.map(r => [
    r.idx + 1,
    r.nama,
    r.divisi,
    r.tglIzin,
    r.jenisLabel,
    r.keterangan,
    r.statusLabel,
    r.approvedBy,
    r.diajukanPad,
    r.photoUrl ? 'Lihat Foto' : '-'
  ]);

  const dataRange = sheet.getRange(3, 1, rows.length, TOTAL_COLS);
  dataRange.setValues(dataValues)
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle')
    .setWrap(true);

  // Kolom keterangan & nama kiri
  sheet.getRange(3, 2, rows.length, 1).setHorizontalAlignment('left');
  sheet.getRange(3, 3, rows.length, 1).setHorizontalAlignment('left');
  sheet.getRange(3, 6, rows.length, 1).setHorizontalAlignment('left');

  // Zebra, warna jenis, warna status & hyperlink foto per baris
  rows.forEach((r, i) => {
    const rowNum = 3 + i;
    if (i % 2 !== 0) {
      sheet.getRange(rowNum, 1, 1, TOTAL_COLS).setBackground('#f0f4ff');
    }
    // Jenis color
    sheet.getRange(rowNum, 5).setBackground(r.jenisBg).setFontColor(r.jenisFg).setFontWeight('bold');
    // Status color
    sheet.getRange(rowNum, 7).setBackground(r.statusBg).setFontWeight('bold');
    // Foto hyperlink (RichTextValue agar aman di semua locale Sheets, tidak #ERROR!)
    if (r.photoUrl) {
      const richLink = SpreadsheetApp.newRichTextValue()
        .setText('Lihat Foto')
        .setLinkUrl(r.photoUrl)
        .build();
      sheet.getRange(rowNum, 10)
        .setRichTextValue(richLink)
        .setFontColor('#1d4ed8')
        .setFontWeight('bold');
    }
  });

  // ── Lebar kolom ──
  sheet.setColumnWidth(1, 40);   // No
  sheet.setColumnWidth(2, 140);  // Nama
  sheet.setColumnWidth(3, 110);  // Divisi
  sheet.setColumnWidth(4, 105);  // Tanggal
  sheet.setColumnWidth(5, 145);  // Jenis
  sheet.setColumnWidth(6, 220);  // Keterangan
  sheet.setColumnWidth(7, 90);   // Status
  sheet.setColumnWidth(8, 150);  // Disetujui oleh
  sheet.setColumnWidth(9, 110);  // Tgl Diajukan
  sheet.setColumnWidth(10, 90);  // Foto

  sheet.setFrozenRows(2);
  Logger.log('writeIzinSheet selesai: ' + rows.length + ' baris');
}
