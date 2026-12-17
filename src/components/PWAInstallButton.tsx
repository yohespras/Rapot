import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../lib/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } =
    usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // Sembunyikan tombol bila sudah berjalan di mode aplikasi (standalone)
  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        title="Pasang aplikasi agar terbuka penuh tanpa bilah link browser"
        className={`inline-flex items-center gap-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 hover:bg-slate-200/80 dark:hover:bg-slate-700 font-semibold transition-colors whitespace-nowrap shrink-0 ${
          compact
            ? 'px-2.5 py-1.5 text-[11px] sm:text-xs'
            : 'px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs'
        }`}
      >
        <Download className="w-3.5 h-3.5 text-[#0F4C81] dark:text-sky-400 shrink-0" />
        <span className={compact ? '' : 'hidden sm:inline'}>Instal App</span>
      </button>
    );
  }

  if (isIOS || isAndroid) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          title="Cara buka sebagai aplikasi tanpa bilah link browser"
          className={`inline-flex items-center gap-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 hover:bg-slate-200/80 dark:hover:bg-slate-700 font-semibold transition-colors whitespace-nowrap shrink-0 ${
            compact
              ? 'px-2.5 py-1.5 text-[11px] sm:text-xs'
              : 'px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs'
          }`}
        >
          <Smartphone className="w-3.5 h-3.5 text-[#0F4C81] dark:text-sky-400 shrink-0" />
          <span className={compact ? '' : 'hidden sm:inline'}>Mode App</span>
        </button>

        {showGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
            onClick={() => setShowGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-xl space-y-3"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-[#0F4C81] dark:text-sky-400 shrink-0" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Buka Tanpa Bilah Link Browser
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  aria-label="Tutup panduan"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {isIOS ? (
                <ol className="text-xs text-slate-600 dark:text-slate-300 space-y-1.5 list-decimal pl-4 leading-relaxed">
                  <li>
                    Ketuk ikon <strong>Bagikan (Share)</strong> di bilah bawah
                    Safari.
                  </li>
                  <li>
                    Gulir lalu pilih <strong>Tambah ke Layar Utama</strong>{' '}
                    (Add to Home Screen).
                  </li>
                  <li>
                    Buka aplikasi dari ikon di layar utama agar tampil penuh
                    tanpa link di atas.
                  </li>
                </ol>
              ) : (
                <ol className="text-xs text-slate-600 dark:text-slate-300 space-y-1.5 list-decimal pl-4 leading-relaxed">
                  <li>
                    Jika dibuka dari WhatsApp/aplikasi lain, ketuk menu{' '}
                    <strong>⋮</strong> lalu pilih{' '}
                    <strong>Buka di Chrome</strong>.
                  </li>
                  <li>
                    Di Chrome, ketuk menu <strong>⋮</strong> lalu pilih{' '}
                    <strong>Instal aplikasi</strong> atau{' '}
                    <strong>Tambahkan ke layar utama</strong>.
                  </li>
                  <li>
                    Jalankan dari ikon layar utama agar tampil penuh tanpa link
                    website di bagian atas.
                  </li>
                </ol>
              )}
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full py-2 text-xs font-semibold rounded-lg bg-[#0F4C81] text-white hover:bg-[#0c3d68] transition-colors"
              >
                Mengerti
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
