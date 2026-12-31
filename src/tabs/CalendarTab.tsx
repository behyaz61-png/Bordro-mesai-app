import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Wallet, TrendingDown, CalendarDays, Printer, Palmtree, Eye, EyeOff, AlertTriangle, Zap, Share2 } from 'lucide-react';
import type { AppData, DayEntry, DayStatus } from '@/lib/types';
import { emptyDayEntry, isDayEmpty } from '@/lib/types';
import { MONTH_NAMES, dayKey, daysInMonth, fmtTL, getEntry } from '@/lib/storage';
import { computePayroll, annualLeaveUsed, taxProgress, getNextBracketWarning, computeOneHourOvertimeNet, monthKey } from '@/lib/payroll';
import DaySheet from '@/components/DaySheet';
import PayslipView from '@/components/PayslipView';
import PrintView from '@/components/PrintView';
import TargetNetCalculator from '@/components/TargetNetCalculator';
import FixedExpensesCard from '@/components/FixedExpensesCard';
import SharePayslipModal from '@/components/SharePayslipModal';
import MonthlyBenefitsCard from '@/components/MonthlyBenefitsCard';

interface Props {
  data: AppData;
  setData: (d: AppData) => void;
  year: number;
  month: number;
  onDateChange: (year: number, month: number) => void;
  privacyOn: boolean;
  onTogglePrivacy: () => void;
}

const STATUS_OPTIONS: { value: DayStatus; label: string }[] = [
  { value: 'normal', label: 'Normal Çalışma' },
  { value: 'annual', label: 'Yıllık İzin' },
  { value: 'sick', label: 'Raporlu' },
  { value: 'unpaid', label: 'Ücretsiz İzin' },
];

export default function CalendarTab({ data, setData, year, month, onDateChange, privacyOn, onTogglePrivacy }: Props) {
  const now = new Date();
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const mask = (n: number) => (privacyOn ? '••••••' : fmtTL(n));
  const isNetSalaryMode =
    data.settings.salaryType === 'hourly_net' || data.settings.salaryType === 'monthly_net';

  const result = useMemo(() => computePayroll(year, month, data.entries, data.settings), [year, month, data]);
  const leaveUsed = useMemo(() => annualLeaveUsed(year, data.entries), [year, data]);
  const leaveLeft = Math.max(0, data.settings.annualLeaveEntitlement - leaveUsed);
  const taxBand = taxProgress(result.carried + result.taxBase, data.settings);
  const bracketWarning = useMemo(
    () => getNextBracketWarning(year, month, result, data.settings),
    [year, month, result, data.settings],
  );
  const oneHourNet = useMemo(
    () => computeOneHourOvertimeNet(year, month, result, data.settings),
    [year, month, result, data.settings],
  );
  const fmtHours = (h: number) => h.toLocaleString('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: 1 });

  const printPayslip = () => {
    document.body.classList.add('printing');
    window.print();
    setTimeout(() => document.body.classList.remove('printing'), 300);
  };

  const monthDays = useMemo(() => {
    const dim = daysInMonth(year, month);
    const firstDow = (new Date(year, month, 1).getDay() + 6) % 7; // Monday=0
    return { dim, firstDow };
  }, [year, month]);

  const changeMonth = (dir: number) => {
    const nextDate = new Date(year, month + dir, 1);
    onDateChange(nextDate.getFullYear(), nextDate.getMonth());
  };

  const saveDay = (day: number, entry: DayEntry) => {
    const key = dayKey(year, month, day);
    const next = { ...data.entries };
    if (isDayEmpty(entry)) delete next[key];
    else next[key] = entry;
    setData({ ...data, entries: next });
    setSelectedDay(null);
  };

  const clearDay = (day: number) => {
    const key = dayKey(year, month, day);
    const next = { ...data.entries };
    delete next[key];
    setData({ ...data, entries: next });
    setSelectedDay(null);
  };

  const selected = selectedDay !== null ? getEntry(data, dayKey(year, month, selectedDay)) : null;

  const monthHasData =
    result.totalGross > 0 || result.netDeductions > 0 || result.unpaidDays > 0 || result.sickDays > 0;

  return (
    <div className="pb-2">
      {/* Sticky summary header */}
      <div className="sticky top-0 z-20 bg-surface/95 backdrop-blur border-b border-slate-200 px-4 pb-3 safe-top-pad">
        <div className="flex items-center justify-between mb-2">
          <button
            onClick={() => changeMonth(-1)}
            className="p-2 rounded-xl hover:bg-slate-100 active:scale-95 transition"
            aria-label="Önceki ay"
          >
            <ChevronLeft size={20} className="text-slate-600" />
          </button>
          <div className="text-center">
            <p className="text-sm font-semibold text-slate-900">{MONTH_NAMES[month]} {year}</p>
            <p className="text-xs text-slate-400">{monthDays.dim} gün</p>
          </div>
          <button
            onClick={() => changeMonth(1)}
            className="p-2 rounded-xl hover:bg-slate-100 active:scale-95 transition"
            aria-label="Sonraki ay"
          >
            <ChevronRight size={20} className="text-slate-600" />
          </button>
        </div>
        <div
          className="rounded-2xl px-4 py-4 text-white shadow-lg border-b-4 border-claret overflow-hidden"
          style={{ background: 'linear-gradient(135deg, #0077C8 0%, #0068AD 54%, #8A1538 100%)' }}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-wide text-sky-100 font-medium">Ele Geçecek Net Maaş</p>
              <p className="num text-3xl font-bold mt-1">
                {mask(result.netSalary)} <span className="text-base font-medium">TL</span>
              </p>
            </div>
            <div className="flex flex-col items-end gap-2 shrink-0">
              <button
                onClick={onTogglePrivacy}
                className="rounded-full border border-white/25 bg-white/10 p-1.5 text-white/90 transition active:scale-95"
                aria-label={privacyOn ? 'Tutarları göster' : 'Tutarları gizle'}
              >
                {privacyOn ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
              <span className="rounded-full border border-white/25 bg-white/10 px-2 py-1 text-[10px] font-medium text-white/90">DİJİTAL BORDRO</span>
            </div>
          </div>
          <div className="flex items-center justify-between mt-3 text-xs">
            <div className="flex items-center gap-1.5">
              <Wallet size={13} className="text-emerald-300" />
              <span className="text-slate-200">Brüt:</span>
              <span className="num font-semibold">{mask(result.totalGross)} TL</span>
            </div>
            <div className="flex items-center gap-1.5">
              <TrendingDown size={13} className="text-red-200" />
              <span className="text-slate-200">Kesinti:</span>
              <span className="num font-semibold">{mask(result.totalDeductions)} TL</span>
            </div>
          </div>
          {!isNetSalaryMode && (
            <div className="mt-3 border-t border-white/20 pt-2.5">
              <div className="flex items-center justify-between gap-2 text-[10px] text-sky-50 mb-1.5">
                <span>%{(taxBand.rate * 100).toFixed(0)} Dilim</span>
                {taxBand.nextRate === null ? (
                  <span>Üst dilim seviyesi</span>
                ) : (
                  <span>%{(taxBand.nextRate * 100).toFixed(0)} dilimine kalan: <strong className="num">{fmtTL(taxBand.remaining)} TL</strong></span>
                )}
              </div>
              <div className="h-1.5 rounded-full bg-white/25 overflow-hidden">
                <div className="h-full rounded-full bg-white shadow-sm transition-all" style={{ width: `${taxBand.percent}%` }} />
              </div>
              {bracketWarning.remainingHours !== null && bracketWarning.remainingHours <= 180 && bracketWarning.nextRate !== null ? (
                <div className="mt-2.5 flex items-start gap-2 rounded-xl bg-amber-400/20 border border-amber-300/40 px-2.5 py-2 text-[11px] leading-snug text-amber-50">
                  <AlertTriangle size={14} className="text-amber-200 shrink-0 mt-0.5" />
                  <span>
                    Dikkat: Bu ay <strong className="num">{fmtHours(bracketWarning.totalMonthHours!)}</strong> saatten fazla mesai yaparsanız bir üst vergi dilimine (<strong className="num">%{(bracketWarning.nextRate * 100).toFixed(0)}</strong>) geçeceksiniz.
                    {result.overtimeHours > 0 && (
                      <span className="text-amber-200/90"> (Kalan: <span className="num">{fmtHours(bracketWarning.remainingHours)}</span> saat)</span>
                    )}
                  </span>
                </div>
              ) : bracketWarning.crossedByCurrentEntries ? (
                <div className="mt-2.5 flex items-start gap-2 rounded-xl bg-amber-400/20 border border-amber-300/40 px-2.5 py-2 text-[11px] leading-snug text-amber-50">
                  <AlertTriangle size={14} className="text-amber-200 shrink-0 mt-0.5" />
                  <span>
                    Dikkat: Bu ay girdiğiniz fazla mesai veya ek ödemeler sizi bir üst vergi dilimine (<strong className="num">%{(bracketWarning.currentRate * 100).toFixed(0)}</strong>) taşıdı.
                  </span>
                </div>
              ) : null}
            </div>
          )}
        </div>
      </div>

      {/* Live 1-hour overtime net yield & annual leave bar */}
      <div className="px-4 pt-3 space-y-2">
        {oneHourNet.rate > 0 && (
          <div className="card-signature flex items-start gap-2.5 rounded-2xl px-3.5 py-3 shadow-sm text-white">
            <div className="w-7 h-7 rounded-lg bg-white/15 text-white flex items-center justify-center shrink-0 mt-0.5">
              <Zap size={14} />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] leading-snug text-white font-medium">
                Mevcut <strong className="num text-white font-bold">%{(oneHourNet.taxRate * 100).toFixed(0)}</strong> vergi diliminizde{' '}
                <strong>1 saat</strong> fazla mesai cebinize net{' '}
                <strong className="num text-emerald-200 font-bold">{mask(oneHourNet.weekdayNet)} TL</strong> bırakıyor.
              </p>
              <p className="num text-[10px] text-sky-100 mt-0.5">
                Hafta içi ({oneHourNet.weekdayMultiplier}x): {mask(oneHourNet.weekdayNet)} TL · Pazar/Tatil ({oneHourNet.holidayMultiplier}x): {mask(oneHourNet.holidayNet)} TL
              </p>
            </div>
          </div>
        )}
        <div className="card-signature flex items-center justify-between rounded-2xl px-3.5 py-3 shadow-sm text-white">
          <div className="flex items-center gap-2">
            <Palmtree size={16} className="text-amber-300" />
            <span className="text-xs font-medium text-white">Kalan Yıllık İzin:</span>
            <span className="num text-xs font-bold text-white">{leaveLeft} Gün</span>
          </div>
          <span className="num text-[11px] text-sky-100">Kullanılan: {leaveUsed} Gün</span>
        </div>
      </div>

      {/* Calendar grid */}
      <div className="px-4 pt-4">
        <div className="card-signature rounded-2xl shadow-sm p-3 text-white">
          <div className="grid grid-cols-7 mb-1">
            {['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'].map((d, i) => (
              <div key={d} className={`text-center text-[11px] font-medium py-1 ${i >= 5 ? 'text-rose-200' : 'text-sky-100'}`}>
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: monthDays.firstDow }).map((_, i) => (
              <div key={`e${i}`} />
            ))}
            {Array.from({ length: monthDays.dim }).map((_, i) => {
              const day = i + 1;
              const dow = (monthDays.firstDow + i) % 7;
              const entry = getEntry(data, dayKey(year, month, day));
              const hasData = !isDayEmpty(entry);
              const isToday = day === now.getDate() && month === now.getMonth() && year === now.getFullYear();
              const isWeekend = dow >= 5;
              return (
                <button
                  key={day}
                  onClick={() => setSelectedDay(day)}
                  className={`relative flex flex-col items-center rounded-xl py-1.5 transition active:scale-95 ${
                    selectedDay === day ? 'bg-white/25 ring-1 ring-white' : hasData ? 'bg-white/10' : 'hover:bg-white/10'
                  }`}
                >
                  <span
                    className={`num text-sm ${
                      isToday
                        ? 'rounded-md bg-white px-1.5 text-primary font-bold shadow-xs'
                        : isWeekend
                          ? 'text-rose-200'
                          : 'text-white'
                    }`}
                  >
                    {day}
                  </span>
                  <span className="flex max-w-full flex-wrap items-center justify-center gap-0.5 mt-0.5 min-h-[13px]">
                    {entry.overtime && entry.overtime.hours > 0 && (
                      <span className="rounded bg-primary px-1 text-[8px] leading-[13px] font-bold text-white">+{entry.overtime.hours}s</span>
                    )}
                    {entry.nightHours > 0 && (
                      <span className="rounded bg-claret px-1 text-[8px] leading-[13px] font-bold text-white">
                        {entry.nightHours !== 7.5 ? `Gece ${fmtHours(entry.nightHours)}s` : 'Gece'}
                      </span>
                    )}
                    {entry.status === 'annual' && <span className="rounded bg-accent px-1 text-[8px] leading-[13px] font-bold text-white">İzin</span>}
                    {entry.status === 'sick' && (
                      <span
                        className={`rounded px-1 text-[8px] leading-[13px] font-bold text-white ${
                          data.settings.deductSickLeave !== false ? 'bg-loss' : 'bg-accent'
                        }`}
                      >
                        Rapor
                      </span>
                    )}
                    {entry.status === 'unpaid' && <span className="rounded bg-loss px-1 text-[8px] leading-[13px] font-bold text-white">Ücretsiz</span>}
                    {entry.extras.length > 0 && <span className="rounded bg-gain px-1 text-[8px] leading-[13px] font-bold text-white">Ek</span>}
                    {entry.deductions.length > 0 && <span className="rounded bg-slate-500 px-1 text-[8px] leading-[13px] font-bold text-white">Kes.</span>}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-3 mt-3 pt-3 border-t border-white/20 text-[10px] text-sky-100">
            <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-sky-300" />Fazla mesai</span>
            <span className="flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-accent" />
              {data.settings.deductSickLeave !== false ? 'Yıllık izin' : 'İzin / Rapor'}
            </span>
            <span className="flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-loss" />
              {data.settings.deductSickLeave !== false ? 'Kesinti / Ücretsiz / Rapor' : 'Kesinti / Ücretsiz'}
            </span>
            <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-emerald-300" />Ek ödeme</span>
          </div>
        </div>
        {!monthHasData && (
          <div className="flex items-center justify-center gap-2 text-xs text-slate-400 mt-4">
            <CalendarDays size={14} />
            <span>Girdi görmek için bir güne dokunun</span>
          </div>
        )}
      </div>

      {/* Payslip */}
      <div className="px-4 pt-5">
        <h2 className="text-sm font-semibold text-slate-900 mb-2">Bordro Dökümü</h2>
        <MonthlyBenefitsCard
          monthLabel={`${MONTH_NAMES[month]} ${year}`}
          inKindItems={data.settings.monthlyInKindBenefits?.[monthKey(year, month)] ?? []}
          cashItems={data.settings.monthlyCashBenefits?.[monthKey(year, month)] ?? []}
          onChangeInKind={(next) => {
            const k = monthKey(year, month);
            setData({
              ...data,
              settings: {
                ...data.settings,
                monthlyInKindBenefits: {
                  ...(data.settings.monthlyInKindBenefits ?? {}),
                  [k]: next,
                },
              },
            });
          }}
          onChangeCash={(next) => {
            const k = monthKey(year, month);
            setData({
              ...data,
              settings: {
                ...data.settings,
                monthlyCashBenefits: {
                  ...(data.settings.monthlyCashBenefits ?? {}),
                  [k]: next,
                },
              },
            });
          }}
          result={result}
          privacyOn={privacyOn}
        />
        <PayslipView result={result} />
        <TargetNetCalculator
          year={year}
          month={month}
          settings={data.settings}
          result={result}
        />
        <FixedExpensesCard
          expenses={data.settings.fixedExpenses ?? []}
          onChange={(fixedExpenses) =>
            setData({ ...data, settings: { ...data.settings, fixedExpenses } })
          }
          netSalary={result.netSalary}
          privacyOn={privacyOn}
        />
        <button
          onClick={printPayslip}
          className="w-full mt-3 flex items-center justify-center gap-2 bg-primary text-white rounded-xl py-3 text-sm font-semibold active:scale-[0.98] transition shadow-sm"
        >
          <Printer size={16} /> Bordroyu PDF / Resim Olarak İndir
        </button>
        <button
          onClick={() => setShareOpen(true)}
          className="w-full mt-2.5 flex items-center justify-center gap-2 bg-claret text-white rounded-xl py-3 text-sm font-semibold active:scale-[0.98] transition shadow-sm"
        >
          <Share2 size={16} /> Bordro Özetini Paylaş / Kaydet
        </button>
      </div>

      {/* Hidden print sheet */}
      <div className="print-only">
        <PrintView result={result} monthLabel={`${MONTH_NAMES[month]} ${year}`} />
      </div>

      {/* Share payslip summary modal */}
      {shareOpen && (
        <SharePayslipModal
          year={year}
          month={month}
          monthLabel={`${MONTH_NAMES[month]} ${year}`}
          result={result}
          privacyOn={privacyOn}
          onClose={() => setShareOpen(false)}
        />
      )}

      {/* Bottom sheet */}
      {selectedDay !== null && (
        <DaySheet
          day={selectedDay}
          monthLabel={`${selectedDay} ${MONTH_NAMES[month]} ${year}`}
          initial={selected ?? emptyDayEntry()}
          statusOptions={STATUS_OPTIONS}
          settings={data.settings}
          onSave={(e) => saveDay(selectedDay, e)}
          onClear={() => clearDay(selectedDay)}
          onClose={() => setSelectedDay(null)}
        />
      )}
    </div>
  );
}
