import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, Settings as SettingsIcon, BarChart3, CheckCircle2, X } from 'lucide-react';
import type { AppData } from '@/lib/types';
import { loadData, saveData } from '@/lib/storage';
import { syncRemoteLegislation } from '@/lib/remoteConfig';
import CalendarTab from '@/tabs/CalendarTab';
import SettingsTab from '@/tabs/SettingsTab';
import YearTab from '@/tabs/YearTab';
import { OfflineBanner } from '@/components/PWAInstallCard';
import AdBanner from '@/components/AdBanner';
import { showAppOpenAdOnStartup } from '@/lib/admob';

type Tab = 'calendar' | 'year' | 'settings';
const TABS: Tab[] = ['calendar', 'year', 'settings'];

function isSwipeExcludedTarget(target: EventTarget | null, boundary: HTMLElement | null): boolean {
  let el = target instanceof HTMLElement ? target : null;
  while (el && el !== boundary) {
    const tag = el.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.dataset.noSwipe !== undefined) {
      return true;
    }
    if (el.scrollWidth > el.clientWidth + 2) {
      const style = window.getComputedStyle(el);
      if (style.overflowX === 'auto' || style.overflowX === 'scroll') {
        return true;
      }
    }
    el = el.parentElement;
  }
  return false;
}

export default function App() {
  const [data, setData] = useState<AppData>(loadData);
  const [tab, setTab] = useState<Tab>('calendar');
  const [privacyOn, setPrivacyOn] = useState(false);
  const today = new Date();
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());

  const swipeRef = useRef<HTMLDivElement>(null);
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isAnimating, setIsAnimating] = useState(false);
  const [containerWidth, setContainerWidth] = useState(375);

  const animTimerRef = useRef<number | null>(null);
  const touchRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    lastX: number;
    lastTime: number;
    velocityX: number;
    locked: 'horizontal' | 'vertical' | null;
    width: number;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastTime: 0,
    velocityX: 0,
    locked: null,
    width: 375,
  });

  const [remoteUpdateToast, setRemoteUpdateToast] = useState<string | null>(null);
  const latestSettingsRef = useRef(data.settings);
  latestSettingsRef.current = data.settings;
  const didAutoSyncRef = useRef(false);

  useEffect(() => {
    saveData(data);
  }, [data]);

  useEffect(() => {
    void showAppOpenAdOnStartup();
  }, []);

  useEffect(() => {
    let active = true;
    let toastTimer: number | null = null;

    const runAutoSync = async () => {
      if (didAutoSyncRef.current) return;
      const currentSettings = latestSettingsRef.current;
      if (currentSettings.remoteAutoSync === false) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

      didAutoSyncRef.current = true;
      const res = await syncRemoteLegislation(currentSettings, { manual: false });
      if (!active) return;

      if (res.patch) {
        const patch = res.patch;
        setData((prev) => ({
          ...prev,
          settings: { ...prev.settings, ...patch },
        }));
      }

      if (res.updated) {
        setRemoteUpdateToast(res.message);
        toastTimer = window.setTimeout(() => {
          if (active) setRemoteUpdateToast(null);
        }, 5500);
      }
    };

    void runAutoSync();
    const handleOnline = () => {
      if (!didAutoSyncRef.current) {
        void runAutoSync();
      }
    };
    window.addEventListener('online', handleOnline);

    return () => {
      active = false;
      window.removeEventListener('online', handleOnline);
      if (toastTimer !== null) window.clearTimeout(toastTimer);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (animTimerRef.current !== null) {
        window.clearTimeout(animTimerRef.current);
      }
    };
  }, []);

  const activeIndex = TABS.indexOf(tab);

  const switchToTab = (nextTab: Tab) => {
    if (animTimerRef.current !== null) {
      window.clearTimeout(animTimerRef.current);
    }
    const changed = nextTab !== tab;
    setIsDragging(false);
    setDragOffset(0);
    setIsAnimating(true);
    setTab(nextTab);
    if (changed) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
    animTimerRef.current = window.setTimeout(() => {
      setIsAnimating(false);
      animTimerRef.current = null;
    }, 300);
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    if (document.body.style.overflow === 'hidden') return;
    if (isSwipeExcludedTarget(e.target, swipeRef.current)) return;

    const touch = e.touches[0];
    const width = swipeRef.current?.clientWidth || window.innerWidth || 375;
    setContainerWidth(width);

    touchRef.current = {
      active: true,
      startX: touch.clientX,
      startY: touch.clientY,
      lastX: touch.clientX,
      lastTime: performance.now(),
      velocityX: 0,
      locked: null,
      width,
    };
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const t = touchRef.current;
    if (!t.active || e.touches.length !== 1) return;

    const touch = e.touches[0];
    const dx = touch.clientX - t.startX;
    const dy = touch.clientY - t.startY;

    if (t.locked === null) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      if (Math.abs(dx) > Math.abs(dy) * 1.15) {
        t.locked = 'horizontal';
        if (animTimerRef.current !== null) {
          window.clearTimeout(animTimerRef.current);
          animTimerRef.current = null;
        }
        setIsAnimating(false);
        setIsDragging(true);
      } else {
        t.locked = 'vertical';
        t.active = false;
        return;
      }
    }

    if (t.locked !== 'horizontal') return;

    const now = performance.now();
    const dt = now - t.lastTime;
    if (dt > 0) {
      t.velocityX = (touch.clientX - t.lastX) / dt;
    }
    t.lastX = touch.clientX;
    t.lastTime = now;

    // Apply rubber-band damping at first/last tab boundaries
    let offset = dx;
    if ((activeIndex === 0 && dx > 0) || (activeIndex === TABS.length - 1 && dx < 0)) {
      offset = dx * 0.25;
    } else {
      offset = Math.max(-t.width, Math.min(t.width, dx));
    }

    setDragOffset(offset);
  };

  const finishSwipe = () => {
    const t = touchRef.current;
    if (!t.active) return;
    t.active = false;

    if (t.locked !== 'horizontal') {
      setIsDragging(false);
      setDragOffset(0);
      return;
    }

    const dx = t.lastX - t.startX;
    const vx = t.velocityX;
    const distThreshold = Math.min(t.width * 0.22, 72);

    let nextIdx = activeIndex;
    if ((dx < -distThreshold || (dx < -25 && vx < -0.32)) && activeIndex < TABS.length - 1) {
      nextIdx = activeIndex + 1;
    } else if ((dx > distThreshold || (dx > 25 && vx > 0.32)) && activeIndex > 0) {
      nextIdx = activeIndex - 1;
    }

    switchToTab(TABS[nextIdx]);
  };

  const showTransitionTrack = isDragging || isAnimating || dragOffset !== 0;
  const rawProgress = activeIndex - dragOffset / (containerWidth || 375);
  const visualProgress = Math.max(0, Math.min(TABS.length - 1, rawProgress));
  const visualActiveIdx = Math.round(visualProgress);

  return (
    <div className="min-h-screen bg-surface max-w-md mx-auto relative safe-x">
      <main
        ref={swipeRef}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={finishSwipe}
        onTouchCancel={finishSwipe}
        className="pb-[196px] overflow-x-clip touch-pan-y"
      >
        <div
          className="flex w-full will-change-transform"
          style={{
            transform: `translate3d(calc(${-activeIndex * 100}% + ${dragOffset}px), 0, 0)`,
            transition: isDragging ? 'none' : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          {/* Tab 0: Takvim & Bordro */}
          <section
            className={`w-full shrink-0 min-w-0 ${
              tab === 'calendar'
                ? ''
                : showTransitionTrack
                  ? 'max-h-[100vh] overflow-hidden'
                  : 'h-0 overflow-hidden pointer-events-none'
            }`}
            aria-hidden={tab !== 'calendar'}
          >
            <CalendarTab
              data={data}
              setData={setData}
              year={viewYear}
              month={viewMonth}
              onDateChange={(nextYear, nextMonth) => {
                setViewYear(nextYear);
                setViewMonth(nextMonth);
              }}
              privacyOn={privacyOn}
              onTogglePrivacy={() => setPrivacyOn((v) => !v)}
            />
          </section>

          {/* Tab 1: Yıllık Özet */}
          <section
            className={`w-full shrink-0 min-w-0 ${
              tab === 'year'
                ? ''
                : showTransitionTrack
                  ? 'max-h-[100vh] overflow-hidden'
                  : 'h-0 overflow-hidden pointer-events-none'
            }`}
            aria-hidden={tab !== 'year'}
          >
            <YearTab
              data={data}
              setData={setData}
              refYear={viewYear}
              refMonth={viewMonth}
              privacyOn={privacyOn}
              onTogglePrivacy={() => setPrivacyOn((v) => !v)}
            />
          </section>

          {/* Tab 2: Ayarlar */}
          <section
            className={`w-full shrink-0 min-w-0 ${
              tab === 'settings'
                ? ''
                : showTransitionTrack
                  ? 'max-h-[100vh] overflow-hidden'
                  : 'h-0 overflow-hidden pointer-events-none'
            }`}
            aria-hidden={tab !== 'settings'}
          >
            <div
              className="sticky top-0 z-20 rounded-b-3xl px-4 pb-3.5 safe-top-pad text-white shadow-md border-b-4 border-claret"
              style={{ background: 'linear-gradient(135deg, #0077C8 0%, #0068AD 54%, #8A1538 100%)' }}
            >
              <h1 className="text-sm font-semibold text-white">Ayarlar</h1>
              <p className="text-[11px] text-sky-100">Değişiklikler otomatik kaydedilir</p>
            </div>
            <SettingsTab data={data} setData={setData} year={viewYear} month={viewMonth} />
          </section>
        </div>
      </main>

      <OfflineBanner />

      {remoteUpdateToast &&
        createPortal(
          <div data-app-portal="true" className="fixed left-1/2 -translate-x-1/2 bottom-32 z-[100000] w-[calc(100%-2rem)] max-w-sm flex items-center justify-between gap-2 rounded-xl bg-gain px-3.5 py-2.5 text-xs font-semibold text-white shadow-lg animate-fade-in print:hidden">
            <span className="flex items-center gap-2 min-w-0">
              <CheckCircle2 size={15} className="shrink-0" />
              <span className="truncate">{remoteUpdateToast}</span>
            </span>
            <button
              type="button"
              onClick={() => setRemoteUpdateToast(null)}
              className="p-0.5 rounded hover:bg-white/20 shrink-0"
              aria-label="Kapat"
            >
              <X size={14} />
            </button>
          </div>,
          document.body,
        )}

      {/* Fixed bottom AdMob banner + navigation dock */}
      <div className="fixed bottom-0 left-0 right-0 z-[99999] max-w-md mx-auto print:hidden">
        <AdBanner />
        <nav className="bg-card/95 backdrop-blur border-t border-slate-200 safe-bottom">
        <div className="relative flex">
          <div
            className="pointer-events-none absolute top-0 left-0 h-[2.5px] w-1/3 flex justify-center"
            style={{
              transform: `translateX(${visualProgress * 100}%)`,
              transition: isDragging ? 'none' : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            <span className="h-full w-12 rounded-full bg-primary" />
          </div>

          <button
            onClick={() => switchToTab('calendar')}
            className={`flex-1 flex flex-col items-center gap-0.5 py-2.5 transition-colors ${
              visualActiveIdx === 0 ? 'text-primary' : 'text-slate-400'
            }`}
          >
            <CalendarDays size={22} strokeWidth={visualActiveIdx === 0 ? 2.4 : 2} />
            <span className="text-[10px] font-medium">Takvim & Bordro</span>
          </button>
          <button
            onClick={() => switchToTab('year')}
            className={`flex-1 flex flex-col items-center gap-0.5 py-2.5 transition-colors ${
              visualActiveIdx === 1 ? 'text-primary' : 'text-slate-400'
            }`}
          >
            <BarChart3 size={22} strokeWidth={visualActiveIdx === 1 ? 2.4 : 2} />
            <span className="text-[10px] font-medium">Yıllık Özet</span>
          </button>
          <button
            onClick={() => switchToTab('settings')}
            className={`flex-1 flex flex-col items-center gap-0.5 py-2.5 transition-colors ${
              visualActiveIdx === 2 ? 'text-primary' : 'text-slate-400'
            }`}
          >
            <SettingsIcon size={22} strokeWidth={visualActiveIdx === 2 ? 2.4 : 2} />
            <span className="text-[10px] font-medium">Ayarlar</span>
          </button>
        </div>
        </nav>
      </div>
    </div>
  );
}
