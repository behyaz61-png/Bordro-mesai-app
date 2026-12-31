import { useEffect, useMemo, useRef, useState } from 'react';
import { FileSpreadsheet, CheckCircle2, ArrowRightLeft, Sparkles, CalendarCheck2, Trash2 } from 'lucide-react';
import type { AppData } from '@/lib/types';
import { MONTH_NAMES, fmtTL } from '@/lib/storage';
import {
  benefitAmountForDays,
  buildTisUpdatedSettings,
  computeTisRetroactiveDiff,
  enumerateMonthKeys,
  formatStampRatePct,
  getBaseDays,
  hourlyGrossForMonth,
  monthKey,
  nextMonthKey,
  parseMonthKey,
  socialForMonth,
  type TisOrder,
} from '@/lib/payroll';

interface Props {
  year: number;
  data: AppData;
  setData: (d: AppData) => void;
  privacyOn: boolean;
}

export default function TisCalculatorCard({ year, data, setData, privacyOn }: Props) {
  const s = data.settings;
  const now = new Date();

  // Build continuous cross-year month options independent of the YearTab filter
  const monthOptions = useMemo(() => {
    const years = new Set<number>([
      year,
      now.getFullYear(),
      now.getFullYear() + 1,
    ]);
    const collectKeyYear = (k: string) => {
      const y = Number(k.slice(0, 4));
      if (!isNaN(y) && y >= 2000 && y <= 2100) years.add(y);
    };
    Object.keys(data.entries).forEach(collectKeyYear);
    Object.keys(s.hourlyGrossHistory ?? {}).forEach(collectKeyYear);
    Object.keys(s.monthlySocialHistory ?? {}).forEach(collectKeyYear);
    Object.keys(s.monthlyInKindBenefits ?? {}).forEach(collectKeyYear);
    Object.keys(s.monthlyCashBenefits ?? {}).forEach(collectKeyYear);
    Object.keys(s.monthlyTisDiff ?? {}).forEach(collectKeyYear);

    const minY = Math.min(...years);
    const maxY = Math.max(...years) + 1;
    const list: { key: string; year: number; month: number; label: string }[] = [];
    for (let y = minY; y <= maxY; y++) {
      for (let m = 0; m < 12; m++) {
        list.push({
          key: monthKey(y, m),
          year: y,
          month: m,
          label: `${MONTH_NAMES[m]} ${y}`,
        });
      }
    }
    return list;
  }, [year, data.entries, s]); // eslint-disable-line react-hooks/exhaustive-deps

  const [startKey, setStartKey] = useState(() => monthKey(year, 0));
  const [endKey, setEndKey] = useState(() => monthKey(year, now.getMonth()));
  const [paymentKey, setPaymentKey] = useState(() =>
    nextMonthKey(monthKey(year, now.getMonth())),
  );

  const startParsed = useMemo(() => parseMonthKey(startKey), [startKey]);

  const initialBaseRate = hourlyGrossForMonth(s, startParsed.year, startParsed.month);
  const initialSocial = socialForMonth(s, startParsed.year, startParsed.month);

  const [baseRateStr, setBaseRateStr] = useState(() =>
    initialBaseRate > 0 ? String(initialBaseRate) : '',
  );
  const [flatStr, setFlatStr] = useState('');
  const [pctStr, setPctStr] = useState('');
  const [order, setOrder] = useState<TisOrder>('flat_then_pct');

  const [newFuelStr, setNewFuelStr] = useState('');
  const [newChildStr, setNewChildStr] = useState('');
  const [benefitsPctStr, setBenefitsPctStr] = useState('');
  const [appliedMsg, setAppliedMsg] = useState<string | null>(null);

  const prevStartKeyRef = useRef(startKey);
  const prevBaseRateRef = useRef(initialBaseRate);

  const parseNum = (v: string) => {
    const n = Number(v.replace(',', '.'));
    return isNaN(n) || n < 0 ? 0 : n;
  };

  // Sync baseline hourly rate when startKey changes or Settings hourly rate updates externally
  useEffect(() => {
    const { year: sy, month: sm } = parseMonthKey(startKey);
    const r = hourlyGrossForMonth(s, sy, sm);
    const startChanged = prevStartKeyRef.current !== startKey;
    const prevRate = prevBaseRateRef.current;

    if (startChanged) {
      setBaseRateStr(r > 0 ? String(r) : '');
      setNewFuelStr('');
      setNewChildStr('');
    } else if (r !== prevRate && (baseRateStr === '' || Math.abs(parseNum(baseRateStr) - prevRate) < 0.005)) {
      setBaseRateStr(r > 0 ? String(r) : '');
    }

    prevStartKeyRef.current = startKey;
    prevBaseRateRef.current = r;
  }, [startKey, s, baseRateStr]);

  const baseRate = parseNum(baseRateStr);
  const flatIncrease = parseNum(flatStr);
  const pctIncrease = parseNum(pctStr);
  const newFuelAssist = newFuelStr.trim() !== '' ? parseNum(newFuelStr) : undefined;
  const newChildAssistAmount = newChildStr.trim() !== '' ? parseNum(newChildStr) : undefined;
  const benefitsPctIncrease = parseNum(benefitsPctStr);

  const safeEndKey = endKey < startKey ? startKey : endKey;

  const mask = (n: number) => (privacyOn ? '••••••' : fmtTL(n));

  const diff = useMemo(
    () =>
      computeTisRetroactiveDiff({
        startKey,
        endKey: safeEndKey,
        paymentKey,
        baseRate,
        flatIncrease,
        pctIncrease,
        order,
        newChildAssistAmount,
        newFuelAssist,
        benefitsPctIncrease,
        settings: s,
        entries: data.entries,
      }),
    [
      startKey,
      safeEndKey,
      paymentKey,
      baseRate,
      flatIncrease,
      pctIncrease,
      order,
      newChildAssistAmount,
      newFuelAssist,
      benefitsPctIncrease,
      s,
      data.entries,
    ],
  );

  const rateDelta = diff.newHourlyRate - baseRate;
  const effectiveRaisePct = baseRate > 0 ? (rateDelta / baseRate) * 100 : 0;

  const payParsed = parseMonthKey(paymentKey);
  const paymentLabel = `${MONTH_NAMES[payParsed.month]} ${payParsed.year}`;

  const startSocial = useMemo(
    () => socialForMonth(s, startParsed.year, startParsed.month),
    [s, startParsed],
  );
  const autoFuelPlaceholder = useMemo(() => {
    const val = startSocial.fuelAssist * (1 + benefitsPctIncrease / 100);
    return val > 0 ? val.toFixed(2) : '0';
  }, [startSocial.fuelAssist, benefitsPctIncrease]);
  const autoChildPlaceholder = useMemo(() => {
    const val = startSocial.childAssistAmount * (1 + benefitsPctIncrease / 100);
    return val > 0 ? val.toFixed(2) : '0';
  }, [startSocial.childAssistAmount, benefitsPctIncrease]);

  const applyPctToSocialAids = () => {
    if (pctIncrease <= 0) return;
    const { year: sy, month: sm } = parseMonthKey(startKey);
    const soc = socialForMonth(s, sy, sm);
    const factor = 1 + pctIncrease / 100;
    setNewFuelStr(soc.fuelAssist > 0 ? (soc.fuelAssist * factor).toFixed(2) : '');
    setNewChildStr(soc.childAssistAmount > 0 ? (soc.childAssistAmount * factor).toFixed(2) : '');
    setBenefitsPctStr(String(pctIncrease));
  };

  const benefitsSummary = useMemo(() => {
    const period = enumerateMonthKeys(startKey, safeEndKey);
    let totalPeriodBase = 0;
    const childCount = s.childCount ?? 0;
    for (const pm of period) {
      const soc = socialForMonth(s, pm.year, pm.month);
      const pmBaseDays = getBaseDays(s, pm.year, pm.month);
      const fixedSum = soc.benefits.reduce(
        (acc, b) => acc + benefitAmountForDays(b, pmBaseDays),
        0,
      );
      const cashSum = (s.monthlyCashBenefits?.[pm.key] ?? []).reduce(
        (acc, b) => acc + Math.max(0, b.grossAmount),
        0,
      );
      const fuelBase = Math.max(0, soc.fuelAssist);
      const childBase = Math.max(0, childCount * soc.childAssistAmount);
      totalPeriodBase += fuelBase + childBase + fixedSum + cashSum;
    }
    const monthlyAvgBase = period.length > 0 ? totalPeriodBase / period.length : 0;
    const hasConfiguredAnyAid =
      totalPeriodBase > 0 || startSocial.fuelAssist > 0 || startSocial.childAssistAmount > 0;
    return {
      monthlyAvgBase,
      hasConfiguredAnyAid,
      monthCount: period.length,
    };
  }, [s, startKey, safeEndKey, startSocial]);

  const handleApplyPermanent = () => {
    const params = {
      startKey,
      endKey: safeEndKey,
      paymentKey,
      baseRate,
      flatIncrease,
      pctIncrease,
      order,
      newChildAssistAmount,
      newFuelAssist,
      benefitsPctIncrease,
      settings: s,
      entries: data.entries,
    };
    const nextSettings = buildTisUpdatedSettings(params, diff);
    setData({ ...data, settings: nextSettings });
    setBaseRateStr(String(Number(diff.newHourlyRate.toFixed(4))));
    setFlatStr('');
    setPctStr('');

    const sP = parseMonthKey(startKey);
    const eP = parseMonthKey(safeEndKey);
    const rangeLabel =
      startKey === safeEndKey
        ? `${MONTH_NAMES[sP.month]} ${sP.year}`
        : `${MONTH_NAMES[sP.month]} ${sP.year} – ${MONTH_NAMES[eP.month]} ${eP.year}`;
    setAppliedMsg(
      `${rangeLabel} dönemine yeni ücret (${diff.newHourlyRate.toFixed(2)} TL) ve artışlar uygulandı; TİS farkı vergilendirmesi ${paymentLabel} bordrosuna işlendi.`,
    );
    setTimeout(() => setAppliedMsg(null), 5000);
  };

  const appliedTisEntries = Object.entries(s.monthlyTisDiff ?? {}).sort(([a], [b]) =>
    a.localeCompare(b),
  );

  const removeAppliedTisDiff = (k: string) => {
    const next = { ...(s.monthlyTisDiff ?? {}) };
    delete next[k];
    setData({
      ...data,
      settings: {
        ...s,
        monthlyTisDiff: next,
      },
    });
  };

  return (
    <section className="card-signature text-white rounded-2xl shadow-md overflow-hidden">
      <div className="px-4 py-3.5 border-b border-white/20 flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-xl bg-white/15 text-white flex items-center justify-center shrink-0">
          <FileSpreadsheet size={16} />
        </div>
        <div>
          <h3 className="text-xs font-bold text-white">
            Toplu Sözleşme (TİS) Zam & Fark Hesaplayıcı
          </h3>
          <p className="text-[10px] text-sky-100 mt-0.5">
            Yıllar arası kesintisiz seçim, karma zam ve imza ayı vergilendirmesi
          </p>
        </div>
      </div>

      <div className="px-4 py-4 space-y-3.5">
        {/* Continuous cross-year range */}
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="text-[11px] font-medium text-sky-100 block mb-1">
              Başlangıç Ayı
            </label>
            <select
              value={startKey}
              onChange={(e) => {
                const nextStart = e.target.value;
                setStartKey(nextStart);
                if (endKey < nextStart) {
                  setEndKey(nextStart);
                  if (paymentKey < nextStart) {
                    setPaymentKey(nextMonthKey(nextStart));
                  }
                }
              }}
              className="w-full border border-white/25 rounded-xl px-2.5 py-2 text-xs bg-white/15 text-white focus:outline-none focus:ring-2 focus:ring-white/40 focus:border-white/50"
            >
              {monthOptions.map((opt) => (
                <option key={opt.key} value={opt.key} className="bg-slate-900 text-white">
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[11px] font-medium text-sky-100 block mb-1">
              Bitiş Ayı
            </label>
            <select
              value={safeEndKey}
              onChange={(e) => {
                const nextEnd = e.target.value;
                setEndKey(nextEnd);
                if (paymentKey < nextEnd) {
                  setPaymentKey(nextMonthKey(nextEnd));
                }
              }}
              className="w-full border border-white/25 rounded-xl px-2.5 py-2 text-xs bg-white/15 text-white focus:outline-none focus:ring-2 focus:ring-white/40 focus:border-white/50"
            >
              {monthOptions.map((opt) => (
                <option key={opt.key} value={opt.key} disabled={opt.key < startKey} className="bg-slate-900 text-white">
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Payment (İmza / Tahakkuk) month */}
        <div className="rounded-xl bg-white/10 border border-white/20 p-2.5 space-y-1.5">
          <label className="text-[11px] font-semibold text-white flex items-center gap-1.5">
            <CalendarCheck2 size={13} /> Farkın Ödeneceği (İmza) Ay
          </label>
          <select
            value={paymentKey}
            onChange={(e) => setPaymentKey(e.target.value)}
            className="w-full border border-white/25 rounded-xl px-2.5 py-2 text-xs bg-white/15 text-white focus:outline-none focus:ring-2 focus:ring-white/40 focus:border-white/50"
          >
            {monthOptions.map((opt) => (
              <option key={opt.key} value={opt.key} disabled={opt.key < startKey} className="bg-slate-900 text-white">
                {opt.label}
              </option>
            ))}
          </select>
          <p className="text-[10px] text-sky-100 leading-snug">
            Seçili dönem farklarının gelir vergisi matrahı <strong className="text-white">{paymentLabel}</strong> kümülatif matrahının üzerine eklenir{payParsed.month === 0 ? ' (Ocak ayında yıllık matrah sıfırlandığı için %15 diliminden başlar).' : '.'}
          </p>
        </div>

        {/* Karma Zam inputs */}
        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="text-[10px] font-medium text-sky-100 block mb-1">
              Baz Saatlik (TL)
            </label>
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={baseRateStr}
              onChange={(e) => setBaseRateStr(e.target.value)}
              onBlur={() => {
                if (baseRateStr.trim() !== '' && parseNum(baseRateStr) === 0) setBaseRateStr('');
              }}
              placeholder="0"
              className="num w-full border border-white/25 rounded-xl px-2.5 py-2 text-xs bg-white/15 text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-white/40 focus:border-white/50"
            />
          </div>
          <div>
            <label className="text-[10px] font-medium text-sky-100 block mb-1">
              Seyyanen (+TL)
            </label>
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={flatStr}
              onChange={(e) => setFlatStr(e.target.value)}
              onBlur={() => {
                if (flatStr.trim() !== '' && parseNum(flatStr) === 0) setFlatStr('');
              }}
              placeholder="0"
              className="num w-full border border-white/25 rounded-xl px-2.5 py-2 text-xs bg-white/15 text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-white/40 focus:border-white/50"
            />
          </div>
          <div>
            <label className="text-[10px] font-medium text-sky-100 block mb-1">
              Yüzdelik (+%)
            </label>
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="0.1"
              value={pctStr}
              onChange={(e) => setPctStr(e.target.value)}
              onBlur={() => {
                if (pctStr.trim() !== '' && parseNum(pctStr) === 0) setPctStr('');
              }}
              placeholder="0"
              className="num w-full border border-white/25 rounded-xl px-2.5 py-2 text-xs bg-white/15 text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-white/40 focus:border-white/50"
            />
          </div>
        </div>

        {/* Operation order */}
        <div>
          <label className="text-[11px] font-medium text-sky-100 flex items-center gap-1 mb-1.5">
            <ArrowRightLeft size={11} /> Karma Zam İşlem Sırası
          </label>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setOrder('flat_then_pct')}
              className={`rounded-xl border px-2.5 py-2 text-[11px] leading-tight font-medium transition active:scale-95 ${
                order === 'flat_then_pct'
                  ? 'bg-white text-primary border-white font-semibold shadow-sm'
                  : 'bg-white/15 border-white/25 text-white/90 hover:bg-white/20'
              }`}
            >
              Önce Seyyanen TL + Sonra % Zam
            </button>
            <button
              type="button"
              onClick={() => setOrder('pct_then_flat')}
              className={`rounded-xl border px-2.5 py-2 text-[11px] leading-tight font-medium transition active:scale-95 ${
                order === 'pct_then_flat'
                  ? 'bg-white text-primary border-white font-semibold shadow-sm'
                  : 'bg-white/15 border-white/25 text-white/90 hover:bg-white/20'
              }`}
            >
              Önce % Zam + Sonra Seyyanen TL
            </button>
          </div>
        </div>

        {/* New rate preview */}
        <div className="rounded-xl bg-white/10 border border-white/20 px-3 py-2.5 flex items-center justify-between gap-2">
          <div>
            <p className="text-[10px] uppercase tracking-wide text-sky-100 font-semibold">
              Yeni Saatlik Brüt Ücret
            </p>
            <p className="num text-base font-bold text-white mt-0.5">
              {mask(diff.newHourlyRate)} TL/saat
            </p>
          </div>
          <div className="text-right text-[11px]">
            <p className="num font-bold text-emerald-200">
              +{mask(Math.max(0, rateDelta))} TL
            </p>
            <p className="num text-[10px] text-sky-100">
              Efektif: %{effectiveRaisePct.toFixed(1)}
            </p>
          </div>
        </div>

        {/* Social aid updates */}
        <div className="rounded-xl bg-white/10 border border-white/20 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-white">
              Sosyal Yardım Artışları (Opsiyonel)
            </span>
            {pctIncrease > 0 && (
              <button
                type="button"
                onClick={applyPctToSocialAids}
                className="flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-[10px] font-semibold text-primary active:scale-95 transition"
              >
                <Sparkles size={11} /> %{pctIncrease} Uygula
              </button>
            )}
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="text-[10px] text-sky-100 block mb-1">
                Yakacak ({startSocial.fuelAssistKind === 'net' ? 'Net' : 'Brüt'})
              </label>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={newFuelStr}
                onChange={(e) => setNewFuelStr(e.target.value)}
                placeholder={autoFuelPlaceholder}
                className="num w-full border border-white/25 rounded-lg px-2 py-1.5 text-xs bg-white/15 text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-white/40"
              />
            </div>
            <div>
              <label className="text-[10px] text-sky-100 block mb-1">
                Çocuk / Kişi{startSocial.childAssistKind === 'net' ? ' (Net)' : ''}
              </label>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={newChildStr}
                onChange={(e) => setNewChildStr(e.target.value)}
                placeholder={autoChildPlaceholder}
                className="num w-full border border-white/25 rounded-lg px-2 py-1.5 text-xs bg-white/15 text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-white/40"
              />
            </div>
            <div>
              <label className="text-[10px] text-sky-100 block mb-1">
                Yan Hak (+%)
              </label>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="0.1"
                value={benefitsPctStr}
                onChange={(e) => setBenefitsPctStr(e.target.value)}
                onBlur={() => {
                  if (benefitsPctStr.trim() !== '' && parseNum(benefitsPctStr) === 0) setBenefitsPctStr('');
                }}
                placeholder="0"
                className="num w-full border border-white/25 rounded-lg px-2 py-1.5 text-xs bg-white/15 text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-white/40"
              />
            </div>
          </div>
          {benefitsSummary.monthlyAvgBase > 0 ? (
            (benefitsPctIncrease > 0 || diff.socialGrossDiff !== 0) && (
              <p className="text-[10px] text-sky-100 leading-snug">
                Mevcut sosyal yardımlar:{' '}
                <span className="num font-semibold text-white">
                  {mask(benefitsSummary.monthlyAvgBase)} TL/ay
                </span>
                {diff.socialGrossDiff !== 0 && (
                  <>
                    {' '}
                    → {benefitsSummary.monthCount} aylık fark:{' '}
                    <span className={`num font-semibold ${diff.socialGrossDiff >= 0 ? 'text-emerald-200' : 'text-rose-200'}`}>
                      {diff.socialGrossDiff >= 0 ? '+' : '−'}
                      {mask(Math.abs(diff.socialGrossDiff))} TL
                    </span>
                  </>
                )}
              </p>
            )
          ) : (
            !benefitsSummary.hasConfiguredAnyAid &&
            benefitsPctIncrease > 0 && (
              <p className="text-[10px] text-sky-100 leading-snug">
                Ayarlar → Yan Haklar ve Yardımlar bölümünde tanımlı sosyal yardım bulunmuyor.
              </p>
            )
          )}
        </div>

        {/* Retroactive difference breakdown */}
        <div className="bg-white/10 border border-white/20 rounded-xl p-3 space-y-1.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-sky-100">Normal Çalışma Farkı</span>
            <span className="num font-medium text-white">+{mask(diff.normalGrossDiff)} TL</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sky-100">İkramiye Farkı</span>
            <span className="num font-medium text-white">+{mask(diff.bonusGrossDiff)} TL</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sky-100">Fazla Mesai Farkı</span>
            <span className="num font-medium text-white">+{mask(diff.overtimeGrossDiff)} TL</span>
          </div>
          {diff.nightGrossDiff !== 0 && (
            <div className="flex items-center justify-between">
              <span className="text-sky-100">Gece Vardiyası Farkı</span>
              <span className="num font-medium text-white">+{mask(diff.nightGrossDiff)} TL</span>
            </div>
          )}
          <div className="flex items-center justify-between">
            <span className="text-sky-100">Sosyal Yardım Farkı</span>
            <span className="num font-medium text-white">
              {diff.socialGrossDiff >= 0 ? '+' : '−'}
              {mask(Math.abs(diff.socialGrossDiff))} TL
            </span>
          </div>
          <div className="flex items-center justify-between border-t border-white/20 pt-1.5 mt-1">
            <span className="font-semibold text-white">Toplam Brüt TİS Farkı</span>
            <span className="num font-bold text-white">+{mask(diff.totalGrossDiff)} TL</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sky-100">SGK & İşsizlik + Sendika</span>
            <span className="num font-medium text-rose-200">
              −{mask(diff.totalSgkAndUnempDiff + diff.totalUnionDiff)} TL
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sky-100">
              Gelir Vergisi ({paymentLabel} · {diff.paymentBracketLabel})
            </span>
            <span className="num font-medium text-rose-200">−{mask(diff.diffIncomeTax)} TL</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sky-100">Damga Vergisi (%{formatStampRatePct(s)})</span>
            <span className="num font-medium text-rose-200">−{mask(diff.diffStampTax)} TL</span>
          </div>
          <div className="rounded-lg bg-white/10 border border-white/20 px-2.5 py-2 mt-1 text-[10px] text-sky-100 flex items-center justify-between gap-2">
            <span>{paymentLabel} Kümülatif Matrah:</span>
            <span className="num font-semibold text-white">
              {mask(diff.paymentCumulativeBefore)} → {mask(diff.paymentCumulativeAfter)} TL
            </span>
          </div>
        </div>

        {/* Monthly breakdown */}
        {diff.months.length > 0 && (
          <div className="rounded-xl border border-white/20 overflow-hidden bg-white/10">
            <table className="w-full text-[11px]">
              <thead>
                <tr className="bg-white/10 text-sky-100">
                  <th className="text-left font-medium px-3 py-1.5">Dönem</th>
                  <th className="text-right font-medium px-3 py-1.5">Brüt Fark</th>
                  <th className="text-right font-medium px-3 py-1.5">Net Fark</th>
                </tr>
              </thead>
              <tbody>
                {diff.months.map((m) => (
                  <tr key={m.key} className="border-t border-white/20">
                    <td className="px-3 py-1.5 font-medium text-white">
                      {MONTH_NAMES[m.month]} {m.year}
                    </td>
                    <td className="num px-3 py-1.5 text-right text-sky-100">
                      +{mask(m.grossDiff)} TL
                    </td>
                    <td className="num px-3 py-1.5 text-right font-semibold text-emerald-200">
                      +{mask(m.netDiff)} TL
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Saved TİS diffs */}
        {appliedTisEntries.length > 0 && (
          <div className="rounded-xl bg-white/10 border border-white/20 p-2.5 space-y-1.5">
            <p className="text-[10px] font-semibold text-sky-100 uppercase tracking-wide">
              Bordroya İşlenen TİS Farkları
            </p>
            {appliedTisEntries.map(([k, item]) => {
              const p = parseMonthKey(k);
              return (
                <div
                  key={k}
                  className="flex items-center justify-between gap-2 bg-white/15 rounded-lg px-2.5 py-1.5 text-[11px] border border-white/20"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-white">
                      {MONTH_NAMES[p.month]} {p.year}
                    </span>{' '}
                    <span className="text-sky-100">({item.label})</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="num font-semibold text-emerald-200">
                      +{mask(item.grossDiff)} TL
                    </span>
                    <button
                      type="button"
                      onClick={() => removeAppliedTisDiff(k)}
                      className="text-rose-200 hover:text-white p-0.5"
                      aria-label={`${k} TİS farkını kaldır`}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Summary Banner */}
      <div className="bg-black/20 border-t border-white/20 text-white px-4 py-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] uppercase tracking-wide text-sky-100 font-medium">
              Alınacak Toplam Net TİS Farkı ({paymentLabel})
            </p>
            <p className="num text-2xl font-bold mt-0.5 text-white">
              +{mask(diff.totalNetDiff)} TL
            </p>
          </div>
          <div className="text-right text-[11px] space-y-0.5 text-sky-100 shrink-0">
            <p className="num">Brüt Fark: +{mask(diff.totalGrossDiff)} TL</p>
            <p className="num">{diff.months.length} Aylık Fark</p>
          </div>
        </div>

        <button
          type="button"
          disabled={diff.newHourlyRate <= 0}
          onClick={handleApplyPermanent}
          className="w-full mt-3 flex items-center justify-center gap-2 bg-white text-claret rounded-xl py-2.5 text-xs font-bold active:scale-[0.98] transition shadow-sm disabled:opacity-50"
        >
          <CheckCircle2 size={15} />
          Yeni Ücret ve Artışları Seçili Aylara Uygula
        </button>

        {appliedMsg && (
          <p className="mt-2.5 text-[11px] text-emerald-100 bg-white/15 rounded-lg px-2.5 py-1.5 leading-snug animate-fade-in">
            {appliedMsg}
          </p>
        )}
      </div>
    </section>
  );
}
