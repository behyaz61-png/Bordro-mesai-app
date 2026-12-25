import { useMemo } from 'react';
import { TrendingDown, TrendingUp, Scale, Percent } from 'lucide-react';
import type { DayEntry, Settings } from '@/lib/types';
import { isDayEmpty } from '@/lib/types';
import type { PayrollResult } from '@/lib/payroll';
import { taxProgress } from '@/lib/payroll';
import { MONTH_NAMES, daysInMonth, fmtTL } from '@/lib/storage';

interface Props {
  year: number;
  months: PayrollResult[];
  entries: Record<string, DayEntry>;
  settings: Settings;
  onUpdateSettings: (patch: Partial<Settings>) => void;
  privacyOn: boolean;
}

export default function PurchasingPowerCard({
  year,
  months,
  entries,
  settings,
  onUpdateSettings,
  privacyOn,
}: Props) {
  const mask = (n: number) => (privacyOn ? '••••••' : fmtTL(n));

  const analysis = useMemo(() => {
    const startIdx = months[0]?.totalGross > 0 ? 0 : months.findIndex((r) => r.totalGross > 0);
    if (startIdx === -1) return null;

    let lastEntryMonth = -1;
    const prefix = `${year}-`;
    for (const key of Object.keys(entries)) {
      if (!key.startsWith(prefix)) continue;
      if (isDayEmpty(entries[key])) continue;
      const m = Number(key.slice(5, 7)) - 1;
      if (m >= 0 && m < 12 && months[m]?.totalGross > 0 && m > lastEntryMonth) {
        lastEntryMonth = m;
      }
    }

    const now = new Date();
    let compareIdx = -1;
    if (year === now.getFullYear()) {
      const candidate = lastEntryMonth !== -1 ? Math.max(now.getMonth(), lastEntryMonth) : now.getMonth();
      if (months[candidate]?.totalGross > 0) {
        compareIdx = candidate;
      }
    } else if (lastEntryMonth !== -1) {
      compareIdx = lastEntryMonth;
    }

    if (compareIdx === -1) {
      for (let i = 11; i >= 0; i--) {
        if (months[i]?.totalGross > 0) {
          compareIdx = i;
          break;
        }
      }
    }
    if (compareIdx === -1) compareIdx = startIdx;

    const calcHourly = (idx: number) => {
      const r = months[idx];
      const workedHours = Math.max(0, (daysInMonth(year, idx) - r.unpaidDays) * 7.5 + r.overtimeHours);
      const earnedNet = r.netSalary + r.netDeductions;
      const hourly = workedHours > 0 ? earnedNet / workedHours : 0;
      const bracketRate = taxProgress(r.carried + r.taxBase, settings).rate;
      return { r, workedHours, hourly, bracketRate };
    };

    const start = calcHourly(startIdx);
    const compare = calcHourly(compareIdx);

    const diffTL = compare.hourly - start.hourly;
    const diffPct = start.hourly > 0 ? (diffTL / start.hourly) * 100 : 0;

    return {
      startIdx,
      compareIdx,
      start,
      compare,
      diffTL,
      diffPct,
    };
  }, [year, months, entries, settings]);

  const inflationVal = settings.expectedInflationPct ?? 0;
  const hasInflation = inflationVal > 0 && analysis !== null && analysis.start.hourly > 0;

  const inflationStats = useMemo(() => {
    if (!hasInflation || !analysis) return null;
    const requiredHourly = analysis.start.hourly * (1 + inflationVal / 100);
    const realDiffTL = analysis.compare.hourly - requiredHourly;
    const realPct = requiredHourly > 0 ? (realDiffTL / requiredHourly) * 100 : 0;
    return {
      requiredHourly,
      realDiffTL,
      realPct,
      isRealGain: realDiffTL >= -0.005,
    };
  }, [hasInflation, analysis, inflationVal]);

  const handleInflationChange = (raw: string) => {
    if (raw.trim() === '') {
      onUpdateSettings({ expectedInflationPct: undefined });
      return;
    }
    const n = Number(raw.replace(',', '.'));
    onUpdateSettings({ expectedInflationPct: isNaN(n) || n < 0 ? 0 : n });
  };

  const fmtSignedTL = (val: number) => {
    if (privacyOn) return '••••••';
    const sign = val > 0.005 ? '+' : val < -0.005 ? '−' : '';
    return `${sign}${fmtTL(Math.abs(val))}`;
  };

  const fmtSignedPct = (val: number) => {
    const sign = val > 0.05 ? '+' : val < -0.05 ? '−' : '';
    return `%${sign}${Math.abs(val).toFixed(1).replace('.', ',')}`;
  };

  return (
    <div className="px-4 pt-5">
      <section className="bg-card rounded-2xl shadow-sm border-l-4 border-claret overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-claret-light text-claret flex items-center justify-center shrink-0">
              <Scale size={16} />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs font-bold text-claret truncate">Alım Gücü ve Vergi Erimesi Analizi</h3>
              <p className="text-[10px] text-slate-400 mt-0.5 truncate">
                Yıl başı ve güncel net saatlik kazanç karşılaştırması
              </p>
            </div>
          </div>
          {analysis && analysis.compare.bracketRate > analysis.start.bracketRate && (
            <span className="num shrink-0 rounded-lg bg-claret-light px-2 py-1 text-[10px] font-bold text-claret">
              %{(analysis.start.bracketRate * 100).toFixed(0)} → %{(analysis.compare.bracketRate * 100).toFixed(0)}
            </span>
          )}
        </div>

        {!analysis ? (
          <div className="px-4 py-4">
            <p className="text-[11px] text-slate-400 text-center">
              Saatlik net kazanç kıyaslaması için Ayarlar sekmesinden brüt saat ücretinizi girin.
            </p>
          </div>
        ) : (
          <div className="px-4 py-4 space-y-3.5">
            {/* 1. Saatlik Net Kazanç Kıyaslaması */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl bg-slate-50 border border-slate-100 px-3 py-2.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    {MONTH_NAMES[analysis.startIdx]} {year}
                  </span>
                  <span className="num text-[10px] font-semibold text-primary">
                    %{(analysis.start.bracketRate * 100).toFixed(0)}
                  </span>
                </div>
                <p className="num text-base font-bold text-slate-900 mt-1">
                  {mask(analysis.start.hourly)} <span className="text-[11px] font-medium text-slate-500">TL/saat</span>
                </p>
                <p className="num text-[10px] text-slate-400 mt-0.5">
                  {analysis.start.workedHours.toFixed(1)} saat çalışma
                </p>
              </div>

              <div className="rounded-xl bg-primary-light/50 border border-primary/20 px-3 py-2.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-primary">
                    {MONTH_NAMES[analysis.compareIdx]} {year}
                  </span>
                  <span className="num text-[10px] font-semibold text-claret">
                    %{(analysis.compare.bracketRate * 100).toFixed(0)}
                  </span>
                </div>
                <p className="num text-base font-bold text-slate-900 mt-1">
                  {mask(analysis.compare.hourly)} <span className="text-[11px] font-medium text-slate-500">TL/saat</span>
                </p>
                <p className="num text-[10px] text-slate-500 mt-0.5">
                  {analysis.compare.workedHours.toFixed(1)} saat çalışma
                </p>
              </div>
            </div>

            {/* 2. Vergi Dilimi Erimesi Gösterimi */}
            <div
              className={`rounded-xl border px-3.5 py-3 flex items-center justify-between gap-3 ${
                analysis.diffTL < -0.005
                  ? 'bg-red-50/80 border-red-200'
                  : analysis.diffTL > 0.005
                    ? 'bg-emerald-50/80 border-emerald-200'
                    : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                    analysis.diffTL < -0.005
                      ? 'bg-red-100 text-loss'
                      : analysis.diffTL > 0.005
                        ? 'bg-emerald-100 text-gain'
                        : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {analysis.diffTL < -0.005 ? <TrendingDown size={16} /> : <TrendingUp size={16} />}
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-slate-800">
                    {analysis.diffTL < -0.005
                      ? 'Saatlik Net Kazanç Erimesi'
                      : analysis.diffTL > 0.005
                        ? 'Saatlik Net Kazanç Değişimi'
                        : 'Saatlik Net Kazanç Sabit'}
                  </p>
                  <p className="text-[10px] text-slate-500 mt-0.5">
                    {MONTH_NAMES[analysis.startIdx]} ayına kıyasla fark
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <p
                  className={`num text-sm font-bold ${
                    analysis.diffTL < -0.005
                      ? 'text-loss'
                      : analysis.diffTL > 0.005
                        ? 'text-gain'
                        : 'text-slate-700'
                  }`}
                >
                  {fmtSignedTL(analysis.diffTL)} <span className="text-[10px] font-semibold">TL/saat</span>
                </p>
                <span
                  className={`num inline-block rounded-md px-1.5 py-0.5 text-[10px] font-bold mt-0.5 ${
                    analysis.diffTL < -0.005
                      ? 'bg-red-100 text-loss'
                      : analysis.diffTL > 0.005
                        ? 'bg-emerald-100 text-gain'
                        : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {fmtSignedPct(analysis.diffPct)}
                </span>
              </div>
            </div>

            {/* 3. İsteğe Bağlı Enflasyon Karşılaştırması */}
            <div className="border-t border-slate-100 pt-3 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <label className="text-xs font-medium text-slate-600 flex items-center gap-1.5">
                  <Percent size={12} className="text-primary shrink-0" />
                  <span>Yıllık Beklenen Enflasyon (İsteğe Bağlı)</span>
                </label>
                <div className="relative w-24 shrink-0">
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.1"
                    value={settings.expectedInflationPct ?? ''}
                    onChange={(e) => handleInflationChange(e.target.value)}
                    placeholder="Örn: 35"
                    className="num w-full border border-slate-200 rounded-xl pl-2.5 pr-6 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">%</span>
                </div>
              </div>

              {inflationStats && (
                <div
                  className={`rounded-xl px-3 py-2.5 border ${
                    inflationStats.isRealGain
                      ? 'bg-emerald-50 border-emerald-200'
                      : 'bg-amber-50 border-amber-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-800">
                      Reel Alım Gücü Durumu
                    </span>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-bold text-white ${
                        inflationStats.isRealGain ? 'bg-gain' : 'bg-loss'
                      }`}
                    >
                      {inflationStats.isRealGain ? 'Reel Kazanç' : 'Reel Kayıp'}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-2 mt-1.5">
                    <p
                      className={`num text-base font-bold ${
                        inflationStats.isRealGain ? 'text-gain' : 'text-loss'
                      }`}
                    >
                      {fmtSignedPct(inflationStats.realPct)}
                    </p>
                    <p
                      className={`num text-xs font-semibold ${
                        inflationStats.isRealGain ? 'text-gain' : 'text-loss'
                      }`}
                    >
                      {fmtSignedTL(inflationStats.realDiffTL)} TL/saat
                    </p>
                  </div>
                  <p className="text-[10px] text-slate-500 mt-1">
                    %{inflationVal.toLocaleString('tr-TR', { maximumFractionDigits: 1 })} enflasyona karşı başa baş net ücret:{' '}
                    <strong className="num text-slate-700">{mask(inflationStats.requiredHourly)} TL/saat</strong>
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
