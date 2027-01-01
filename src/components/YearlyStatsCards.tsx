import { useEffect, useMemo, useState } from 'react';
import { Trophy, BarChart3, Clock, Layers, TrendingUp, ArrowRight } from 'lucide-react';
import type { PayrollResult } from '@/lib/payroll';
import type { Settings } from '@/lib/types';
import { taxProgress } from '@/lib/payroll';
import { MONTH_NAMES, fmtTL } from '@/lib/storage';

const SHORT_MONTHS = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];

interface Props {
  year: number;
  months: PayrollResult[];
  settings: Settings;
  privacyOn: boolean;
}

interface TaxTransitionItem {
  key: string;
  monthIndex: number;
  monthName: string;
  fromPct: number;
  toPct: number;
  threshold: number;
  cumulativeAfter: number;
}

const earnedNet = (r: PayrollResult) => r.netSalary + r.netDeductions;

export default function YearlyStatsCards({ year, months, settings, privacyOn }: Props) {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();
  const isFutureMonth = (m: number) =>
    year > currentYear || (year === currentYear && m > currentMonth);
  const hasFutureMonths = year > currentYear || (year === currentYear && currentMonth < 11);

  const isNetSalaryMode = settings.salaryType === 'hourly_net' || settings.salaryType === 'monthly_net';
  const mask = (n: number) => (privacyOn ? '••••••' : fmtTL(n));
  const fmtHours = (h: number) =>
    h.toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  const safeMonths = Array.isArray(months) && months.length === 12 ? months : [];

  const findDefaultMonth = () => {
    const now = new Date();
    if (year === now.getFullYear() && (safeMonths[now.getMonth()]?.totalGross ?? 0) > 0) {
      return now.getMonth();
    }
    for (let i = 11; i >= 0; i--) {
      if ((safeMonths[i]?.totalGross ?? 0) > 0) return i;
    }
    return null;
  };

  const [selectedMonth, setSelectedMonth] = useState<number | null>(findDefaultMonth);

  useEffect(() => {
    setSelectedMonth(findDefaultMonth());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [year]);

  const stats = useMemo(() => {
    const active = safeMonths
      .map((r, m) => ({ m, r }))
      .filter(({ r }) => r && r.totalGross > 0);

    let bestNet: { m: number; r: PayrollResult } | null = null;
    let bestOt: { m: number; r: PayrollResult } | null = null;
    let totalNet = 0;
    let totalGross = 0;
    let totalDeductions = 0;

    let weekdayHours = 0;
    let weekdayGross = 0;
    let holidayHours = 0;
    let holidayGross = 0;
    let nightHours = 0;
    let nightGross = 0;

    for (const item of active) {
      const { r } = item;
      const net = earnedNet(r);
      if (!bestNet || net > earnedNet(bestNet.r)) {
        bestNet = item;
      }
      if (r.overtimeHours > 0 && (!bestOt || r.overtimeHours > bestOt.r.overtimeHours)) {
        bestOt = item;
      }
      totalNet += Math.max(0, net);
      totalGross += Math.max(0, r.totalGross);
      totalDeductions += Math.max(0, r.totalDeductions - r.netDeductions);
    }

    for (const r of safeMonths) {
      weekdayHours += r.weekdayOvertimeHours ?? 0;
      weekdayGross += r.weekdayOvertimeGross ?? 0;
      holidayHours += r.holidayOvertimeHours ?? 0;
      holidayGross += r.holidayOvertimeGross ?? 0;
      nightHours += r.nightHours ?? 0;
      nightGross += r.nightGross ?? 0;
    }

    const avgNet = active.length > 0 ? totalNet / active.length : 0;
    const deductionPct =
      totalGross > 0 ? Math.min(100, Math.max(0, (totalDeductions / totalGross) * 100)) : 0;

    // Tax bracket transition timeline
    const thresholds = [
      { fromPct: 15, toPct: 20, limit: settings.bracket1 },
      { fromPct: 20, toPct: 27, limit: settings.bracket2 },
      { fromPct: 27, toPct: 35, limit: settings.bracket3 },
      { fromPct: 35, toPct: 40, limit: settings.bracket4 },
    ];

    const transitions: TaxTransitionItem[] = [];
    for (const { m, r } of active) {
      const startCum = Math.max(0, r.carried);
      const endCum = Math.max(startCum, r.carried + r.taxBase);
      for (const th of thresholds) {
        if (startCum <= th.limit && endCum > th.limit) {
          transitions.push({
            key: `${m}-${th.toPct}`,
            monthIndex: m,
            monthName: MONTH_NAMES[m],
            fromPct: th.fromPct,
            toPct: th.toPct,
            threshold: th.limit,
            cumulativeAfter: endCum,
          });
        }
      }
    }

    const firstActive = active[0] ?? null;
    const lastActive = active[active.length - 1] ?? null;
    const startRatePct = firstActive
      ? Math.round(taxProgress(Math.max(0, firstActive.r.carried), settings).rate * 100)
      : 15;
    const lastEndCum = lastActive ? Math.max(0, lastActive.r.carried + lastActive.r.taxBase) : 0;
    const lastBand = taxProgress(lastEndCum, settings);

    return {
      activeCount: active.length,
      bestNet,
      bestOt,
      avgNet,
      totalDeductions,
      deductionPct,
      weekdayHours,
      weekdayGross,
      holidayHours,
      holidayGross,
      nightHours,
      nightGross,
      totalExtraHours: weekdayHours + holidayHours + nightHours,
      totalExtraGross: weekdayGross + holidayGross + nightGross,
      transitions,
      firstActive,
      lastActive,
      startRatePct,
      lastEndCum,
      lastBand,
    };
  }, [safeMonths, settings]);

  const maxTrendVal = Math.max(
    ...safeMonths.map((r) => Math.max(earnedNet(r), r.overtimeGross)),
    1,
  );
  const selected = selectedMonth !== null ? safeMonths[selectedMonth] ?? null : null;
  const maxWorkHours = Math.max(stats.weekdayHours, stats.holidayHours, stats.nightHours, 1);

  return (
    <div className="px-4 pt-4 space-y-3">
      {/* 1. Özet Rekorlar Kartı */}
      <section className="card-signature rounded-2xl shadow-sm p-4 text-white">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-white/15 text-white flex items-center justify-center shrink-0">
              <Trophy size={15} />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs font-bold text-white truncate">Özet Rekorlar</h3>
              <p className="text-[10px] text-sky-100">{year} yılı öne çıkan performans özeti</p>
            </div>
          </div>
          {stats.activeCount > 0 && (
            <span className="num text-[10px] font-semibold text-sky-100 shrink-0">
              {stats.activeCount} ay aktif
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-xl bg-white/10 border border-white/20 p-3">
            <p className="text-[10px] font-medium text-sky-100">En Yüksek Net Maaş</p>
            <p className="text-sm font-bold text-white mt-1 truncate">
              {stats.bestNet ? MONTH_NAMES[stats.bestNet.m] : '—'}
            </p>
            <p className="num text-[11px] font-bold text-emerald-200 mt-0.5">
              {stats.bestNet ? `${mask(earnedNet(stats.bestNet.r))} TL` : 'Veri yok'}
            </p>
          </div>

          <div className="rounded-xl bg-white/10 border border-white/20 p-3">
            <p className="text-[10px] font-medium text-sky-100">En Çok Mesai Ayı</p>
            <p className="text-sm font-bold text-white mt-1 truncate">
              {stats.bestOt ? MONTH_NAMES[stats.bestOt.m] : '—'}
            </p>
            <p className="num text-[11px] font-bold text-sky-100 mt-0.5">
              {stats.bestOt
                ? `${fmtHours(stats.bestOt.r.overtimeHours)}s · ${mask(stats.bestOt.r.overtimeGross)} TL`
                : 'Mesai kaydı yok'}
            </p>
          </div>

          <div className="rounded-xl bg-white/10 border border-white/20 p-3">
            <p className="text-[10px] font-medium text-sky-100">Aylık Ortalama Net</p>
            <p className="num text-sm font-bold text-white mt-1">
              {stats.activeCount > 0 ? `${mask(stats.avgNet)} TL` : '—'}
            </p>
            <p className="text-[10px] text-sky-100 mt-0.5">
              {stats.activeCount > 0 ? `${stats.activeCount} aylık net ortalaması` : 'Henüz veri yok'}
            </p>
          </div>

          <div className="rounded-xl bg-white/10 border border-white/20 p-3">
            <p className="text-[10px] font-medium text-sky-100">Brütten Kesinti Oranı</p>
            <p className="num text-sm font-bold text-rose-200 mt-1">
              {stats.activeCount > 0 ? `%${stats.deductionPct.toFixed(1).replace('.', ',')}` : '%0,0'}
            </p>
            <p className="num text-[10px] text-sky-100 mt-0.5">
              {stats.activeCount > 0 ? `${mask(stats.totalDeductions)} TL kesinti` : 'Kesinti yok'}
            </p>
          </div>
        </div>
      </section>

      {/* 2. 12 Aylık Kazanç Trendi */}
      <section className="card-signature rounded-2xl shadow-sm p-4 text-white">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-white/15 text-white flex items-center justify-center shrink-0">
              <BarChart3 size={15} />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs font-bold text-white truncate">12 Aylık Kazanç Trendi</h3>
              <p className="text-[10px] text-sky-100">Ocak–Aralık net maaş ve fazla mesai geliri</p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-[10px] text-sky-100 shrink-0">
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-sm bg-white inline-block" />
              Net
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-sm bg-amber-300 inline-block" />
              Mesai
            </span>
            {hasFutureMonths && (
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-sm bg-white/30 border border-dashed border-white/80 inline-block" />
                Tahmini
              </span>
            )}
          </div>
        </div>

        <div className="relative pt-2 pb-1">
          {/* Background guide lines */}
          <div className="pointer-events-none absolute inset-x-0 top-3 bottom-7 flex flex-col justify-between">
            <div className="border-t border-dashed border-white/15" />
            <div className="border-t border-dashed border-white/15" />
            <div className="border-t border-white/20" />
          </div>

          <div className="relative grid grid-cols-12 gap-0.5">
            {safeMonths.map((r, m) => {
              const netVal = earnedNet(r);
              const hasNet = netVal > 0;
              const hasOt = r.overtimeGross > 0;
              const netH = hasNet ? Math.max(6, (netVal / maxTrendVal) * 100) : 0;
              const otH = hasOt ? Math.max(6, (r.overtimeGross / maxTrendVal) * 100) : 0;
              const isSelected = selectedMonth === m;
              const future = isFutureMonth(m);
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => setSelectedMonth((prev) => (prev === m ? null : m))}
                  className={`flex flex-col items-center rounded-lg py-1 px-0.5 transition active:scale-95 ${
                    isSelected ? 'bg-white/20 ring-1 ring-white/60' : 'hover:bg-white/10'
                  }`}
                  aria-label={`${MONTH_NAMES[m]} ${year} kazanç trendi`}
                >
                  <div className="h-28 w-full flex items-end justify-center gap-[2px] px-0.5">
                    <div
                      className={`w-1.5 rounded-t transition-all ${
                        hasNet
                          ? future
                            ? 'bg-white/30 border border-dashed border-white/75'
                            : 'bg-white'
                          : 'bg-white/20 h-[2px]'
                      }`}
                      style={hasNet ? { height: `${netH}%` } : undefined}
                    />
                    <div
                      className={`w-1.5 rounded-t transition-all ${
                        hasOt
                          ? future
                            ? 'bg-amber-300/35 border border-dashed border-amber-200/80'
                            : 'bg-amber-300'
                          : 'bg-white/20 h-[2px]'
                      }`}
                      style={hasOt ? { height: `${otH}%` } : undefined}
                    />
                  </div>
                  <span
                    className={`mt-1.5 text-[9px] font-medium ${
                      isSelected
                        ? 'text-white font-bold'
                        : future
                          ? 'text-sky-100/60'
                          : 'text-sky-100'
                    }`}
                  >
                    {SHORT_MONTHS[m]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {selected && selectedMonth !== null ? (
          <div className="mt-2.5 rounded-xl bg-white/10 border border-white/20 px-3 py-2.5">
            <div className="flex items-center justify-between mb-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-xs font-bold text-white">
                  {MONTH_NAMES[selectedMonth]} {year}
                </span>
                {isFutureMonth(selectedMonth) && (
                  <span className="rounded-md bg-white/15 border border-white/20 px-1.5 py-0.5 text-[9px] font-medium text-sky-100 leading-none">
                    Tahmini
                  </span>
                )}
              </div>
              <span className="num text-[10px] font-semibold text-amber-200">
                {fmtHours(selected.overtimeHours)} saat mesai
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="flex items-center justify-between bg-white/10 rounded-lg px-2.5 py-1.5 border border-white/20">
                <span className="text-sky-100">Net Maaş</span>
                <span className="num font-bold text-white">{mask(earnedNet(selected))} TL</span>
              </div>
              <div className="flex items-center justify-between bg-white/10 rounded-lg px-2.5 py-1.5 border border-white/20">
                <span className="text-sky-100">Fazla Mesai</span>
                <span className="num font-bold text-amber-200">{mask(selected.overtimeGross)} TL</span>
              </div>
            </div>
          </div>
        ) : (
          <p className="mt-2 text-center text-[10px] text-sky-100">
            {stats.activeCount > 0
              ? 'Aylık net ve mesai tutarlarını görmek için sütunlara dokunun.'
              : 'Bu yıl için henüz kazanç verisi girilmemiş.'}
          </p>
        )}
      </section>

      {/* 3. Çalışma & Mesai Dağılımı */}
      <section className="card-signature rounded-2xl shadow-sm p-4 text-white">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-white/15 text-white flex items-center justify-center shrink-0">
              <Clock size={15} />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs font-bold text-white truncate">Çalışma & Mesai Dağılımı</h3>
              <p className="text-[10px] text-sky-100">Yıllık toplam ek çalışma saatleri ve brüt getirileri</p>
            </div>
          </div>
          <span className="num text-[10px] font-bold text-white shrink-0">
            {fmtHours(stats.totalExtraHours)} saat
          </span>
        </div>

        <div className="space-y-3">
          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="font-medium text-white">Hafta İçi Mesai</span>
              <span className="num text-white font-semibold">
                {fmtHours(stats.weekdayHours)} saat ·{' '}
                <span className="text-sky-100">{mask(stats.weekdayGross)} TL</span>
              </span>
            </div>
            <div className="h-2 rounded-full bg-white/20 overflow-hidden">
              <div
                className="h-full rounded-full bg-white transition-all"
                style={{
                  width: `${stats.weekdayHours > 0 ? Math.max(4, (stats.weekdayHours / maxWorkHours) * 100) : 0}%`,
                }}
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="font-medium text-white">Pazar / Tatil Mesaisi</span>
              <span className="num text-white font-semibold">
                {fmtHours(stats.holidayHours)} saat ·{' '}
                <span className="text-amber-200">{mask(stats.holidayGross)} TL</span>
              </span>
            </div>
            <div className="h-2 rounded-full bg-white/20 overflow-hidden">
              <div
                className="h-full rounded-full bg-amber-300 transition-all"
                style={{
                  width: `${stats.holidayHours > 0 ? Math.max(4, (stats.holidayHours / maxWorkHours) * 100) : 0}%`,
                }}
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="font-medium text-white">Gece Vardiyası Farkı</span>
              <span className="num text-white font-semibold">
                {fmtHours(stats.nightHours)} saat ·{' '}
                <span className="text-sky-100">{mask(stats.nightGross)} TL</span>
              </span>
            </div>
            <div className="h-2 rounded-full bg-white/20 overflow-hidden">
              <div
                className="h-full rounded-full bg-sky-300 transition-all"
                style={{
                  width: `${stats.nightHours > 0 ? Math.max(4, (stats.nightHours / maxWorkHours) * 100) : 0}%`,
                }}
              />
            </div>
          </div>
        </div>

        <div className="mt-3 pt-2.5 border-t border-white/20 flex items-center justify-between text-xs">
          <span className="text-sky-100 font-medium">Toplam Mesai & Gece Kazancı (Brüt)</span>
          <span className="num font-bold text-white">{mask(stats.totalExtraGross)} TL</span>
        </div>
      </section>

      {/* 4. Vergi Dilimi Geçiş Geçmişi */}
      {!isNetSalaryMode && (
      <section className="card-signature rounded-2xl shadow-sm p-4 text-white">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-white/15 text-white flex items-center justify-center shrink-0">
              <Layers size={15} />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs font-bold text-white truncate">Vergi Dilimi Geçiş Geçmişi</h3>
              <p className="text-[10px] text-sky-100">Yıl içinde aşılan kümülatif gelir vergisi dilimleri</p>
            </div>
          </div>
          {stats.activeCount > 0 && (
            <span className="num text-[10px] font-bold text-white shrink-0">
              Son: %{(stats.lastBand.rate * 100).toFixed(0)}
            </span>
          )}
        </div>

        {stats.activeCount === 0 ? (
          <p className="text-xs text-sky-100 text-center py-3">
            {year} yılı için vergi dilimi geçmişi hesaplanacak veri henüz yok.
          </p>
        ) : (
          <div className="space-y-2">
            {/* Initial bracket row */}
            {stats.firstActive && (
              <div className="flex items-center justify-between gap-2 rounded-xl bg-white/10 border border-white/20 px-3 py-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-2 h-2 rounded-full bg-sky-300 shrink-0" />
                  <div className="min-w-0">
                    <p className="font-semibold text-white truncate">
                      {MONTH_NAMES[stats.firstActive.m]} · Başlangıç Dilimi
                    </p>
                    <p className="num text-[10px] text-sky-100">
                      Ay sonu matrah: {mask(stats.firstActive.r.carried + stats.firstActive.r.taxBase)} TL
                    </p>
                  </div>
                </div>
                <span className="num shrink-0 rounded-lg bg-white text-primary px-2 py-0.5 text-[11px] font-bold">
                  %{stats.startRatePct}
                </span>
              </div>
            )}

            {/* Bracket crossings */}
            {stats.transitions.length > 0 ? (
              stats.transitions.map((t) => (
                <div
                  key={t.key}
                  className="flex items-center justify-between gap-2 rounded-xl bg-white/10 border border-white/20 px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <TrendingUp size={13} className="text-rose-200 shrink-0" />
                    <div className="min-w-0">
                      <p className="font-semibold text-white truncate">
                        {t.monthName} · Üst Dilime Geçiş
                      </p>
                      <p className="num text-[10px] text-sky-100">
                        Kümülatif: {mask(t.cumulativeAfter)} TL (Sınır: {mask(t.threshold)} TL)
                      </p>
                    </div>
                  </div>
                  <span className="num shrink-0 inline-flex items-center gap-1 rounded-lg bg-white text-claret px-2 py-0.5 text-[11px] font-bold">
                    %{t.fromPct} <ArrowRight size={10} /> %{t.toPct}
                  </span>
                </div>
              ))
            ) : (
              <div className="rounded-xl bg-white/10 border border-white/20 px-3 py-2.5 text-[11px] text-sky-100">
                {year} yılında şu ana kadar üst vergi dilimine geçiş yaşanmadı.
                {stats.lastBand.nextRate !== null && (
                  <span className="block num text-white font-medium mt-0.5">
                    %{(stats.lastBand.nextRate * 100).toFixed(0)} dilimine kalan matrah:{' '}
                    {mask(stats.lastBand.remaining)} TL
                  </span>
                )}
              </div>
            )}
          </div>
        )}
      </section>
      )}
    </div>
  );
}
