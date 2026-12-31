import { useMemo } from 'react';
import { Briefcase, Calendar, AlertCircle, Clock } from 'lucide-react';
import type { Settings } from '@/lib/types';
import { computeNoticePay, computeSeverance, formatStampRatePct, getBonusHours } from '@/lib/payroll';
import { fmtTL } from '@/lib/storage';
import NumericInput from '@/components/NumericInput';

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

  return (
    <section className="card-signature text-white rounded-2xl shadow-md overflow-hidden">
      <div className="px-4 py-3.5 border-b border-white/20 flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-xl bg-white/15 text-white flex items-center justify-center shrink-0">
          <Briefcase size={16} />
        </div>
        <div>
          <h3 className="text-xs font-bold text-white">Kıdem Tazminatı Hesaplayıcı</h3>
          <p className="text-[10px] text-sky-100 mt-0.5">
            Giydirilmiş brüt ücret ve tavan esaslı net kıdem hesabı
          </p>
        </div>
      </div>

      <div className="px-4 py-4 space-y-3.5">
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="text-[11px] font-medium text-sky-100 flex items-center gap-1 mb-1">
              <Calendar size={11} /> İşe Giriş Tarihi
            </label>
            <input
              type="date"
              max={todayIso}
              value={startDate}
              onChange={(e) => onUpdateSettings({ employmentStartDate: e.target.value })}
              className="num w-full border border-white/25 rounded-xl px-2.5 py-2 text-xs bg-white/15 text-white [color-scheme:dark] focus:outline-none focus:ring-2 focus:ring-white/40 focus:border-white/50"
            />
          </div>
          <div>
            <label className="text-[11px] font-medium text-sky-100 block mb-1">
              Kıdem Tavanı
            </label>
            <div className="relative">
              <NumericInput
                min="0"
                step="0.01"
                value={ceiling}
                onChangeNumber={(v) => onUpdateSettings({ severanceCeiling: v })}
                placeholder="0"
                className="num w-full border border-white/25 rounded-xl pl-2.5 pr-8 py-2 text-xs bg-white/15 text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-white/40 focus:border-white/50"
              />
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-white/75">TL</span>
            </div>
          </div>
        </div>

        {res.invalidDateOrder && (
          <div className="flex items-start gap-2 rounded-xl bg-rose-500/25 border border-rose-200/40 px-3 py-2 text-xs text-rose-100">
            <AlertCircle size={14} className="shrink-0 mt-0.5 text-rose-200" />
            <span>İşe giriş tarihi bugünden ileri bir tarih olamaz.</span>
          </div>
        )}

        {!startDate && (
          <p className="text-[11px] text-sky-100 text-center py-1">
            Kıdem ve ihbar tazminatınızı hesaplamak için işe giriş tarihinizi seçin.
          </p>
        )}

        {res.tenure && (
          <div className="rounded-xl bg-white/10 border border-white/20 px-3 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[10px] uppercase tracking-wide text-sky-100 font-semibold">
                  Çalışma Süresi
                </p>
                <p className="num text-sm font-bold text-white mt-0.5">
                  {res.tenure.years} Yıl, {res.tenure.months} Ay, {res.tenure.days} Gün
                </p>
              </div>
              <span className="num text-[10px] text-sky-100 shrink-0">
                Bugün: {todayLabel}
              </span>
            </div>
            {res.tenure.years < 1 && (
              <p className="text-[10px] text-amber-200 mt-1.5 leading-snug">
                Not: Yasal kıdem tazminatı hakkı için en az 1 yıl çalışma gerekir (aşağıda kıstelyevm tahmini gösterilmektedir).
              </p>
            )}
          </div>
        )}

        {res.rate <= 0 && (
          <div className="flex items-start gap-2 rounded-xl bg-amber-400/20 border border-amber-200/40 px-3 py-2 text-xs text-amber-100">
            <AlertCircle size={14} className="shrink-0 mt-0.5 text-amber-200" />
            <span>
              Giydirilmiş brüt ücretin tam hesaplanması için Ayarlar sekmesinden <strong className="text-white">Brüt Saat Ücreti</strong> girin.
            </span>
          </div>
        )}

        <div className="bg-white/10 border border-white/20 rounded-xl p-3 space-y-1.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-sky-100">Aylık Brüt Maaş (225 saat)</span>
            <span className="num font-medium text-white">{mask(res.monthlyBaseGross)} TL</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sky-100">Aylık İkramiye Payı ({getBonusHours(settings)} saat)</span>
            <span className="num font-medium text-white">{mask(res.monthlyBonusGross)} TL</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sky-100">Çocuk & Yakacak Yardımı</span>
            <span className="num font-medium text-white">{mask(res.childAndFuelAssist)} TL</span>
          </div>
          {res.benefitsGross > 0 && (
            <div className="flex items-center justify-between">
              <span className="text-sky-100">Diğer Sabit Yardımlar (Brüt)</span>
              <span className="num font-medium text-white">{mask(res.benefitsGross)} TL</span>
            </div>
          )}
          <div className="flex items-center justify-between border-t border-white/20 pt-1.5 mt-1">
            <span className="font-semibold text-white">Giydirilmiş Brüt Ücret</span>
            <span className="num font-bold text-white">{mask(res.dressedGross)} TL</span>
          </div>
          {res.isCeilingApplied && (
            <div className="flex items-center justify-between text-[11px] text-amber-200 font-semibold">
              <span>Tavan Aşıldı — Esas Alınan Tutar</span>
              <span className="num">{mask(res.effectiveAnnualBase)} TL</span>
            </div>
          )}
        </div>
      </div>

      {res.tenure && (
        <>
          <div className="bg-black/20 border-t border-white/20 text-white px-4 py-4">
            <div className="flex items-center justify-between text-[11px] text-sky-100 pb-2 mb-2 border-b border-white/20">
              <span className="num">Brüt Kıdem: {mask(res.grossSeverance)} TL</span>
              <span className="num text-rose-200">Damga (%{formatStampRatePct(settings)}): −{mask(res.stampTax)} TL</span>
            </div>
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] uppercase tracking-wide text-sky-100 font-medium">
                  Net Kıdem Tazminatı
                </p>
                <p className="num text-2xl font-bold mt-0.5 text-white">{mask(res.netSeverance)} TL</p>
              </div>
              <div className="text-right text-[10px] text-sky-100">
                <p className="num">Yıllık Baz:</p>
                <p className="num font-semibold text-white">{mask(res.effectiveAnnualBase)} TL</p>
              </div>
            </div>
          </div>

          {notice && (
            <div className="px-4 py-4 space-y-2.5 border-t border-white/20">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-white/15 text-white flex items-center justify-center shrink-0">
                    <Clock size={14} />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-white">İhbar Tazminatı</h4>
                    <p className="text-[10px] text-sky-100">Giydirilmiş günlük brüt üzerinden</p>
                  </div>
                </div>
                <span className="num rounded-lg bg-white/15 border border-white/20 px-2 py-1 text-[11px] font-bold text-white">
                  {notice.weeks} Hafta ({notice.days} Gün)
                </span>
              </div>

              <div className="bg-white/10 border border-white/20 rounded-xl p-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-sky-100">Giydirilmiş Günlük Brüt Ücret</span>
                  <span className="num font-medium text-white">{mask(notice.dailyGross)} TL</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sky-100">Brüt İhbar Tazminatı ({notice.days} gün)</span>
                  <span className="num font-semibold text-white">{mask(notice.grossNotice)} TL</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sky-100">
                    Gelir Vergisi (%{(notice.taxRate * 100).toFixed(0)} dilim)
                  </span>
                  <span className="num font-semibold text-rose-200">−{mask(notice.incomeTax)} TL</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sky-100">Damga Vergisi (%{formatStampRatePct(settings)})</span>
                  <span className="num font-semibold text-rose-200">−{mask(notice.stampTax)} TL</span>
                </div>
                <div className="flex items-center justify-between border-t border-white/20 pt-1.5 mt-1">
                  <span className="font-semibold text-white">Net İhbar Tazminatı</span>
                  <span className="num font-bold text-emerald-200">{mask(notice.netNotice)} TL</span>
                </div>
              </div>
            </div>
          )}

          {notice && (
            <div className="bg-black/25 border-t border-white/20 text-white px-4 py-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-sky-100 font-medium">
                    Toplam Net Tazminat (Kıdem + İhbar)
                  </p>
                  <p className="num text-2xl font-bold mt-0.5 text-white">{mask(totalNetCompensation)} TL</p>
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
