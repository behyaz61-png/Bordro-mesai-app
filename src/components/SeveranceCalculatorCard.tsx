import { useMemo } from 'react';
import { Briefcase, Calendar, AlertCircle, Clock } from 'lucide-react';
import type { Settings } from '@/lib/types';
import { computeNoticePay, computeSeverance, formatStampRatePct, getBonusHours } from '@/lib/payroll';
import { fmtTL } from '@/lib/storage';

interface Props {
  settings: Settings;
  onUpdateSettings: (patch: Partial<Settings>) => void;
  refYear: number;
  refMonth: number;
  currentTaxRate: number;
  privacyOn: boolean;
}

export default function SeveranceCalculatorCard({
  settings,
  onUpdateSettings,
  refYear,
  refMonth,
  currentTaxRate,
  privacyOn,
}: Props) {
  const today = useMemo(() => new Date(), []);
  const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const todayLabel = today.toLocaleDateString('tr-TR');

  const mask = (n: number) => (privacyOn ? '••••••' : fmtTL(n));

  const startDate = settings.employmentStartDate ?? '';
  const ceiling = settings.severanceCeiling ?? 73729.87;

  const res = useMemo(
    () => computeSeverance(settings, startDate, refYear, refMonth, today),
    [settings, startDate, refYear, refMonth, today],
  );

  const notice = useMemo(
    () => computeNoticePay(res.dressedGross, res.tenure, currentTaxRate, settings),
    [res.dressedGross, res.tenure, currentTaxRate, settings],
  );

  const totalNetCompensation = res.netSeverance + (notice?.netNotice ?? 0);

  const handleCeilingChange = (val: string) => {
    const n = Number(val);
    onUpdateSettings({ severanceCeiling: isNaN(n) ? 0 : n });
  };

  return (
    <section className="bg-card rounded-2xl shadow-sm border-l-4 border-primary overflow-hidden">
      <div className="px-4 py-3.5 border-b border-slate-100 flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-xl bg-primary-light text-primary flex items-center justify-center shrink-0">
          <Briefcase size={16} />
        </div>
        <div>
          <h3 className="text-xs font-bold text-primary">Kıdem Tazminatı Hesaplayıcı</h3>
          <p className="text-[10px] text-slate-400 mt-0.5">
            Giydirilmiş brüt ücret ve tavan esaslı net kıdem hesabı
          </p>
        </div>
      </div>

      <div className="px-4 py-4 space-y-3.5">
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="text-[11px] font-medium text-slate-600 flex items-center gap-1 mb-1">
              <Calendar size={11} /> İşe Giriş Tarihi
            </label>
            <input
              type="date"
              max={todayIso}
              value={startDate}
              onChange={(e) => onUpdateSettings({ employmentStartDate: e.target.value })}
              className="num w-full border border-slate-200 rounded-xl px-2.5 py-2 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
            />
          </div>
          <div>
            <label className="text-[11px] font-medium text-slate-600 block mb-1">
              Kıdem Tavanı
            </label>
            <div className="relative">
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={ceiling || ''}
                onChange={(e) => handleCeilingChange(e.target.value)}
                className="num w-full border border-slate-200 rounded-xl pl-2.5 pr-8 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
              />
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">TL</span>
            </div>
          </div>
        </div>

        {res.invalidDateOrder && (
          <div className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-loss">
            <AlertCircle size={14} className="shrink-0 mt-0.5" />
            <span>İşe giriş tarihi bugünden ileri bir tarih olamaz.</span>
          </div>
        )}

        {!startDate && (
          <p className="text-[11px] text-slate-400 text-center py-1">
            Kıdem ve ihbar tazminatınızı hesaplamak için işe giriş tarihinizi seçin.
          </p>
        )}

        {res.tenure && (
          <div className="rounded-xl bg-primary-light/60 border border-primary/20 px-3 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[10px] uppercase tracking-wide text-primary font-semibold">
                  Çalışma Süresi
                </p>
                <p className="num text-sm font-bold text-slate-900 mt-0.5">
                  {res.tenure.years} Yıl, {res.tenure.months} Ay, {res.tenure.days} Gün
                </p>
              </div>
              <span className="num text-[10px] text-slate-500 shrink-0">
                Bugün: {todayLabel}
              </span>
            </div>
            {res.tenure.years < 1 && (
              <p className="text-[10px] text-amber-700 mt-1.5 leading-snug">
                Not: Yasal kıdem tazminatı hakkı için en az 1 yıl çalışma gerekir (aşağıda kıstelyevm tahmini gösterilmektedir).
              </p>
            )}
          </div>
        )}

        {res.rate <= 0 && (
          <div className="flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800">
            <AlertCircle size={14} className="shrink-0 mt-0.5 text-amber-600" />
            <span>
              Giydirilmiş brüt ücretin tam hesaplanması için Ayarlar sekmesinden <strong>Brüt Saat Ücreti</strong> girin.
            </span>
          </div>
        )}

        <div className="bg-slate-50 rounded-xl p-3 space-y-1.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-slate-600">Aylık Brüt Maaş (225 saat)</span>
            <span className="num font-medium text-slate-800">{mask(res.monthlyBaseGross)} TL</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-600">Aylık İkramiye Payı ({getBonusHours(settings)} saat)</span>
            <span className="num font-medium text-slate-800">{mask(res.monthlyBonusGross)} TL</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-600">Çocuk & Yakacak Yardımı</span>
            <span className="num font-medium text-slate-800">{mask(res.childAndFuelAssist)} TL</span>
          </div>
          {res.benefitsGross > 0 && (
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Diğer Sabit Yardımlar (Brüt)</span>
              <span className="num font-medium text-slate-800">{mask(res.benefitsGross)} TL</span>
            </div>
          )}
          <div className="flex items-center justify-between border-t border-slate-200/80 pt-1.5 mt-1">
            <span className="font-semibold text-slate-800">Giydirilmiş Brüt Ücret</span>
            <span className="num font-bold text-slate-900">{mask(res.dressedGross)} TL</span>
          </div>
          {res.isCeilingApplied && (
            <div className="flex items-center justify-between text-[11px] text-claret font-semibold">
              <span>Tavan Aşıldı — Esas Alınan Tutar</span>
              <span className="num">{mask(res.effectiveAnnualBase)} TL</span>
            </div>
          )}
        </div>
      </div>

      {res.tenure && (
        <>
          <div className="bg-claret text-white px-4 py-4">
            <div className="flex items-center justify-between text-[11px] text-claret-light pb-2 mb-2 border-b border-white/15">
              <span className="num">Brüt Kıdem: {mask(res.grossSeverance)} TL</span>
              <span className="num">Damga (%{formatStampRatePct(settings)}): −{mask(res.stampTax)} TL</span>
            </div>
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] uppercase tracking-wide text-claret-light font-medium">
                  Net Kıdem Tazminatı
                </p>
                <p className="num text-2xl font-bold mt-0.5">{mask(res.netSeverance)} TL</p>
              </div>
              <div className="text-right text-[10px] text-slate-200">
                <p className="num">Yıllık Baz:</p>
                <p className="num font-semibold">{mask(res.effectiveAnnualBase)} TL</p>
              </div>
            </div>
          </div>

          {notice && (
            <div className="px-4 py-4 space-y-2.5 border-t border-slate-100 bg-card">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-primary-light text-primary flex items-center justify-center shrink-0">
                    <Clock size={14} />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-900">İhbar Tazminatı</h4>
                    <p className="text-[10px] text-slate-400">Giydirilmiş günlük brüt üzerinden</p>
                  </div>
                </div>
                <span className="num rounded-lg bg-primary-light px-2 py-1 text-[11px] font-bold text-primary">
                  {notice.weeks} Hafta ({notice.days} Gün)
                </span>
              </div>

              <div className="bg-slate-50 rounded-xl p-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">Giydirilmiş Günlük Brüt Ücret</span>
                  <span className="num font-medium text-slate-800">{mask(notice.dailyGross)} TL</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">Brüt İhbar Tazminatı ({notice.days} gün)</span>
                  <span className="num font-semibold text-slate-900">{mask(notice.grossNotice)} TL</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">
                    Gelir Vergisi (%{(notice.taxRate * 100).toFixed(0)} dilim)
                  </span>
                  <span className="num font-semibold text-loss">−{mask(notice.incomeTax)} TL</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">Damga Vergisi (%{formatStampRatePct(settings)})</span>
                  <span className="num font-semibold text-loss">−{mask(notice.stampTax)} TL</span>
                </div>
                <div className="flex items-center justify-between border-t border-slate-200/80 pt-1.5 mt-1">
                  <span className="font-semibold text-slate-800">Net İhbar Tazminatı</span>
                  <span className="num font-bold text-gain">{mask(notice.netNotice)} TL</span>
                </div>
              </div>
            </div>
          )}

          {notice && (
            <div className="bg-primary text-white px-4 py-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-sky-100 font-medium">
                    Toplam Net Tazminat (Kıdem + İhbar)
                  </p>
                  <p className="num text-2xl font-bold mt-0.5">{mask(totalNetCompensation)} TL</p>
                </div>
                <div className="text-right text-[11px] space-y-0.5 text-sky-100 shrink-0">
                  <p className="num">Kıdem: {mask(res.netSeverance)} TL</p>
                  <p className="num">İhbar: {mask(notice.netNotice)} TL</p>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
