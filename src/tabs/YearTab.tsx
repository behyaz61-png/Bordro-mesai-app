import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Wallet, Clock, MoonStar, Landmark, PiggyBank, Banknote, Eye, EyeOff } from 'lucide-react';
import type { AppData, Settings } from '@/lib/types';
import { MONTH_NAMES, fmtTL } from '@/lib/storage';
import { computePayroll, taxProgress } from '@/lib/payroll';
import SeveranceCalculatorCard from '@/components/SeveranceCalculatorCard';
import YearlyCharts from '@/components/YearlyCharts';
import YearlyStatsCards from '@/components/YearlyStatsCards';
import PurchasingPowerCard from '@/components/PurchasingPowerCard';
import TisCalculatorCard from '@/components/TisCalculatorCard';

interface Props {
  data: AppData;
  setData: (d: AppData) => void;
  refYear: number;
  refMonth: number;
  privacyOn: boolean;
  onTogglePrivacy: () => void;
}

export default function YearTab({ data, setData, refYear, refMonth, privacyOn, onTogglePrivacy }: Props) {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();
  const [year, setYear] = useState(currentYear);
  const s = data.settings;
  const isNetSalaryMode = s.salaryType === 'hourly_net' || s.salaryType === 'monthly_net';
  const mask = (n: number) => (privacyOn ? '••••••' : fmtTL(n));
  const isFutureMonth = (m: number) =>
    year > currentYear || (year === currentYear && m > currentMonth);
  const hasFutureMonths = year > currentYear || (year === currentYear && currentMonth < 11);

  const updateSettings = (patch: Partial<Settings>) => {
    setData({ ...data, settings: { ...s, ...patch } });
  };

  const currentTaxRate = useMemo(() => {
    const activePayroll = computePayroll(refYear, refMonth, data.entries, s);
    return taxProgress(activePayroll.carried + activePayroll.taxBase, s).rate;
  }, [refYear, refMonth, data.entries, s]);

  const months = useMemo(
    () => Array.from({ length: 12 }, (_, m) => computePayroll(year, m, data.entries, s)),
    [year, data, s],
  );

  const totals = useMemo(() => {
    let net = 0, gross = 0, otHours = 0, otGross = 0, nightHours = 0, incomeTax = 0, sgk = 0, exemption = 0;
    let realizedNet = 0, realizedGross = 0;
    months.forEach((r, m) => {
      const mNet = r.netSalary + r.netDeductions;
      net += mNet;
      gross += r.totalGross;
      otHours += r.overtimeHours;
      otGross += r.overtimeGross;
      nightHours += r.nightHours;
      incomeTax += r.incomeTax - r.taxExemption;
      sgk += r.sgk + r.unemployment;
      exemption += r.taxExemption;
      if (year < currentYear || (year === currentYear && m <= currentMonth)) {
        realizedNet += mNet;
        realizedGross += r.totalGross;
      }
    });
    return { net, gross, realizedNet, realizedGross, otHours, otGross, nightHours, incomeTax, sgk, exemption };
  }, [months, year, currentYear, currentMonth]);

  const maxNet = Math.max(...months.map((r) => r.netSalary + r.netDeductions), 1);
  const maxOt = Math.max(...months.map((r) => r.overtimeHours), 1);
  const hasAnyData = totals.gross > 0;

  const changeYear = (dir: number) => setYear(year + dir);

  return (
    <div className="pb-2">
      <div
        className="sticky top-0 z-20 rounded-b-3xl px-4 pb-4 safe-top-pad text-white shadow-lg border-b-4 border-claret overflow-hidden"
        style={{ background: 'linear-gradient(135deg, #0077C8 0%, #0068AD 54%, #8A1538 100%)' }}
      >
        <div className="flex items-center justify-between mb-2">
          <button onClick={() => changeYear(-1)} className="p-2 rounded-xl hover:bg-white/15 active:scale-95 transition text-white" aria-label="Önceki yıl">
            <ChevronLeft size={20} className="text-white" />
          </button>
          <p className="text-sm font-semibold text-white">{year} Yıllık Özet</p>
          <div className="flex items-center gap-1">
            <button
              onClick={onTogglePrivacy}
              className="p-2 rounded-xl hover:bg-white/15 active:scale-95 transition text-white"
              aria-label={privacyOn ? 'Tutarları göster' : 'Tutarları gizle'}
            >
              {privacyOn ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
            <button onClick={() => changeYear(1)} className="p-2 rounded-xl hover:bg-white/15 active:scale-95 transition text-white" aria-label="Sonraki yıl">
              <ChevronRight size={20} className="text-white" />
            </button>
          </div>
        </div>

        <div className="border-t border-white/20 pt-3">
          <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-sky-100 font-medium">
            <Banknote size={13} /> Yıl Boyunca Toplam Net Kazanç
          </div>
          <p className="num text-2xl font-bold mt-1 text-white">{mask(totals.realizedNet)} TL</p>
          <div className="flex items-center gap-1.5 mt-2 text-[11px] text-sky-100">
            <Wallet size={12} className="text-emerald-300" />
            Toplam Brüt: <span className="num font-semibold text-white">{mask(totals.realizedGross)} TL</span>
          </div>
          {hasFutureMonths && (
            <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl bg-white/10 border border-white/20 px-3 py-1.5 text-[11px] text-sky-100">
              <span>Yıl Sonu Tahmini (12 Ay):</span>
              <span className="num font-semibold text-white">{mask(totals.net)} TL</span>
            </div>
          )}
        </div>
      </div>

      <div className="px-4 pt-3 grid grid-cols-2 gap-3">

        <div className="card-signature rounded-2xl px-4 py-3.5 shadow-sm text-white">
          <div className="flex items-center gap-1.5 text-[10px] text-sky-100 uppercase tracking-wide">
            <Clock size={12} className="text-sky-200" /> Fazla Mesai
          </div>
          <p className="num text-lg font-bold text-white mt-1">{totals.otHours.toFixed(1)} saat</p>
          <p className="num text-[11px] text-emerald-200 font-semibold">{fmtTL(totals.otGross)} TL</p>
        </div>

        <div className="card-signature rounded-2xl px-4 py-3.5 shadow-sm text-white">
          <div className="flex items-center gap-1.5 text-[10px] text-sky-100 uppercase tracking-wide">
            <MoonStar size={12} className="text-sky-200" /> Gece Vardiyası
          </div>
          <p className="num text-lg font-bold text-white mt-1">{totals.nightHours.toFixed(1)} saat</p>
        </div>

        <div className="card-signature rounded-2xl px-4 py-3.5 shadow-sm text-white">
          <div className="flex items-center gap-1.5 text-[10px] text-sky-100 uppercase tracking-wide">
            <Landmark size={12} className="text-rose-200" /> Gelir Vergisi (Net)
          </div>
          <p className="num text-base font-bold text-white mt-1">{fmtTL(Math.max(0, totals.incomeTax))} TL</p>
          <p className="text-[10px] text-sky-100">İstisna: {fmtTL(totals.exemption)} TL</p>
        </div>

        <div className="card-signature rounded-2xl px-4 py-3.5 shadow-sm text-white">
          <div className="flex items-center gap-1.5 text-[10px] text-sky-100 uppercase tracking-wide">
            <PiggyBank size={12} className="text-rose-200" /> SGK Kesintisi
          </div>
          <p className="num text-base font-bold text-white mt-1">{fmtTL(totals.sgk)} TL</p>
        </div>
      </div>

      <YearlyStatsCards
        year={year}
        months={months}
        settings={s}
        privacyOn={privacyOn}
      />

      <YearlyCharts year={year} months={months} privacyOn={privacyOn} showBarChart={false} />

      {!isNetSalaryMode && (
        <PurchasingPowerCard
          year={year}
          months={months}
          entries={data.entries}
          settings={s}
          onUpdateSettings={updateSettings}
          privacyOn={privacyOn}
        />
      )}

      {/* Monthly table */}
      <div className="px-4 pt-5">
        <h2 className="text-sm font-semibold text-slate-900 mb-2">Aylık Dağılım</h2>
        <div className="card-signature rounded-2xl shadow-sm overflow-hidden text-white">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-white/10 text-sky-100">
                <th className="text-left font-medium px-3 py-2">Ay</th>
                <th className="text-right font-medium px-3 py-2">Net (TL)</th>
                <th className="text-right font-medium px-3 py-2">FM (saat)</th>
                <th className="text-right font-medium px-3 py-2 w-24">Dağılım</th>
              </tr>
            </thead>
            <tbody>
              {months.map((r, m) => {
                const hasData = r.totalGross > 0;
                const earnedNet = r.netSalary + r.netDeductions;
                const future = isFutureMonth(m);
                return (
                  <tr key={m} className={`border-t border-white/20 ${future ? 'opacity-65' : ''}`}>
                    <td className="px-3 py-2 text-white font-medium">
                      <div className="flex items-center gap-1.5">
                        <span>{MONTH_NAMES[m]}</span>
                        {future && (
                          <span className="rounded-md bg-white/15 border border-white/20 px-1.5 py-0.5 text-[9px] font-medium text-sky-100 leading-none">
                            Tahmini
                          </span>
                        )}
                      </div>
                    </td>
                    <td className={`num px-3 py-2 text-right font-semibold ${hasData ? (future ? 'text-emerald-200/80' : 'text-emerald-200') : 'text-white/40'}`}>
                      {hasData ? mask(earnedNet) : '—'}
                    </td>
                    <td className={`num px-3 py-2 text-right ${hasData ? (future ? 'text-white/80' : 'text-white') : 'text-white/40'}`}>
                      {hasData ? r.overtimeHours.toFixed(1) : '—'}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-1">
                        <div className="h-1.5 flex-1 bg-white/20 rounded-full overflow-hidden">
                          {hasData && (
                            <div
                              className={`h-full rounded-full ${future ? 'bg-white/55' : 'bg-white'}`}
                              style={{ width: `${(earnedNet / maxNet) * 100}%` }}
                            />
                          )}
                        </div>
                        <div className="h-1.5 w-8 bg-white/20 rounded-full overflow-hidden">
                          {r.overtimeHours > 0 && (
                            <div
                              className={`h-full rounded-full ${future ? 'bg-accent/60' : 'bg-accent'}`}
                              style={{ width: `${(r.overtimeHours / maxOt) * 100}%` }}
                            />
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="flex gap-4 mt-2 text-[10px] text-slate-400 px-1">
          <span className="flex items-center gap-1"><span className="w-3 h-1.5 rounded-full bg-primary inline-block" />Net maaş oranı</span>
          <span className="flex items-center gap-1"><span className="w-4 h-1.5 rounded-full bg-accent inline-block" />Fazla mesai oranı</span>
        </div>
        {!hasAnyData && (
          <p className="text-center text-xs text-slate-400 mt-4">Bu yıl için henüz kayıt girilmemiş.</p>
        )}
      </div>

      <div className="px-4 pt-5 space-y-5">
        <TisCalculatorCard
          year={year}
          data={data}
          setData={setData}
          privacyOn={privacyOn}
        />
        <SeveranceCalculatorCard
          settings={s}
          onUpdateSettings={updateSettings}
          refYear={refYear}
          refMonth={refMonth}
          currentTaxRate={currentTaxRate}
          privacyOn={privacyOn}
        />
      </div>
    </div>
  );
}
