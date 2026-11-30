import { useState, useEffect, useRef } from "react";
import { useAuth } from "../context/AuthContext";
import {
  FileText,
  Calendar,
  Camera,
  Upload,
  CheckCircle2,
  XCircle,
  Clock,
  Loader2,
  Trash2,
  Eye,
  X,
  AlertCircle,
  Send,
} from "lucide-react";

type LeaveRequest = {
  id: string;
  userId: string;
  requestDate: string;
  reason: string;
  type?: "izin" | "sakit";
  photo: string;
  status: "pending" | "approved" | "rejected";
  adminNote?: string | null;
  createdAt: string;
};

const LeaveRequestPage = () => {
  const { user } = useAuth();
  const today = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const todayStr = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;

  const [requestDate, setRequestDate] = useState(todayStr);
  const [leaveType, setLeaveType] = useState<"izin" | "sakit">("izin");
  const [reason, setReason] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoSizeKb, setPhotoSizeKb] = useState<number>(0);
  const [compressing, setCompressing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [previewPhoto, setPreviewPhoto] = useState<string | null>(null);

  const fileRef = useRef<HTMLInputElement>(null);
  const camRef = useRef<HTMLInputElement>(null);

  const fetchRequests = async () => {
    if (!user?.id) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/leave-requests?userId=${user.id}`);
      const data = await res.json();
      if (data.success) setRequests(data.requests || []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRequests();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setErrorMsg("File harus berupa gambar.");
      return;
    }
    setErrorMsg("");
    setCompressing(true);

    const reader = new FileReader();
    reader.onloadend = () => {
      const img = new Image();
      img.onload = () => {
        // Kompres iteratif agar ukuran <= 100KB
        const TARGET_BYTES = 100 * 1024; // 100 KB
        let maxDim = 800;
        let quality = 0.8;
        let result = "";

        const renderCompressed = (dim: number, q: number) => {
          let w = img.width;
          let h = img.height;
          if (w > h) {
            if (w > dim) {
              h = Math.round((h * dim) / w);
              w = dim;
            }
          } else {
            if (h > dim) {
              w = Math.round((w * dim) / h);
              h = dim;
            }
          }
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          canvas.getContext("2d")?.drawImage(img, 0, 0, w, h);
          return canvas.toDataURL("image/jpeg", q);
        };

        result = renderCompressed(maxDim, quality);
        while (result.length * 0.75 > TARGET_BYTES && quality > 0.2) {
          quality = Math.max(0.2, +(quality - 0.1).toFixed(1));
          result = renderCompressed(maxDim, quality);
        }
        // Jika masih > 100KB, kecilkan resolusi
        while (result.length * 0.75 > TARGET_BYTES && maxDim > 360) {
          maxDim -= 120;
          result = renderCompressed(maxDim, 0.5);
        }

        const sizeKb = Math.max(1, Math.round((result.length * 0.75) / 1024));
        setPhoto(result);
        setPhotoSizeKb(sizeKb);
        setCompressing(false);
      };
      img.onerror = () => {
        setErrorMsg("Gagal memproses gambar.");
        setCompressing(false);
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");
    if (!requestDate) {
      setErrorMsg("Pilih tanggal izin terlebih dahulu.");
      return;
    }
    if (!reason.trim()) {
      setErrorMsg("Keterangan izin wajib diisi.");
      return;
    }
    if (!photo) {
      setErrorMsg("Bukti foto wajib disertakan.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/leave-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user!.id,
          requestDate,
          reason: reason.trim(),
          type: leaveType,
          photo,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setSuccessMsg(`Pengajuan ${leaveType === "sakit" ? "sakit" : "izin"} berhasil dikirim!`);
        setReason("");
        setLeaveType("izin");
        setPhoto(null);
        setPhotoSizeKb(0);
        fetchRequests();
        setTimeout(() => setSuccessMsg(""), 4000);
      } else {
        setErrorMsg(data.error || "Gagal mengirim pengajuan.");
      }
    } catch {
      setErrorMsg("Terjadi kesalahan jaringan.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm("Batalkan / hapus pengajuan izin ini?")) return;
    setProcessingId(id);
    try {
      const res = await fetch(`/api/leave-requests/${id}`, { method: "DELETE" });
      const data = await res.json();
      if (data.success) setRequests((prev) => prev.filter((r) => r.id !== id));
    } catch {
      alert("Gagal menghapus.");
    } finally {
      setProcessingId(null);
    }
  };

  const fmtDate = (d: string) => {
    try {
      const [y, m, dd] = d.split("-").map(Number);
      return new Date(y, m - 1, dd).toLocaleDateString("id-ID", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      });
    } catch {
      return d;
    }
  };

  const StatusBadge = ({ status }: { status: string }) => {
    if (status === "approved")
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <CheckCircle2 size={12} /> Disetujui
        </span>
      );
    if (status === "rejected")
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-red-50 text-red-700 border border-red-200">
          <XCircle size={12} /> Ditolak
        </span>
      );
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
        <Clock size={12} /> Menunggu
      </span>
    );
  };

  return (
    <div className="max-w-lg mx-auto px-4 pt-5 pb-28 space-y-5">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="h-2 bg-indigo-600 w-full" />
        <div className="p-5 flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <FileText size={22} />
          </div>
          <div>
            <h1 className="text-base font-extrabold text-gray-900">Pengajuan Izin</h1>
            <p className="text-xs text-gray-500 mt-0.5">
              Pilih tanggal, ketik keterangan izin, dan wajib sertakan foto bukti.
            </p>
          </div>
        </div>
      </div>

      {/* Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-4"
      >
        <h2 className="text-xs font-extrabold text-gray-800 uppercase tracking-wider">
          Form Ajukan Izin Baru
        </h2>
        {errorMsg && (
          <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
            <AlertCircle size={15} className="shrink-0 mt-0.5" />
            {errorMsg}
          </div>
        )}
        {successMsg && (
          <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
            <CheckCircle2 size={15} />
            {successMsg}
          </div>
        )}

        {/* Jenis Pengajuan: Izin vs Sakit */}
        <div>
          <label className="block text-xs font-bold text-gray-700 mb-1.5">
            Jenis Pengajuan <span className="text-red-500">*</span>
          </label>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setLeaveType("izin")}
              className={`p-3 rounded-xl border text-left transition-all ${
                leaveType === "izin"
                  ? "bg-amber-50 border-amber-500 ring-2 ring-amber-200"
                  : "bg-gray-50 border-gray-200 hover:bg-gray-100"
              }`}
            >
              <div className="text-xs font-extrabold text-gray-900">📋 Izin</div>
              <div className="text-[10px] font-semibold text-amber-700 mt-0.5">
                Potong gaji
              </div>
            </button>
            <button
              type="button"
              onClick={() => setLeaveType("sakit")}
              className={`p-3 rounded-xl border text-left transition-all ${
                leaveType === "sakit"
                  ? "bg-sky-50 border-sky-500 ring-2 ring-sky-200"
                  : "bg-gray-50 border-gray-200 hover:bg-gray-100"
              }`}
            >
              <div className="text-xs font-extrabold text-gray-900">🤒 Sakit</div>
              <div className="text-[10px] font-semibold text-sky-700 mt-0.5">
                Tidak potong gaji
              </div>
            </button>
          </div>
        </div>

        {/* Tanggal */}
        <div>
          <label className="block text-xs font-bold text-gray-700 mb-1.5">
            Tanggal Izin <span className="text-red-500">*</span>
          </label>
          <div className="relative">
            <Calendar
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-indigo-500 pointer-events-none"
            />
            <input
              type="date"
              value={requestDate}
              onChange={(e) => setRequestDate(e.target.value)}
              required
              className="w-full pl-10 pr-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm font-semibold text-gray-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
            />
          </div>
          {requestDate && (
            <p className="text-[11px] text-indigo-600 font-semibold mt-1 px-1">
              {fmtDate(requestDate)}
            </p>
          )}
          <p className="text-[11px] text-gray-400 mt-1 px-1">
            Bebas pilih tanggal apa saja (termasuk tanggal yang sudah lewat).
          </p>
        </div>

        {/* Keterangan */}
        <div>
          <label className="block text-xs font-bold text-gray-700 mb-1.5">
            Keterangan Izin <span className="text-red-500">*</span>
          </label>
          <textarea
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Ketik alasan / keterangan izin secara jelas..."
            required
            className="w-full p-3.5 bg-gray-50 border border-gray-200 rounded-xl text-sm text-gray-900 placeholder:text-gray-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent resize-none"
          />
        </div>

        {/* Foto */}
        <div>
          <label className="block text-xs font-bold text-gray-700 mb-1.5">
            Bukti Foto <span className="text-red-500">* (Wajib)</span>
          </label>
          <input
            ref={camRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFile}
            className="hidden"
          />
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            onChange={handleFile}
            className="hidden"
          />
          {compressing ? (
            <div className="border-2 border-dashed border-indigo-200 bg-indigo-50/40 rounded-2xl p-6 flex flex-col items-center gap-2">
              <Loader2 size={24} className="animate-spin text-indigo-600" />
              <span className="text-xs font-semibold text-indigo-600">
                Mengompres foto (maks 100KB)...
              </span>
            </div>
          ) : photo ? (
            <div className="relative rounded-2xl overflow-hidden border border-gray-200 bg-gray-900">
              <img
                src={photo}
                alt="Preview"
                className="w-full max-h-56 object-contain mx-auto"
              />
              <div className="p-2.5 bg-white border-t border-gray-100 flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-600 flex items-center gap-1">
                  <CheckCircle2 size={14} /> Foto siap ({photoSizeKb} KB)
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="px-2.5 py-1.5 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold"
                  >
                    Ganti
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPhoto(null);
                      setPhotoSizeKb(0);
                    }}
                    className="p-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-600"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="border-2 border-dashed border-gray-200 hover:border-indigo-300 bg-gray-50 rounded-2xl p-5 text-center">
              <div className="w-11 h-11 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto mb-2.5">
                <Camera size={20} />
              </div>
              <p className="text-xs font-bold text-gray-700 mb-1">Lampirkan Foto Bukti</p>
              <p className="text-[11px] text-gray-400 mb-3">
                Otomatis dikompres di bawah 100KB agar hemat penyimpanan
              </p>
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => camRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold active:scale-95"
                >
                  <Camera size={14} /> Kamera
                </button>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-gray-200 text-gray-700 text-xs font-bold active:scale-95"
                >
                  <Upload size={14} /> Galeri
                </button>
              </div>
            </div>
          )}
        </div>

        <button
          type="submit"
          disabled={submitting || compressing || !requestDate || !reason.trim() || !photo}
          className="w-full py-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-300 disabled:text-gray-500 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition-all active:scale-[0.99] disabled:cursor-not-allowed"
        >
          {submitting ? (
            <>
              <Loader2 size={18} className="animate-spin" /> Mengirim...
            </>
          ) : (
            <>
              <Send size={16} /> Kirim Pengajuan Izin
            </>
          )}
        </button>
      </form>

      {/* Daftar Riwayat Milik Akun Sendiri */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-100">
          <h2 className="text-xs font-extrabold text-gray-800 uppercase tracking-wider">
            Riwayat Pengajuan Izin Saya
          </h2>
        </div>

        <div className="divide-y divide-gray-100">
          {loading ? (
            <div className="p-8 flex flex-col items-center gap-2 text-gray-400">
              <Loader2 size={22} className="animate-spin text-indigo-500" />
              <span className="text-xs">Memuat...</span>
            </div>
          ) : requests.length === 0 ? (
            <div className="p-8 text-center">
              <div className="w-11 h-11 rounded-full bg-gray-50 flex items-center justify-center mx-auto mb-2">
                <FileText size={20} className="text-gray-300" />
              </div>
              <p className="text-xs font-bold text-gray-500">Belum ada pengajuan izin</p>
            </div>
          ) : (
            requests.map((item) => {
              const busy = processingId === item.id;
              return (
                <div
                  key={item.id}
                  className="p-4 space-y-3 hover:bg-gray-50/50 transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="text-xs font-bold text-indigo-600">
                          {fmtDate(item.requestDate)}
                        </p>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            item.type === "sakit"
                              ? "bg-sky-50 text-sky-700 border-sky-200"
                              : "bg-amber-50 text-amber-700 border-amber-200"
                          }`}
                        >
                          {item.type === "sakit" ? "🤒 Sakit (Tidak Potong Gaji)" : "📋 Izin (Potong Gaji)"}
                        </span>
                      </div>
                      <p className="text-[10px] text-gray-400 mt-0.5">
                        {new Date(item.createdAt).toLocaleString("id-ID", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                    </div>
                    <StatusBadge status={item.status} />
                  </div>

                  <div className="flex items-start gap-3 bg-gray-50 p-3 rounded-xl border border-gray-100">
                    {item.photo && (
                      <button
                        type="button"
                        onClick={() => setPreviewPhoto(item.photo)}
                        className="relative w-16 h-16 rounded-lg overflow-hidden border border-gray-200 shrink-0 bg-black group"
                      >
                        <img
                          src={item.photo}
                          alt="Bukti"
                          className="w-full h-full object-cover group-hover:opacity-70 transition-opacity"
                        />
                        <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                          <Eye size={16} className="text-white" />
                        </div>
                      </button>
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-0.5">
                        Keterangan:
                      </p>
                      <p className="text-xs text-gray-800 font-medium break-words">
                        {item.reason}
                      </p>
                      {item.adminNote && (
                        <p className="text-[11px] text-gray-500 mt-1 italic">
                          Catatan Admin: {item.adminNote}
                        </p>
                      )}
                      {item.photo && (
                        <button
                          type="button"
                          onClick={() => setPreviewPhoto(item.photo)}
                          className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:underline"
                        >
                          <Eye size={12} /> Lihat Foto
                        </button>
                      )}
                    </div>
                  </div>

                  {item.status === "pending" && (
                    <div className="flex items-center justify-end">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDelete(item.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-gray-100 hover:bg-red-50 text-gray-600 hover:text-red-600 text-xs font-semibold"
                      >
                        <Trash2 size={13} /> Batalkan Pengajuan
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Preview Modal */}
      {previewPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-3 border-b border-gray-100 flex items-center justify-between">
              <span className="text-xs font-bold text-gray-700">Bukti Foto Izin</span>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="p-1.5 rounded-lg bg-gray-100 text-gray-600"
              >
                <X size={16} />
              </button>
            </div>
            <div className="bg-black max-h-[75vh] overflow-auto flex items-center justify-center">
              <img
                src={previewPhoto}
                alt="Bukti Izin"
                className="w-full h-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default LeaveRequestPage;
