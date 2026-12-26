import { useState, useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  Lock, Unlock, Syringe, Clock, Calendar, UserCheck,
  Search, CheckCircle2, AlertCircle, Loader2, ShieldCheck, Briefcase, MapPin
} from 'lucide-react';

type UserOption = {
  id: string;
  name: string;
  role: string;
  divisionId?: string | null;
  division?: { id?: string; name: string } | null;
};

type ShiftOption = {
  id: string;
  name: string;
  checkInTime: string;
  checkOutTime: string;
  divisionId?: string | null;
  location?: { id: string; name: string } | null;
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
const toHms = (hhmm: string) => {
  const parts = hhmm.split(':');
  return `${pad(Number(parts[0] || 0))}:${pad(Number(parts[1] || 0))}:${pad(Number(parts[2] || 0))}`;
};

export default function ManualAttendanceInject() {
  const { user } = useAuth();
  const isAdmin = (user?.role || '').toLowerCase() === 'admin';

  const [pin, setPin] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [lockError, setLockError] = useState('');

  const [users, setUsers] = useState<UserOption[]>([]);
  const [allShifts, setAllShifts] = useState<ShiftOption[]>([]);
  const [locations, setLocations] = useState<{ id: string; name: string }[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [date, setDate] = useState(getTodayWib());
  const [selectedShiftId, setSelectedShiftId] = useState('');
  const [inTime, setInTime] = useState('');
  const [outTime, setOutTime] = useState('');
  const [locationName, setLocationName] = useState('Suntik Manual Admin');

  const [existingDay, setExistingDay] = useState<{ in?: string; inTimestamp?: string; out?: string; shiftName?: string }>({});
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [loadingDay, setLoadingDay] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!unlocked) return;
    Promise.all([
      fetch('/api/users').then((r) => r.json()).catch(() => null),
      fetch('/api/shifts').then((r) => r.json()).catch(() => null),
      fetch('/api/locations').then((r) => r.json()).catch(() => null),
    ]).then(([uData, sData, lData]) => {
      if (uData?.success && Array.isArray(uData.users)) setUsers(uData.users);
      if (sData?.success && Array.isArray(sData.shifts)) setAllShifts(sData.shifts);
      if (lData?.success && Array.isArray(lData.locations)) setLocations(lData.locations);
    });
  }, [unlocked]);

  const applyShiftDefaults = (
    shift: ShiftOption | undefined,
    targetDate = date,
    existingIn?: string,
    existingOut?: string
  ) => {
    if (!shift) return;
    // Jangan timpa jam IN yang sudah ada — hanya isi otomatis jika belum ada IN
    if (!existingIn && shift.checkInTime && shift.checkInTime !== '00:00') {
      setInTime(toHms(shift.checkInTime));
    } else if (existingIn) {
      setInTime('');
    }

    const todayWib = getTodayWib();
    const nowWib = new Date(Date.now() + 7 * 3600 * 1000);
    const nowHm = `${pad(nowWib.getUTCHours())}:${pad(nowWib.getUTCMinutes())}`;
    const isBeforeShiftOut = targetDate === todayWib && shift.checkOutTime && nowHm < shift.checkOutTime;

    // Jangan timpa jam OUT yang sudah ada — hanya isi otomatis jika belum ada OUT dan sudah lewat jam pulang
    if (!existingOut && shift.checkOutTime && shift.checkOutTime !== '00:00' && !isBeforeShiftOut) {
      setOutTime(toHms(shift.checkOutTime));
    } else {
      setOutTime('');
    }
    setLocationName(shift.location?.name || 'Suntik Manual Admin');
  };

  const fetchDayStatus = async (uid: string, targetDate: string) => {
    if (!uid || !targetDate) return;
    setLoadingDay(true);
    try {
      const month = targetDate.slice(0, 7);
      const [attRes, schedRes] = await Promise.all([
        fetch(`/api/attendance/${uid}?month=${month}&includePhoto=false`).then((r) => r.json()).catch(() => null),
        fetch(`/api/schedules?month=${month}&userId=${uid}`).then((r) => r.json()).catch(() => null),
      ]);

      let inVal: string | undefined;
      let inTs: string | undefined;
      let outVal: string | undefined;
      if (attRes?.success && Array.isArray(attRes.records)) {
        const dayRecords = (attRes.records as DayLog[]).filter((rec) => {
          const wib = new Date(new Date(rec.timestamp).getTime() + 7 * 3600 * 1000);
          const dStr = `${wib.getUTCFullYear()}-${pad(wib.getUTCMonth() + 1)}-${pad(wib.getUTCDate())}`;
          return dStr === targetDate;
        });
        const inRec = dayRecords.find((r) => r.type === 'in');
        const outRec = dayRecords.find((r) => r.type === 'out');
        inVal = inRec ? fmtWibTime(inRec.timestamp) : undefined;
        inTs = inRec ? inRec.timestamp : undefined;
        outVal = outRec ? fmtWibTime(outRec.timestamp) : undefined;
      }

      let schedShift: ShiftOption | undefined;
      if (schedRes?.success && Array.isArray(schedRes.schedules)) {
        const found = schedRes.schedules.find((s: any) => s.date === targetDate);
        if (found?.shift) {
          schedShift = allShifts.find((sh) => sh.id === found.shift.id) || found.shift;
        }
      }

      setExistingDay({ in: inVal, inTimestamp: inTs, out: outVal, shiftName: schedShift?.name });
      if (schedShift) {
        setSelectedShiftId(schedShift.id);
        applyShiftDefaults(schedShift, targetDate, inVal, outVal);
      } else {
        setSelectedShiftId('');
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
      setSelectedShiftId('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unlocked, selectedUserId, date]);

  const filteredUsers = users.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.name.toLowerCase().includes(q) ||
      (u.division?.name || '').toLowerCase().includes(q)
    );
  });

  useEffect(() => {
    if (unlocked && userSearch.trim() && filteredUsers.length === 1) {
      if (selectedUserId !== filteredUsers[0].id) {
        setSelectedUserId(filteredUsers[0].id);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unlocked, userSearch, filteredUsers.length]);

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

  const selectedUser = users.find((u) => u.id === selectedUserId);
  const userDivId = selectedUser?.divisionId || selectedUser?.division?.id;
  const divisionShifts = userDivId
    ? allShifts.filter((s) => s.divisionId === userDivId)
    : allShifts;

  const handleShiftChange = (shiftId: string) => {
    setSelectedShiftId(shiftId);
    const sh = allShifts.find((s) => s.id === shiftId);
    if (sh) {
      applyShiftDefaults(sh, date, existingDay.in, existingDay.out);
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
      setMsg({ type: 'err', text: 'Pilih shift atau isi minimal Jam Kedatangan (IN) / Kepulangan (OUT).' });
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
          shiftId: selectedShiftId || null,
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
                Pilih karyawan & shift, jam & lokasi terisi otomatis.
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
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (filteredUsers.length > 0) {
                    setSelectedUserId(filteredUsers[0].id);
                  }
                }
              }}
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

        {/* Pilih Shift Kerja */}
        {selectedUserId && (
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-gray-700 flex items-center gap-1.5">
              <Briefcase size={13} className="text-indigo-500" />
              Shift Kerja {selectedUser?.division?.name ? `(${selectedUser.division.name})` : ''}
            </label>
            <select
              value={selectedShiftId}
              onChange={(e) => handleShiftChange(e.target.value)}
              className="w-full px-3 py-2.5 bg-indigo-50/50 border border-indigo-200 rounded-xl text-sm font-bold text-gray-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">-- Pilih Shift (otomatis isi jam & lokasi) --</option>
              {divisionShifts.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.checkInTime} – {s.checkOutTime}){s.location?.name ? ` · ${s.location.name}` : ''}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Info data existing */}
        {selectedUserId && date && (
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs space-y-1">
            <div className="font-bold text-slate-600 flex items-center gap-1.5">
              <UserCheck size={14} className="text-indigo-500" />
              Status Tersimpan ({date}):
              {loadingDay && <Loader2 size={12} className="animate-spin text-indigo-500" />}
              {existingDay.shiftName && (
                <span className="ml-auto px-2 py-0.5 rounded bg-indigo-100 text-indigo-700 text-[10px] font-bold">
                  Shift: {existingDay.shiftName}
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <div className="bg-white rounded-lg p-2 border border-slate-100">
                <span className="text-[10px] text-gray-400 block">Jam IN Tersimpan</span>
                <span className="font-black text-emerald-700">{existingDay.in || 'Belum ada'}</span>
              </div>
              <div className="bg-white rounded-lg p-2 border border-slate-100">
                <span className="text-[10px] text-gray-400 block">Jam OUT Tersimpan</span>
                {existingDay.out ? (
                  <span className="font-black text-orange-600">{existingDay.out}</span>
                ) : (() => {
                  const selShift = allShifts.find((s) => s.id === selectedShiftId);
                  const nowWib = new Date(Date.now() + 7 * 3600 * 1000);
                  const nowHm = `${pad(nowWib.getUTCHours())}:${pad(nowWib.getUTCMinutes())}`;
                  const isWorkingRuntime = Boolean(
                    existingDay.in &&
                    existingDay.inTimestamp &&
                    date === getTodayWib() &&
                    (!selShift?.checkOutTime || selShift.checkOutTime === '00:00' || nowHm < selShift.checkOutTime)
                  );
                  if (isWorkingRuntime && existingDay.inTimestamp) {
                    const diffSec = Math.max(0, Math.floor((nowMs - new Date(existingDay.inTimestamp).getTime()) / 1000));
                    const hh = pad(Math.floor(diffSec / 3600));
                    const mm = pad(Math.floor((diffSec % 3600) / 60));
                    const ss = pad(diffSec % 60);
                    return (
                      <div>
                        <span className="font-black text-indigo-600 tabular-nums">{hh}:{mm}:{ss}</span>
                        <span className="block text-[9px] font-bold text-emerald-600">(Sedang Bekerja)</span>
                      </div>
                    );
                  }
                  return <span className="font-black text-orange-600">Belum ada</span>;
                })()}
              </div>
            </div>
          </div>
        )}

        {/* Jam IN & OUT (auto dari shift, bisa diedit) */}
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
          Hanya jam yang <strong>belum ada</strong> yang terisi otomatis (jam yang sudah tersimpan tidak ditimpa kecuali Anda isi manual).
        </p>

        {/* Keterangan Lokasi (auto dari shift, bisa pilih outlet atau ketik manual) */}
        <div className="space-y-1.5">
          <label className="block text-xs font-bold text-gray-700 flex items-center gap-1.5">
            <MapPin size={13} className="text-rose-500" />
            Lokasi / Outlet
          </label>
          {locations.length > 0 && (
            <select
              value={locations.some((l) => l.name === locationName) ? locationName : ''}
              onChange={(e) => { if (e.target.value) setLocationName(e.target.value); }}
              className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold text-gray-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-500"
            >
              <option value="">-- Pilih Outlet Terdaftar (opsional) --</option>
              {locations.map((loc) => (
                <option key={loc.id} value={loc.name}>{loc.name}</option>
              ))}
            </select>
          )}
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
