import { useMemo, useState } from 'react';
import { ChevronDown, Target, Clock, AlertCircle, CheckCircle2 } from 'lucide-react';
import type { Settings } from '@/lib/types';
import type { PayrollResult } from '@/lib/payroll';
import { calculateOvertimeForTargetNet } from '@/lib/payroll';
import { fmtTL } from '@/lib/storage';

interface Props {
  year: number;
  month: number;
  settings: Settings;
  result: PayrollResult;
}

function formatHoursAndMinutes(hours: number): string {
  const totalMinutes = Math.round(hours * 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (m === 0) return `${h} saat`;
  return `${h} saat ${m} dk`;
}

export default function TargetNetCalculator({ year, month, settings, result }: Props) {
  const [open, setOpen] = useState(false);
  const [targetInput, setTargetInput] = useState('');
  const [overtimeType, setOvertimeType] = useState<'weekday' | 'holiday'>('weekday');

  const parsedTarget = Number(targetInput.replace(',', '.'));
  const hasValidTarget = targetInput.trim() !== '' && !isNaN(parsedTarget) && parsedTarget > 0;

  const calc = useMemo(() => {
    if (!hasValidTarget) return null;
    return calculateOvertimeForTargetNet(year, month, result, settings, parsedTarget, overtimeType);
  }, [hasValidTarget, year, month, result, settings, parsedTarget, overtimeType]);

  const applyDelta = (delta: number) => {
    const next = Math.round((result.netSalary + delta) * 100) / 100;
    setTargetInput(String(next));
  };

  return (
    <section className="bg-card rounded-2xl shadow-sm border-l-4 border-primary overflow-hidden mt-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-4 py-3.5 text-left active:bg-slate-50/70 transition"
        aria-expanded={open}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-primary-light text-primary flex items-center justify-center shrink-0">
            <Target size={16} />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-primary">Hedef Net Maaş Hesaplayıcı</p>
            <p className="text-[10px] text-slate-400 mt-0.5 truncate">
              Hedefinize ulaşmak için gereken fazla mesaiyi hesaplayın
            </p>
          </div>
        </div>
        <ChevronDown
          size={18}
          className={`text-slate-400 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div className="px-4 pb-4 pt-3 space-y-3 border-t border-slate-100">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-medium text-slate-600">Hedeflenen Net Maaş</label>
              <span className="num text-[10px] text-slate-400">
                Mevcut: {fmtTL(result.netSalary)} TL
              </span>
            </div>
            <div className="relative">
              <input
                type="number"
                inputMode="decimal"
                min="0"
                value={targetInput}
                onChange={(e) => setTargetInput(e.target.value)}
                onBlur={() => {
                  if (targetInput.trim() !== '' && (isNaN(parsedTarget) || parsedTarget <= 0)) {
                    setTargetInput('');
                  }
                }}
                placeholder="0"
                className="num w-full border border-slate-200 rounded-xl pl-3 pr-10 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">TL</span>
            </div>
            <div className="flex gap-1.5 mt-2">
              {[2500, 5000, 10000].map((delta) => (
                <button
                  key={delta}
                  type="button"
                  onClick={() => applyDelta(delta)}
                  className="num flex-1 rounded-lg border border-primary/25 bg-primary-light/70 py-1.5 text-[11px] font-semibold text-primary hover:border-primary transition active:scale-95"
                >
                  +{delta.toLocaleString('tr-TR')} TL
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-xs font-medium text-slate-600 block mb-1">Fazla Mesai Türü</label>
            <div className="flex rounded-xl overflow-hidden border border-slate-200">
              <button
                type="button"
                onClick={() => setOvertimeType('weekday')}
                className={`flex-1 py-2 text-xs transition ${
                  overtimeType === 'weekday' ? 'bg-primary text-white font-medium' : 'bg-white text-slate-600'
                }`}
              >
                Hafta İçi ({settings.weekdayMultiplier}x)
              </button>
              <button
                type="button"
                onClick={() => setOvertimeType('holiday')}
                className={`flex-1 py-2 text-xs transition ${
                  overtimeType === 'holiday' ? 'bg-primary text-white font-medium' : 'bg-white text-slate-600'
                }`}
              >
                Pazar / Tatil ({settings.holidayMultiplier}x)
              </button>
            </div>
          </div>

          {!hasValidTarget && (
            <p className="text-[11px] text-slate-400 text-center py-2">
              Ulaşmak istediğiniz net maaş tutarını girin.
            </p>
          )}

          {calc && !calc.valid && calc.reason === 'missing_rate' && (
            <div className="flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2.5 text-xs text-amber-800">
              <AlertCircle size={15} className="shrink-0 mt-0.5 text-amber-600" />
              <span>
                Hesaplama için Ayarlar sekmesinden bu aya ait <strong>Brüt Saat Ücreti</strong> değerini girin.
              </span>
            </div>
          )}

          {calc && calc.valid && calc.alreadyMet && (
            <div className="flex items-start gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2.5 text-xs text-emerald-800">
              <CheckCircle2 size={15} className="shrink-0 mt-0.5 text-gain" />
              <span>
                Mevcut net maaşınız (<strong className="num">{fmtTL(result.netSalary)} TL</strong>) hedefinize zaten ulaşıyor — ek fazla mesai gerekmiyor.
              </span>
            </div>
          )}

          {calc && calc.valid && !calc.alreadyMet && (
            <div className="rounded-xl bg-primary-light/60 border border-primary/20 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[10px] uppercase tracking-wide font-semibold text-primary flex items-center gap-1">
                    <Clock size={12} /> Gereken Ek Fazla Mesai
                  </p>
                  <p className="num text-2xl font-bold text-slate-900 mt-0.5">
                    {calc.neededHours.toFixed(1)} <span className="text-sm font-semibold text-slate-600">saat</span>
                  </p>
                  <p className="num text-[10px] text-slate-500">
                    ({formatHoursAndMinutes(calc.neededHours)})
                  </p>
                </div>
                <div className="text-right">
                  <span
                    className={`inline-block rounded-lg px-2 py-1 text-[10px] font-bold ${
                      calc.endRate > calc.startRate
                        ? 'bg-claret-light text-claret'
                        : 'bg-white text-primary border border-primary/20'
                    }`}
                  >
                    {calc.endRate > calc.startRate
                      ? `%${(calc.startRate * 100).toFixed(0)} → %${(calc.endRate * 100).toFixed(0)} dilim`
                      : `%${(calc.endRate * 100).toFixed(0)} vergi dilimi`}
                  </span>
                  {calc.sgkCapped && (
                    <p className="text-[9px] text-slate-500 mt-1">SGK tavanı devrede</p>
                  )}
                </div>
              </div>

              <div className="border-t border-primary/15 pt-2 space-y-1 text-[11px]">
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">Gereken Ek Mesai Brütü</span>
                  <span className="num font-semibold text-gain">+{fmtTL(calc.extraGross)} TL</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">Ek SGK & İşsizlik Kesintisi</span>
                  <span className="num font-semibold text-loss">−{fmtTL(calc.extraSgk)} TL</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">Ek Gelir & Damga Vergisi</span>
                  <span className="num font-semibold text-loss">−{fmtTL(calc.extraTax)} TL</span>
                </div>
                <div className="flex items-center justify-between border-t border-primary/15 pt-1.5 mt-1">
                  <span className="font-semibold text-slate-800">Ulaşılacak Brüt / Net</span>
                  <span className="num font-bold text-primary">
                    {fmtTL(calc.projectedGross)} / {fmtTL(calc.projectedNet)} TL
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
