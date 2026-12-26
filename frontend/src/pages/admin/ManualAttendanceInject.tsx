import { useState, useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  Lock, Unlock, Syringe, Clock, Calendar, UserCheck,
  Search, CheckCircle2, AlertCircle, Loader2, ShieldCheck
} from 'lucide-react';

type UserOption = {
  id: string;
  name: string;
  role: string;
  division?: { name: string } | null;
};

type DayLog = {
  id: string;
  type: 'in' | 'out';
  timestamp: string;
};

const pad = (n: number) => String(n).padStart(2, '0');
const getTodayWib = () => {
  const d = new Date(Date.now() + 7 * 3600 * 1000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};
const fmtWibTime = (ts: string) => {
  const d = new Date(new Date(ts).getTime() + 7 * 3600 * 1000);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
};

export default function ManualAttendanceInject() {
  const { user } = useAuth();
  const isAdmin = (user?.role || '').toLowerCase() === 'admin';

  const [pin, setPin] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [lockError, setLockError] = useState('');

  const [users, setUsers] = useState<UserOption[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [date, setDate] = useState(getTodayWib());
  const [inTime, setInTime] = useState('');
  const [outTime, setOutTime] = useState('');
  const [locationName, setLocationName] = useState('Suntik Manual Admin');

  const [existingDay, setExistingDay] = useState<{ in?: string; out?: string }>({});
  const [loadingDay, setLoadingDay] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!unlocked) return;
    fetch('/api/users')
      .then((r) => r.json())
      .then((d) => {
        if (d.success && Array.isArray(d.users)) {
          setUsers(d.users);
        }
      })
      .catch(console.error);
  }, [unlocked]);

  const fetchDayStatus = async (uid: string, targetDate: string) => {
    if (!uid || !targetDate) return;
    setLoadingDay(true);
    try {
      const month = targetDate.slice(0, 7);
      const res = await fetch(`/api/attendance/${uid}?month=${month}&includePhoto=false`);
      const data = await res.json();
      if (data.success && Array.isArray(data.records)) {
        const dayRecords = (data.records as DayLog[]).filter((rec) => {
          const wib = new Date(new Date(rec.timestamp).getTime() + 7 * 3600 * 1000);
          const dStr = `${wib.getUTCFullYear()}-${pad(wib.getUTCMonth() + 1)}-${pad(wib.getUTCDate())}`;
          return dStr === targetDate;
        });
        const inRec = dayRecords.find((r) => r.type === 'in');
        const outRec = dayRecords.find((r) => r.type === 'out');
        setExistingDay({
          in: inRec ? fmtWibTime(inRec.timestamp) : undefined,
          out: outRec ? fmtWibTime(outRec.timestamp) : undefined,
        });
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingDay(false);
    }
  };

  useEffect(() => {
    if (unlocked && selectedUserId && date) {
      fetchDayStatus(selectedUserId, date);
    } else {
      setExistingDay({});
    }
  }, [unlocked, selectedUserId, date]);

  if (!isAdmin) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setLockError('');
    setUnlocking(true);
    try {
      const res = await fetch('/api/admin/inject-attendance/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin }),
      });
      const data = await res.json();
      if (data.success) {
        setUnlocked(true);
      } else {
        setLockError(data.error || 'PIN salah.');
      }
    } catch {
      setLockError('Gagal menghubungi server.');
    } finally {
      setUnlocking(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    if (!selectedUserId) {
      setMsg({ type: 'err', text: 'Pilih karyawan terlebih dahulu.' });
      return;
    }
    if (!date) {
      setMsg({ type: 'err', text: 'Pilih tanggal presensi.' });
      return;
    }
    if (!inTime && !outTime) {
      setMsg({ type: 'err', text: 'Isi minimal Jam Kedatangan (IN) atau Jam Kepulangan (OUT).' });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/inject-attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pin,
          userId: selectedUserId,
          date,
          inTime: inTime || null,
          outTime: outTime || null,
          locationName,
          adminName: user?.name || 'Admin',
        }),
      });
      const data = await res.json();
      if (data.success) {
        setMsg({
          type: 'ok',
          text: `Berhasil menyuntik presensi ${data.userName} (${date}) dan disinkronkan ke Rekap & Sheet!`,
        });
        setInTime('');
        setOutTime('');
        fetchDayStatus(selectedUserId, date);
      } else {
        setMsg({ type: 'err', text: data.error || 'Gagal menyuntik presensi.' });
      }
    } catch {
      setMsg({ type: 'err', text: 'Terjadi kesalahan jaringan.' });
    } finally {
      setSubmitting(false);
    }
  };

  if (!unlocked) {
    return (
      <div className="max-w-md mx-auto px-4 pt-12 pb-28">
        <div className="bg-white rounded-3xl border border-gray-100 shadow-lg p-6 text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto border border-rose-100">
            <Lock size={30} />
          </div>
          <div>
            <h1 className="text-lg font-black text-gray-900">Menu Terkunci</h1>
            <p className="text-xs text-gray-500 mt-1">
              Masukkan PIN khusus Admin untuk membuka menu <strong>Suntik Presensi Manual</strong>.
            </p>
          </div>
          <form onSubmit={handleUnlock} className="space-y-3 text-left">
            <input
              type="password"
              inputMode="numeric"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="Masukkan PIN..."
              autoFocus
              required
              className="w-full px-4 py-3 text-center tracking-widest text-base font-black bg-gray-50 border border-gray-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
            {lockError && (
              <div className="flex items-center gap-2 p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
                <AlertCircle size={14} className="shrink-0" />
                {lockError}
              </div>
            )}
            <button
              type="submit"
              disabled={unlocking || !pin}
              className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:bg-gray-300 text-white font-bold text-sm flex items-center justify-center gap-2 transition-all active:scale-95"
            >
              {unlocking ? <Loader2 size={16} className="animate-spin" /> : <Unlock size={16} />}
              <span>{unlocking ? 'Memeriksa...' : 'Buka Kunci Menu'}</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  const filteredUsers = users.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.name.toLowerCase().includes(q) ||
      (u.division?.name || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="max-w-lg mx-auto px-4 pt-5 pb-28 space-y-4">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="h-2 bg-rose-600 w-full" />
        <div className="p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
              <Syringe size={22} />
            </div>
            <div className="min-w-0">
              <h1 className="text-base font-extrabold text-gray-900 flex items-center gap-1.5">
                Suntik Presensi
                <ShieldCheck size={15} className="text-emerald-600 shrink-0" />
              </h1>
              <p className="text-[11px] text-gray-500">
                Input jam datang & pulang manual tanpa foto.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => { setUnlocked(false); setPin(''); setMsg(null); }}
            className="px-3 py-1.5 rounded-xl bg-gray-100 hover:bg-rose-50 text-gray-600 hover:text-rose-600 text-xs font-bold flex items-center gap-1 shrink-0"
          >
            <Lock size={13} /> Kunci
          </button>
        </div>
      </div>

      {/* Form */}
      <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-4">
        {msg && (
          <div
            className={`flex items-start gap-2 p-3 rounded-xl border text-xs font-semibold ${
              msg.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {msg.type === 'ok' ? <CheckCircle2 size={16} className="shrink-0 mt-0.5" /> : <AlertCircle size={16} className="shrink-0 mt-0.5" />}
            <span>{msg.text}</span>
          </div>
        )}

        {/* Pilih Karyawan */}
        <div className="space-y-1.5">
          <label className="block text-xs font-bold text-gray-700">
            Karyawan <span className="text-red-500">*</span>
          </label>
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Cari nama atau divisi..."
              className="w-full pl-8 pr-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </div>
          <select
            value={selectedUserId}
            onChange={(e) => setSelectedUserId(e.target.value)}
            required
            className="w-full px-3 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm font-bold text-gray-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-500"
          >
            <option value="">-- Pilih Karyawan ({filteredUsers.length}) --</option>
            {filteredUsers.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} {u.division?.name ? `(${u.division.name})` : ''}
              </option>
            ))}
          </select>
        </div>

        {/* Tanggal */}
        <div className="space-y-1.5">
          <label className="block text-xs font-bold text-gray-700">
            Tanggal Presensi <span className="text-red-500">*</span>
          </label>
          <div className="relative">
            <Calendar size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-rose-500 pointer-events-none" />
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
              className="w-full pl-10 pr-3 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm font-bold text-gray-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </div>
        </div>

        {/* Info data existing */}
        {selectedUserId && date && (
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs space-y-1">
            <div className="font-bold text-slate-600 flex items-center gap-1.5">
              <UserCheck size={14} className="text-indigo-500" />
              Status di Tanggal {date}:
              {loadingDay && <Loader2 size={12} className="animate-spin text-indigo-500" />}
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <div className="bg-white rounded-lg p-2 border border-slate-100">
                <span className="text-[10px] text-gray-400 block">Jam IN Tersimpan</span>
                <span className="font-black text-emerald-700">{existingDay.in || 'Belum ada'}</span>
              </div>
              <div className="bg-white rounded-lg p-2 border border-slate-100">
                <span className="text-[10px] text-gray-400 block">Jam OUT Tersimpan</span>
                <span className="font-black text-orange-600">{existingDay.out || 'Belum ada'}</span>
              </div>
            </div>
          </div>
        )}

        {/* Jam IN & OUT */}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-gray-700">Jam Kedatangan (IN)</label>
            <div className="relative">
              <Clock size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-emerald-600 pointer-events-none" />
              <input
                type="time"
                step="1"
                value={inTime}
                onChange={(e) => setInTime(e.target.value)}
                className="w-full pl-8 pr-2 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm font-bold text-gray-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-gray-700">Jam Kepulangan (OUT)</label>
            <div className="relative">
              <Clock size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-orange-600 pointer-events-none" />
              <input
                type="time"
                step="1"
                value={outTime}
                onChange={(e) => setOutTime(e.target.value)}
                className="w-full pl-8 pr-2 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm font-bold text-gray-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
          </div>
        </div>
        <p className="text-[11px] text-gray-400 -mt-2">
          Kosongkan salah satu jika hanya ingin menyuntik jam masuk saja atau jam pulang saja.
        </p>

        {/* Keterangan Lokasi */}
        <div className="space-y-1.5">
          <label className="block text-xs font-bold text-gray-700">Keterangan / Lokasi</label>
          <input
            type="text"
            value={locationName}
            onChange={(e) => setLocationName(e.target.value)}
            placeholder="Suntik Manual Admin"
            className="w-full px-3 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold text-gray-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-500"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3.5 rounded-2xl bg-rose-600 hover:bg-rose-700 disabled:bg-gray-300 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition-all active:scale-95"
        >
          {submitting ? <Loader2 size={18} className="animate-spin" /> : <Syringe size={18} />}
          <span>{submitting ? 'Menyimpan & Sync Sheet...' : 'Simpan Suntik Presensi'}</span>
        </button>
      </form>
    </div>
  );
}
