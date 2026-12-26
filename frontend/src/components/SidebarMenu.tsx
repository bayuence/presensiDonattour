import { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  User, X, Users, FileText, ChevronRight, LogOut,
  Briefcase, MapPin, CalendarDays, ChevronDown, AlertTriangle, CalendarCheck, BarChart3,
  Download, Camera, Trash2, Clock, Radio, Video, Settings2, Trophy, Lock
} from 'lucide-react';import { usePwaInstall } from '../hooks/usePwaInstall';
import { InstallPwaModal } from './InstallPwaModal';

type SidebarMenuProps = {
  isOpen: boolean;
  onClose: () => void;
};

const SidebarMenu = ({ isOpen, onClose }: SidebarMenuProps) => {
  const { user, logout } = useAuth();
  const location = useLocation();
  const isReportsPath = location.pathname.startsWith('/admin/reports');
  const isPhotosPath = location.pathname.startsWith('/admin/attendance-photos');
  const isKontenPath = location.pathname.startsWith('/admin/konten');

  // Selalu default tertutup (false). Hanya terbuka jika diklik oleh user
  const [isReportsOpen, setIsReportsOpen] = useState(false);
  const [isPhotosOpen, setIsPhotosOpen] = useState(false);
  const [isKontenOpen, setIsKontenOpen] = useState(false);

  // Setiap kali sidebar dibuka, pastikan semua sub-menu selalu dalam keadaan tertutup (harus diklik dulu baru terbuka)
  useEffect(() => {
    if (isOpen) {
      setIsReportsOpen(false);
      setIsPhotosOpen(false);
      setIsKontenOpen(false);
    }
  }, [isOpen]);

  const [showInstallModal, setShowInstallModal] = useState(false);
  const { installPrompt, isStandalone, triggerInstall } = usePwaInstall();
  if (!user) return null;

  const isAdmin = user.role.toLowerCase() === 'admin';

  return (
    <>
      {/* Sidebar Overlay */}
      {isOpen && (
        <div 
          className="absolute inset-0 bg-black/40 backdrop-blur-sm z-50 transition-opacity"
          onClick={onClose}
        ></div>
      )}

      {/* Sidebar Panel */}
      <div className={`absolute top-0 left-0 h-full w-[80%] max-w-[300px] bg-white z-50 shadow-2xl transition-transform duration-300 ease-in-out flex flex-col ${isOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="p-5 flex justify-between items-center border-b border-gray-100 bg-gray-50/50">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 bg-gradient-to-tr from-indigo-100 to-purple-50 rounded-xl flex items-center justify-center text-indigo-600 font-bold border border-indigo-50 overflow-hidden">
              {user.photo ? (
                <img src={user.photo} alt="Profile" className="w-full h-full object-cover" />
              ) : (
                user.name.charAt(0).toUpperCase()
              )}
            </div>
            <div>
              <h3 className="font-bold text-gray-900 leading-none">{user.name}</h3>
              <p className="text-xs text-gray-500 font-medium capitalize mt-1">{user.role}</p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-2 text-gray-400 hover:text-gray-600 bg-white rounded-full shadow-sm border border-gray-100"
          >
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          <div className="space-y-1">
            <Link 
              to="/profile" 
              onClick={onClose}
              className="flex items-center gap-3 p-3 rounded-xl hover:bg-gray-50 transition-colors text-gray-700 font-medium"
            >
              <User size={20} className="text-gray-400" />
              <span>Profil Saya</span>
            </Link>

            <Link 
              to="/live-attendance" 
              onClick={onClose}
              className="flex items-center justify-between p-3 rounded-xl hover:bg-emerald-50/70 transition-colors text-gray-700 font-medium group"
            >
              <div className="flex items-center gap-3">
                <div className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600 group-hover:bg-emerald-100 transition-colors">
                  <Radio size={18} className="animate-pulse" />
                </div>
                <span className="font-semibold text-gray-800">Live Kehadiran</span>
              </div>
              <span className="flex h-2 w-2 relative">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
              </span>
            </Link>

            <Link 
              to="/pengajuan-izin" 
              onClick={onClose}
              className="flex items-center gap-3 p-3 rounded-xl hover:bg-gray-50 transition-colors text-gray-700 font-medium"
            >
              <FileText size={20} className="text-gray-400" />
              <span>Pengajuan Izin</span>
            </Link>

            {/* Rekap Konten - bisa dilihat semua orang */}
            <Link 
              to="/konten/rekap" 
              onClick={onClose}
              className="flex items-center gap-3 p-3 rounded-xl hover:bg-yellow-50 transition-colors text-gray-700 font-medium group"
            >
              <div className="p-1.5 rounded-lg bg-yellow-50 text-yellow-600 group-hover:bg-yellow-100 transition-colors">
                <Trophy size={18} />
              </div>
              <span>Rekap Konten</span>
            </Link>

            <button
              onClick={() => {
                if (installPrompt) {
                  triggerInstall();
                } else {
                  setShowInstallModal(true);
                }
              }}
              className="w-full flex items-center gap-3 p-3 rounded-xl bg-blue-50/80 hover:bg-blue-100/80 text-blue-700 transition-colors text-left font-bold text-sm"
            >
              <div className="p-1 rounded-lg bg-blue-600 text-white">
                <Download size={14} />
              </div>
              <span>{isStandalone ? 'Info Aplikasi PWA' : 'Pasang Aplikasi (PWA)'}</span>
            </button>
          </div>

          {isAdmin && (
            <div className="mt-8">
              <h4 className="text-[10px] font-bold text-gray-400 uppercase tracking-widest px-3 mb-3">Menu Admin</h4>
              <div className="space-y-1">
                {/* 1. Foto Kehadiran (Collapsible Sub-menu) */}
                <div>
                  <button 
                    onClick={() => setIsPhotosOpen(!isPhotosOpen)}
                    className={`w-full flex items-center justify-between p-3 rounded-xl hover:bg-gray-50 transition-colors text-left group ${
                      isPhotosPath ? 'bg-rose-50/40' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3 text-gray-700 font-medium">
                      <div className="p-1.5 rounded-lg bg-rose-50 text-rose-600 group-hover:bg-rose-100 transition-colors">
                        <Camera size={18} />
                      </div>
                      <span className={isPhotosPath ? 'font-bold text-gray-900' : ''}>Foto Kehadiran</span>
                    </div>
                    {isPhotosOpen ? (
                      <ChevronDown size={16} className="text-gray-400 transition-transform" />
                    ) : (
                      <ChevronRight size={16} className="text-gray-300" />
                    )}
                  </button>

                  {/* Sub-menu Items */}
                  {isPhotosOpen && (
                    <div className="pl-4 pr-1 py-1 space-y-1 bg-gray-50/70 rounded-2xl mt-1 border border-gray-100">
                      <Link
                        to="/admin/attendance-photos"
                        onClick={onClose}
                        className="flex items-center gap-2.5 p-2.5 rounded-xl hover:bg-white text-xs font-semibold text-gray-700 transition-all shadow-none hover:shadow-xs group"
                      >
                        <div className="p-1 rounded-md bg-rose-100 text-rose-600">
                          <Camera size={13} />
                        </div>
                        <span>Galeri Foto Kehadiran</span>
                      </Link>

                      <Link
                        to="/admin/attendance-photos/cleanup"
                        onClick={onClose}
                        className="flex items-center gap-2.5 p-2.5 rounded-xl hover:bg-white text-xs font-semibold text-gray-700 transition-all shadow-none hover:shadow-xs group"
                      >
                        <div className="p-1 rounded-md bg-red-100 text-red-600">
                          <Trash2 size={13} />
                        </div>
                        <span>Hapus Foto Kehadiran</span>
                      </Link>
                    </div>
                  )}
                </div>

                {/* 2. Jadwal Shift */}
                <Link 
                  to="/admin/schedule" 
                  onClick={onClose}
                  className="w-full flex items-center justify-between p-3 rounded-xl hover:bg-gray-50 transition-colors text-left group"
                >
                  <div className="flex items-center gap-3 text-gray-700 font-medium">
                    <div className="p-1.5 rounded-lg bg-purple-50 text-purple-600 group-hover:bg-purple-100 transition-colors">
                      <CalendarDays size={18} />
                    </div>
                    <span>Jadwal Shift</span>
                  </div>
                  <ChevronRight size={16} className="text-gray-300" />
                </Link>

                {/* 3. Persetujuan Lembur */}
                <Link 
                  to="/admin/overtime" 
                  onClick={onClose}
                  className="w-full flex items-center justify-between p-3 rounded-xl hover:bg-gray-50 transition-colors text-left group"
                >
                  <div className="flex items-center gap-3 text-gray-700 font-medium">
                    <div className="p-1.5 rounded-lg bg-amber-50 text-amber-600 group-hover:bg-amber-100 transition-colors">
                      <Clock size={18} />
                    </div>
                    <span>Persetujuan Lembur</span>
                  </div>
                  <ChevronRight size={16} className="text-gray-300" />
                </Link>

                {/* 2. Kontrol Akun Pengguna */}
                <Link 
                  to="/admin/users" 
                  onClick={onClose}
                  className="w-full flex items-center justify-between p-3 rounded-xl hover:bg-gray-50 transition-colors text-left group"
                >
                  <div className="flex items-center gap-3 text-gray-700 font-medium">
                    <div className="p-1.5 rounded-lg bg-blue-50 text-blue-600 group-hover:bg-blue-100 transition-colors">
                      <Users size={18} />
                    </div>
                    <span>Kontrol Akun Pengguna</span>
                  </div>
                  <ChevronRight size={16} className="text-gray-300" />
                </Link>
                
                {/* 3. Laporan Presensi (Collapsible Sub-menu) */}
                <div>
                  <button 
                    onClick={() => setIsReportsOpen(!isReportsOpen)}
                    className={`w-full flex items-center justify-between p-3 rounded-xl hover:bg-gray-50 transition-colors text-left group ${
                      isReportsPath ? 'bg-green-50/40' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3 text-gray-700 font-medium">
                      <div className="p-1.5 rounded-lg bg-green-50 text-green-600 group-hover:bg-green-100 transition-colors">
                        <FileText size={18} />
                      </div>
                      <span className={isReportsPath ? 'font-bold text-gray-900' : ''}>Laporan Presensi</span>
                    </div>
                    {isReportsOpen ? (
                      <ChevronDown size={16} className="text-gray-400 transition-transform" />
                    ) : (
                      <ChevronRight size={16} className="text-gray-300" />
                    )}
                  </button>

                  {/* Sub-menu Items */}
                  {isReportsOpen && (
                    <div className="pl-4 pr-1 py-1 space-y-1 bg-gray-50/70 rounded-2xl mt-1 border border-gray-100">
                      <Link
                        to="/admin/reports/late"
                        onClick={onClose}
                        className="flex items-center justify-between p-2.5 rounded-xl hover:bg-white text-xs font-bold text-gray-800 transition-all shadow-none hover:shadow-xs group"
                      >
                        <div className="flex items-center gap-2.5">
                          <div className="p-1 rounded-md bg-red-100 text-red-600">
                            <AlertTriangle size={13} />
                          </div>
                          <span>Rekap Telat</span>
                        </div>
                        <span className="text-[9px] bg-red-600 text-white font-black px-1.5 py-0.5 rounded-md uppercase">
                          Utama
                        </span>
                      </Link>

                      <Link
                        to="/admin/reports/daily"
                        onClick={onClose}
                        className="flex items-center gap-2.5 p-2.5 rounded-xl hover:bg-white text-xs font-semibold text-gray-700 transition-all"
                      >
                        <div className="p-1 rounded-md bg-emerald-100 text-emerald-600">
                          <CalendarCheck size={13} />
                        </div>
                        <span>Rekap Harian Kehadiran</span>
                      </Link>

                      <Link
                        to="/admin/reports/monthly"
                        onClick={onClose}
                        className="flex items-center gap-2.5 p-2.5 rounded-xl hover:bg-white text-xs font-semibold text-gray-700 transition-all"
                      >
                        <div className="p-1 rounded-md bg-blue-100 text-blue-600">
                          <BarChart3 size={13} />
                        </div>
                        <span>Rekapan Bulanan</span>
                      </Link>
                    </div>
                  )}
                </div>

                {/* 4. Manajemen Divisi & Shift */}
                <Link 
                  to="/admin/divisions" 
                  onClick={onClose}
                  className="w-full flex items-center justify-between p-3 rounded-xl hover:bg-gray-50 transition-colors text-left group"
                >
                  <div className="flex items-center gap-3 text-gray-700 font-medium">
                    <div className="p-1.5 rounded-lg bg-indigo-50 text-indigo-600 group-hover:bg-indigo-100 transition-colors">
                      <Briefcase size={18} />
                    </div>
                    <span>Manajemen Divisi & Shift</span>
                  </div>
                  <ChevronRight size={16} className="text-gray-300" />
                </Link>

                {/* 5. Manajemen Lokasi */}
                <Link 
                  to="/admin/locations" 
                  onClick={onClose}
                  className="w-full flex items-center justify-between p-3 rounded-xl hover:bg-gray-50 transition-colors text-left group"
                >
                  <div className="flex items-center gap-3 text-gray-700 font-medium">
                    <div className="p-1.5 rounded-lg bg-red-50 text-red-600 group-hover:bg-red-100 transition-colors">
                      <MapPin size={18} />
                    </div>
                    <span>Manajemen Lokasi</span>
                  </div>
                  <ChevronRight size={16} className="text-gray-300" />
                </Link>

                {/* 6. Kelola Izin */}
                <Link 
                  to="/admin/leave-requests" 
                  onClick={onClose}
                  className="w-full flex items-center justify-between p-3 rounded-xl hover:bg-gray-50 transition-colors text-left group"
                >
                  <div className="flex items-center gap-3 text-gray-700 font-medium">
                    <div className="p-1.5 rounded-lg bg-amber-50 text-amber-600 group-hover:bg-amber-100 transition-colors">
                      <FileText size={18} />
                    </div>
                    <span>Kelola Izin</span>
                  </div>
                  <ChevronRight size={16} className="text-gray-300" />
                </Link>

                {/* 6b. Suntik Presensi (Terkunci PIN) */}
                <Link 
                  to="/admin/inject-attendance" 
                  onClick={onClose}
                  className="w-full flex items-center justify-between p-3 rounded-xl hover:bg-rose-50/70 transition-colors text-left group"
                >
                  <div className="flex items-center gap-3 text-gray-700 font-medium">
                    <div className="p-1.5 rounded-lg bg-rose-50 text-rose-600 group-hover:bg-rose-100 transition-colors">
                      <Lock size={18} />
                    </div>
                    <span>Suntik Presensi</span>
                  </div>
                  <ChevronRight size={16} className="text-gray-300" />
                </Link>

                {/* 7. KONTEN (Collapsible Sub-menu) */}
                <div>
                  <button 
                    onClick={() => setIsKontenOpen(!isKontenOpen)}
                    className={`w-full flex items-center justify-between p-3 rounded-xl hover:bg-gray-50 transition-colors text-left group ${
                      isKontenPath ? 'bg-violet-50/40' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3 text-gray-700 font-medium">
                      <div className="p-1.5 rounded-lg bg-violet-50 text-violet-600 group-hover:bg-violet-100 transition-colors">
                        <Video size={18} />
                      </div>
                      <span className={isKontenPath ? 'font-bold text-gray-900' : ''}>Konten</span>
                    </div>
                    {isKontenOpen ? (
                      <ChevronDown size={16} className="text-gray-400 transition-transform" />
                    ) : (
                      <ChevronRight size={16} className="text-gray-300" />
                    )}
                  </button>

                  {isKontenOpen && (
                    <div className="pl-4 pr-1 py-1 space-y-1 bg-gray-50/70 rounded-2xl mt-1 border border-gray-100">
                      <Link
                        to="/admin/konten/atur"
                        onClick={onClose}
                        className="flex items-center gap-2.5 p-2.5 rounded-xl hover:bg-white text-xs font-semibold text-gray-700 transition-all shadow-none hover:shadow-xs group"
                      >
                        <div className="p-1 rounded-md bg-violet-100 text-violet-600">
                          <Settings2 size={13} />
                        </div>
                        <span>Atur Fee</span>
                      </Link>

                      <Link
                        to="/admin/konten/input"
                        onClick={onClose}
                        className="flex items-center gap-2.5 p-2.5 rounded-xl hover:bg-white text-xs font-semibold text-gray-700 transition-all shadow-none hover:shadow-xs group"
                      >
                        <div className="p-1 rounded-md bg-blue-100 text-blue-600">
                          <Video size={13} />
                        </div>
                        <span>Input Konten</span>
                      </Link>

                      <Link
                        to="/admin/konten/rekap"
                        onClick={onClose}
                        className="flex items-center gap-2.5 p-2.5 rounded-xl hover:bg-white text-xs font-semibold text-gray-700 transition-all shadow-none hover:shadow-xs group"
                      >
                        <div className="p-1 rounded-md bg-green-100 text-green-600">
                          <Trophy size={13} />
                        </div>
                        <span>Rekap Konten</span>
                      </Link>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
        
        <div className="p-4 border-t border-gray-100">
          <button 
            onClick={logout}
            className="flex items-center gap-3 p-3 w-full rounded-xl hover:bg-red-50 text-red-600 font-bold transition-colors"
          >
            <LogOut size={20} />
            <span>Keluar</span>
          </button>
        </div>
      </div>

      <InstallPwaModal
        isOpen={showInstallModal}
        onClose={() => setShowInstallModal(false)}
        onInstall={triggerInstall}
        canDirectInstall={!!installPrompt}
      />
    </>
  );
};

export default SidebarMenu;
