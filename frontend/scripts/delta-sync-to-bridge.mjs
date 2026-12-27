/**
 * Delta Sync Script: Supabase (PostgreSQL via Prisma) -> DirectAdmin MariaDB (via HTTPS Bridge)
 *
 * Menjalankan sinkronisasi data terbaru dari Supabase ke `donattou_hadir`
 * agar tidak ada data yang tertinggal saat cutover final.
 *
 * Cara pakai (dari folder `frontend`):
 *   $env:PRESENSI_BRIDGE_URL="https://kantor.donattour.com/api/presensi-bridge"
 *   $env:PRESENSI_BRIDGE_SECRET="donattour-bridge-2026-rahasia"
 *   node scripts/delta-sync-to-bridge.mjs
 *
 * Opsional: tambahkan `--hours=48` untuk menyinkronkan data N jam terakhir (default: 72 jam).
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const BRIDGE_URL = (process.env.PRESENSI_BRIDGE_URL || 'https://kantor.donattour.com/api/presensi-bridge').replace(/\/+$/, '');
const BRIDGE_SECRET = process.env.PRESENSI_BRIDGE_SECRET || '';

if (!BRIDGE_SECRET) {
  console.error('❌ PRESENSI_BRIDGE_SECRET belum diisi di environment.');
  process.exit(1);
}

const hoursArg = process.argv.find((a) => a.startsWith('--hours='));
const HOURS = hoursArg ? Number(hoursArg.split('=')[1]) : 72;
const since = new Date(Date.now() - HOURS * 3600 * 1000);

const prisma = new PrismaClient();

function toMysqlDateTime(val) {
  if (val === null || val === undefined) return null;
  const d = val instanceof Date ? val : new Date(val);
  if (Number.isNaN(d.getTime())) return val;
  return d.toISOString().slice(0, 23).replace('T', ' ');
}

function normalizeVal(val) {
  if (val === undefined) return null;
  if (val instanceof Date) return toMysqlDateTime(val);
  if (typeof val === 'boolean') return val ? 1 : 0;
  return val;
}

async function bridgeQuery(sql, params = [], mode = 'select') {
  const res = await fetch(`${BRIDGE_URL}/query`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${BRIDGE_SECRET}`,
    },
    body: JSON.stringify({ sql, params, mode }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) {
    throw new Error(data.message || data.error || `Bridge HTTP ${res.status}`);
  }
  return data;
}

async function upsertRow(table, row) {
  const cols = Object.keys(row);
  const colList = cols.map((c) => `\`${c}\``).join(', ');
  const placeholders = cols.map(() => '?').join(', ');
  const updates = cols
    .filter((c) => c !== 'id')
    .map((c) => `\`${c}\` = VALUES(\`${c}\`)`)
    .join(', ');
  const sql = `INSERT INTO \`${table}\` (${colList}) VALUES (${placeholders}) ON DUPLICATE KEY UPDATE ${updates}`;
  const params = cols.map((c) => normalizeVal(row[c]));
  await bridgeQuery(sql, params, 'execute');
}

async function syncTable(label, table, rows) {
  let count = 0;
  for (const row of rows) {
    await upsertRow(table, row);
    count++;
  }
  console.log(`✅ ${label} (${table}): ${count} baris disinkronkan`);
}

async function main() {
  console.log(`🔄 Memulai delta sync ${HOURS} jam terakhir (sejak ${since.toISOString()})...`);

  // Master tables (ringan, sync semua)
  await syncTable('Division', 'division', await prisma.division.findMany());
  await syncTable('Location', 'location', await prisma.location.findMany());
  await syncTable('Shift', 'shift', await prisma.shift.findMany());
  await syncTable('User', 'user', await prisma.user.findMany());
  await syncTable('FeeSettings', 'feesettings', await prisma.feeSettings.findMany());

  // Transactional tables (delta sejak `since`)
  const sinceDateStr = since.toISOString().slice(0, 10);
  await syncTable(
    'Schedule',
    'schedule',
    await prisma.schedule.findMany({ where: { OR: [{ createdAt: { gte: since } }, { date: { gte: sinceDateStr } }] } })
  );
  await syncTable(
    'Attendance',
    'attendance',
    await prisma.attendance.findMany({ where: { timestamp: { gte: since } } })
  );
  await syncTable(
    'Overtime',
    'overtime',
    await prisma.overtime.findMany({ where: { createdAt: { gte: since } } })
  );
  await syncTable(
    'LeaveRequest',
    'leaverequest',
    await prisma.leaveRequest.findMany({ where: { createdAt: { gte: since } } })
  );
  await syncTable(
    'ShiftChangeRequest',
    'shiftchangerequest',
    await prisma.shiftChangeRequest.findMany({ where: { createdAt: { gte: since } } })
  );
  await syncTable(
    'KontenRecord',
    'kontenrecord',
    await prisma.kontenRecord.findMany({ where: { createdAt: { gte: since } } })
  );

  console.log('🎉 Delta sync selesai tanpa error.');
}

main()
  .catch((err) => {
    console.error('❌ Delta sync gagal:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
