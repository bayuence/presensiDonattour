import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { registerSW } from 'virtual:pwa-register'

// Jika di-host di domain terpisah (mis. presensi.donattour.com), arahkan semua /api/* ke backend API
const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
if (API_BASE) {
  const originalFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    if (typeof input === 'string' && input.startsWith('/api/')) {
      return originalFetch(`${API_BASE}${input}`, init);
    }
    return originalFetch(input, init);
  };
}

// Auto-update PWA: unduh versi baru segera dan muat ulang halaman secara otomatis
const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    updateSW(true);
  },
  onOfflineReady() {
    console.log('[PWA] Aplikasi siap bekerja secara offline.');
  },
  onRegisteredSW(_swUrl, r) {
    if (r) {
      // Periksa update setiap kali user membuka kembali tab
      window.addEventListener('focus', () => {
        r.update().catch(() => {});
      });
      // Periksa berkala setiap 5 menit
      setInterval(async () => {
        if ('connection' in navigator && !navigator.onLine) return;
        try {
          await r.update();
        } catch {}
      }, 5 * 60 * 1000);
    }
  }
});

// Otomatis reload saat Service Worker baru mengambil alih kendali
if ('serviceWorker' in navigator) {
  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!refreshing) {
      refreshing = true;
      window.location.reload();
    }
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
