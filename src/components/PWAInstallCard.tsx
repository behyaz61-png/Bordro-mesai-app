import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Smartphone, Download, Share, X, WifiOff } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '@/hooks/usePWAInstall';

export function PWAInstallCard() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled || (!isInstallable && !isIOS)) {
    return null;
  }

  return (
    <>
      <div className="bg-card rounded-2xl shadow-sm p-4 border-l-4 border-primary flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-primary-light text-primary flex items-center justify-center shrink-0">
            <Smartphone size={16} />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-900">Ana Ekrana Ekle</p>
            <p className="text-[10px] text-slate-400 mt-0.5">
              Tam ekran ve çevrimdışı uygulama olarak kullanın
            </p>
          </div>
        </div>
        {isInstallable ? (
          <button
            type="button"
            onClick={install}
            className="shrink-0 flex items-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-white active:scale-95 transition"
          >
            <Download size={14} /> Yükle
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setShowIOSGuide(true)}
            className="shrink-0 flex items-center gap-1.5 rounded-xl bg-primary-light px-3 py-2 text-xs font-semibold text-primary active:scale-95 transition"
          >
            <Share size={14} /> Yükle
          </button>
        )}
      </div>

      {showIOSGuide &&
        createPortal(
          <div data-app-portal="true" className="fixed inset-0 z-[100000] flex items-end sm:items-center justify-center bg-slate-900/50 p-4">
            <div className="w-full max-w-sm rounded-2xl bg-card p-5 shadow-2xl space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">iPhone / iPad Ana Ekrana Ekleme</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400"
                  aria-label="Kapat"
                >
                  <X size={16} />
                </button>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                1. Safari alt menüsündeki <strong>Paylaş</strong> simgesine dokunun.
                <br />
                2. Aşağı kaydırıp <strong>Ana Ekrana Ekle</strong> seçeneğine dokunun.
                <br />
                3. Sağ üstten <strong>Ekle</strong> diyerek tam ekran kullanmaya başlayın.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full rounded-xl bg-primary py-2.5 text-xs font-semibold text-white active:scale-[0.98] transition"
              >
                Tamam
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

export function OfflineBanner() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-32 left-1/2 -translate-x-1/2 z-[99990] flex items-center gap-2 rounded-xl bg-amber-500 px-3.5 py-2 text-[11px] font-semibold text-white shadow-lg print:hidden">
      <WifiOff size={13} />
      <span>Çevrimdışı Mod — Kayıtlarınız yerel hafızada güvende</span>
    </div>
  );
}
