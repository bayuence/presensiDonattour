# 📊 Sinkronisasi Rekap Bulanan Presensi ke Google Spreadsheet

Folder ini berisi Google Apps Script khusus untuk **Rekap Bulanan Presensi** dengan 3 sheet tetap:
1. **`Rekap Presensi`** — Kalender harian (Tgl 10 – Tgl 9 bulan berikutnya) dengan dropdown **Pilih Bulan** di sel **`B1`** (tahun otomatis).
2. **`Rekap Telat & Lembur`** — Ringkasan Hadir, Telat (kali & total menit), Izin/Cuti, Lembur, dan Alpha.
3. **`Riwayat Presensi`** — Master data harian dari aplikasi.

## Cara Pemasangan:
1. Buka Google Spreadsheet baru untuk Presensi Bulanan.
2. Klik **Extensions → Apps Script**, lalu copy-paste seluruh isi `PresensiBulanan.gs` dan **Save**.
3. Jalankan fungsi **`syncPresensi`** sekali dari editor untuk membuat ke-3 sheet dan mengisi data.
4. Klik **Terapkan → Deployment baru → Aplikasi web** (*Jalankan sebagai: Saya*, *Yang memiliki akses: Siapa saja*).
