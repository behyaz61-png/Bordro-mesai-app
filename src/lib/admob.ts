import { Capacitor } from '@capacitor/core';
import { AdMob, BannerAdPosition, BannerAdSize } from '@capacitor-community/admob';

/**
 * Canlı Google AdMob Servis Katmanı (@capacitor/core + @capacitor-community/admob)
 *
 * Web tarayıcıda (!Capacitor.isNativePlatform()) reklam SDK çağrısı yapılmaz.
 * Android (Capacitor) ortamında Uygulama Açılış (App Open) ve Alt Banner reklamlarını otomatik yönetir.
 */
export const ADMOB_CONFIG = {
  appId: 'ca-app-pub-4684022422794312~5119886036',
  bannerId: 'ca-app-pub-4684022422794312/3200299702',
  appOpenId: 'ca-app-pub-4684022422794312/6564829646',
  isTesting: false,
} as const;

let initialized = false;
let initPromise: Promise<void> | null = null;
let appOpenTriggered = false;

export { Capacitor };

export async function initAdMob(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  if (initialized) return;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      await AdMob.initialize({
        initializeForTesting: ADMOB_CONFIG.isTesting,
      });
      initialized = true;
    } catch {
      // Fail silently if native AdMob SDK is unavailable
    } finally {
      initPromise = null;
    }
  })();

  return initPromise;
}

export async function showAppOpenAdOnStartup(): Promise<void> {
  if (appOpenTriggered) return;
  appOpenTriggered = true;

  // Never block web preview / PWA or offline devices
  if (!Capacitor.isNativePlatform()) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

  try {
    await initAdMob();
    await AdMob.loadAppOpen({
      adId: ADMOB_CONFIG.appOpenId,
    });
    await AdMob.showAppOpen();
  } catch {
    // Fail silently so app startup is never blocked
  }
}

export async function showBottomBanner(marginPx = 58): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;

  try {
    await initAdMob();
    await AdMob.showBanner({
      adId: ADMOB_CONFIG.bannerId,
      adSize: BannerAdSize.ADAPTIVE_BANNER,
      position: BannerAdPosition.BOTTOM_CENTER,
      margin: marginPx,
      isTesting: ADMOB_CONFIG.isTesting,
    });
  } catch {
    // Fail silently if banner fails to load
  }
}

export async function hideBottomBanner(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;

  try {
    await AdMob.hideBanner();
  } catch {
    // ignore
  }
}
