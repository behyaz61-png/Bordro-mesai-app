import { useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { hideBottomBanner, showBottomBanner } from '@/lib/admob';

export default function AdBanner() {
  const isNative = Capacitor.isNativePlatform();

  useEffect(() => {
    if (!isNative) return;
    void showBottomBanner(58);
    return () => {
      void hideBottomBanner();
    };
  }, [isNative]);

  // Web tarayıcıda önizleme/test reklam kutusu gösterme (ekran tertemiz kalsın)
  if (!isNative) {
    return null;
  }

  // Android cihazda alt navigasyon çubuğunun üstündeki AdMob banner alanı için yükseklik ayırır
  return <div className="h-[54px] w-full bg-surface/95 border-t border-slate-200/80 print:hidden" aria-hidden="true" />;
}
