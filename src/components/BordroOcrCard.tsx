import { useRef, useState } from 'react';
import {
  Camera,
  ImagePlus,
  Sparkles,
  Loader2,
  Trash2,
  ChevronDown,
  CheckCircle2,
  AlertTriangle,
  Info,
  FileText,
  Plus,
} from 'lucide-react';
import NumericInput from '@/components/NumericInput';
import { monthKey } from '@/lib/payroll';
import { fmtTL, MONTH_NAMES } from '@/lib/storage';
import {
  analyzePayslipCandidates,
  parsePayslipText,
  recognizePayslipImage,
  THIRTY_DAY_WARNING_TEXT,
  type OcrAnalysisResult,
  type OcrDetectedExtraItem,
  type OcrEditableDraft,
  type OcrExtraPaymentMode,
  type ParsedPayslip,
} from '@/lib/bordroOcrParser';
import type { Benefit, MonthBasis, SalaryType, Settings } from '@/lib/types';

interface Props {
  settings: Settings;
  year: number;
  month: number;
  onApplySettings: (patch: Partial<Settings>) => void;
  onNotify: (ok: boolean, msg: string) => void;
}

interface SlotState {
  file: File;
  thumbUrl: string;
}

const SALARY_LABELS: { value: SalaryType; label: string }[] = [
  { value: 'hourly_gross', label: 'Saatlik Brüt' },
  { value: 'monthly_gross', label: 'Aylık Sabit Brüt' },
  { value: 'hourly_net', label: 'Saatlik Net' },
  { value: 'monthly_net', label: 'Aylık Sabit Net' },
];

const EXTRA_MODE_OPTIONS: { value: OcrExtraPaymentMode; label: string }[] = [
  { value: 'monthly_fixed', label: 'Aylık Sabit' },
  { value: 'daily_worked', label: 'Günlük' },
  { value: 'one_time', label: 'Tek Seferlik' },
];

export default function BordroOcrCard({
  settings,
  year,
  month,
  onApplySettings,
  onNotify,
}: Props) {
  const [open, setOpen] = useState(true);
  const [slot1, setSlot1] = useState<SlotState | null>(null);
  const [slot2, setSlot2] = useState<SlotState | null>(null);
  const [showSlot2, setShowSlot2] = useState(false);

  const [running, setRunning] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [progressLabel, setProgressLabel] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [analysis, setAnalysis] = useState<OcrAnalysisResult | null>(null);
  const [draft, setDraft] = useState<OcrEditableDraft | null>(null);
  const [showRawText, setShowRawText] = useState(false);
  const [appliedOnce, setAppliedOnce] = useState(false);

  const gallery1Ref = useRef<HTMLInputElement>(null);
  const camera1Ref = useRef<HTMLInputElement>(null);
  const gallery2Ref = useRef<HTMLInputElement>(null);
  const camera2Ref = useRef<HTMLInputElement>(null);

  const handleSelectFile = (which: 1 | 2, file: File | undefined) => {
    if (!file) return;
    const thumbUrl = URL.createObjectURL(file);
    if (which === 1) {
      if (slot1) URL.revokeObjectURL(slot1.thumbUrl);
      setSlot1({ file, thumbUrl });
    } else {
      if (slot2) URL.revokeObjectURL(slot2.thumbUrl);
      setSlot2({ file, thumbUrl });
    }
    setAnalysis(null);
    setDraft(null);
    setErrorMsg(null);
    setAppliedOnce(false);
  };

  const clearSlot = (which: 1 | 2) => {
    if (which === 1) {
      if (slot1) URL.revokeObjectURL(slot1.thumbUrl);
      setSlot1(null);
    } else {
      if (slot2) URL.revokeObjectURL(slot2.thumbUrl);
      setSlot2(null);
    }
    setAnalysis(null);
    setDraft(null);
    setErrorMsg(null);
    setAppliedOnce(false);
  };

  const runOcrAnalysis = async () => {
    if (!slot1) return;
    setRunning(true);
    setErrorMsg(null);
    setAppliedOnce(false);
    setProgressPct(4);
    setProgressLabel('Bordro fotoğrafı hazırlanıyor...');

    try {
      const files: File[] = slot2 ? [slot1.file, slot2.file] : [slot1.file];
      const parsedSlips: ParsedPayslip[] = [];

      for (let i = 0; i < files.length; i++) {
        const prefix = files.length > 1 ? `Bordro ${i + 1}/2: ` : '';
        const { text } = await recognizePayslipImage(files[i], (pct, stage) => {
          const base = i === 0 ? 0 : 50;
          const scaled = files.length > 1 ? base + Math.round(pct * 0.48) : pct;
          setProgressPct(Math.min(99, scaled));
          setProgressLabel(`${prefix}${stage}`);
        });
        parsedSlips.push(parsePayslipText(text));
      }

      const combinedTextLen = parsedSlips.reduce((acc, s) => acc + s.rawText.trim().length, 0);
      if (combinedTextLen < 12) {
        setErrorMsg(
          'Fotoğraftan okunabilir metin çıkarılamadı. Lütfen bordroyu daha net, düz ve iyi aydınlatılmış bir ışıkta tekrar yükleyin.',
        );
        setRunning(false);
        return;
      }

      const result = analyzePayslipCandidates(parsedSlips, settings);
      setAnalysis(result);
      setDraft({
        ...result.draft,
        extraItems: result.draft.extraItems.map((it) => ({ ...it })),
      });
      setProgressPct(100);
      setProgressLabel('Analiz tamamlandı');
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'OCR işlemi sırasında beklenmeyen bir hata oluştu.';
      setErrorMsg(
        `Bordro okunamadı (${msg}). İlk kullanımda Türkçe dil paketi indirildiği için internet bağlantınızı kontrol edin.`,
      );
    } finally {
      setRunning(false);
    }
  };

  const patchDraft = (patch: Partial<OcrEditableDraft>) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = { ...prev, ...patch };
      if (patch.payslipWorkDays !== undefined) {
        const safeDays = Math.max(1, patch.payslipWorkDays || 1);
        next.extraItems = next.extraItems.map((it) => ({
          ...it,
          dailyAmount: Number((it.amount / safeDays).toFixed(4)),
        }));
      }
      return next;
    });
    setAppliedOnce(false);
  };

  const updateExtraItem = (id: string, patch: Partial<OcrDetectedExtraItem>) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const safeDays = Math.max(1, prev.payslipWorkDays || 1);
      let nextBonusHours = prev.bonusHours;
      const nextExtras = prev.extraItems.map((it) => {
        if (it.id !== id) return it;
        const nextAmount = patch.amount !== undefined ? patch.amount : it.amount;
        const nextMode = patch.mode !== undefined ? patch.mode : it.mode;
        if (it.category === 'bonus') {
          if (nextMode !== 'monthly_fixed') {
            nextBonusHours = 0;
          } else {
            const hourly =
              prev.salaryType === 'hourly_gross'
                ? prev.salaryAmount
                : prev.salaryType === 'monthly_gross'
                  ? prev.salaryAmount / 225
                  : settings.hourlyGross;
            if (hourly > 0 && nextAmount > 0) {
              const raw = nextAmount / hourly;
              const nearestHalf = Math.round(raw * 2) / 2;
              nextBonusHours =
                Math.abs(raw - nearestHalf) <= 0.08
                  ? nearestHalf
                  : Number(raw.toFixed(2));
            }
          }
        }
        return {
          ...it,
          ...patch,
          dailyAmount:
            patch.amount !== undefined
              ? Number((nextAmount / safeDays).toFixed(4))
              : it.dailyAmount,
        };
      });
      return {
        ...prev,
        bonusHours: nextBonusHours,
        extraItems: nextExtras,
      };
    });
    setAppliedOnce(false);
  };

  const removeExtraItem = (id: string) => {
    setDraft((prev) =>
      prev
        ? { ...prev, extraItems: prev.extraItems.filter((it) => it.id !== id) }
        : prev,
    );
    setAppliedOnce(false);
  };

  const addCustomExtraItem = () => {
    setDraft((prev) => {
      if (!prev) return prev;
      const newItem: OcrDetectedExtraItem = {
        id: crypto.randomUUID(),
        category: 'other',
        name: 'Ek Yan Hak',
        amount: 0,
        dailyAmount: 0,
        mode: 'monthly_fixed',
      };
      return {
        ...prev,
        extraItems: [...prev.extraItems, newItem],
      };
    });
    setAppliedOnce(false);
  };

  const handleApplyToSettings = () => {
    if (!draft) return;
    const isHourly = draft.salaryType === 'hourly_gross' || draft.salaryType === 'hourly_net';
    const nextHourly =
      draft.salaryType === 'hourly_gross'
        ? draft.salaryAmount
        : draft.salaryType === 'monthly_gross'
          ? Number((draft.salaryAmount / 225).toFixed(4))
          : settings.hourlyGross;

    const targetY = draft.periodYear ?? year;
    const targetM = draft.periodMonth ?? month;
    const targetKey = monthKey(targetY, targetM);
    const safeWorkDays = Math.max(1, draft.payslipWorkDays || 30);

    // Filter out Tek Seferlik items completely
    const activeExtras = draft.extraItems.filter((it) => it.mode !== 'one_time' && it.amount > 0);

    // Dedicated monthly_fixed slots (Yakacak, Çocuk, İkramiye)
    const fuelMonthly = activeExtras.find(
      (it) => it.category === 'fuel' && it.mode === 'monthly_fixed',
    );
    const childMonthly = activeExtras.find(
      (it) => it.category === 'child' && it.mode === 'monthly_fixed',
    );
    const bonusMonthly = activeExtras.find(
      (it) => it.category === 'bonus' && it.mode === 'monthly_fixed',
    );

    const nextFuelAssist = fuelMonthly ? fuelMonthly.amount : 0;
    const nextChildCount = Math.max(0, Math.min(5, Math.round(draft.childCount)));
    const nextChildAssistAmount = childMonthly
      ? nextChildCount > 0
        ? Number((childMonthly.amount / nextChildCount).toFixed(2))
        : childMonthly.amount
      : 0;

    let nextBonusHours = Math.max(0, draft.bonusHours);
    if (bonusMonthly && nextHourly > 0) {
      nextBonusHours = Number((bonusMonthly.amount / nextHourly).toFixed(2));
    }

    // Build / upsert remaining monthly_fixed and daily_worked benefits into settings.benefits
    const existingBenefits = [...(settings.benefits ?? [])];
    const upsertBenefit = (
      list: Benefit[],
      name: string,
      amount: number,
      basis: 'monthly' | 'daily',
    ): Benefit[] => {
      const cleanName = name.trim() || 'Yan Hak';
      const idx = list.findIndex((b) => b.name.trim().toLowerCase() === cleanName.toLowerCase());
      if (idx >= 0) {
        const copy = [...list];
        copy[idx] = { ...copy[idx], name: cleanName, amount, kind: 'gross', basis };
        return copy;
      }
      return [...list, { id: crypto.randomUUID(), name: cleanName, amount, kind: 'gross', basis }];
    };

    let mergedBenefits = existingBenefits;
    for (const item of activeExtras) {
      // Fuel & Child are stored in dedicated Settings fields when monthly_fixed;
      // Bonus is stored in bonusHours (prevent double bonus!); Overtime & Night are simulation-only and never transferred to Settings.
      if (item.category === 'fuel' && item.mode === 'monthly_fixed') continue;
      if (item.category === 'child' && item.mode === 'monthly_fixed') continue;
      if (item.category === 'bonus' && (nextBonusHours > 0 || (item.mode === 'monthly_fixed' && nextHourly > 0))) continue;
      if (item.category === 'overtime' || item.category === 'night') continue;

      if (item.mode === 'daily_worked') {
        const dailyAmt = Number((item.amount / safeWorkDays).toFixed(4));
        mergedBenefits = upsertBenefit(mergedBenefits, item.name, dailyAmt, 'daily');
      } else {
        mergedBenefits = upsertBenefit(mergedBenefits, item.name, item.amount, 'monthly');
      }
    }

    const patch: Partial<Settings> = {
      salaryType: draft.salaryType,
      monthBasis: draft.monthBasis,
      salaryAmount: draft.salaryAmount,
      bonusHours: nextBonusHours,
      unionHours: Math.max(0, draft.unionHours),
      carriedTaxBase: Math.max(0, draft.carriedTaxBase),
      autoCarry: draft.autoCarry,
      childCount: nextChildCount,
      childAssistAmount: nextChildAssistAmount,
      childAssistKind: 'gross',
      fuelAssist: nextFuelAssist,
      fuelAssistKind: 'gross',
      benefits: mergedBenefits,
      ...(Object.keys(settings.monthlySocialHistory ?? {}).length > 0
        ? {
            monthlySocialHistory: {
              ...(settings.monthlySocialHistory ?? {}),
              [targetKey]: {
                childAssistAmount: nextChildAssistAmount,
                childAssistKind: 'gross',
                fuelAssist: nextFuelAssist,
                fuelAssistKind: 'gross',
                benefits: mergedBenefits,
              },
            },
          }
        : {}),
      ...(draft.salaryType === 'hourly_gross'
        ? {
            hourlyGross: nextHourly,
            hourlyGrossHistory: {
              ...(settings.hourlyGrossHistory ?? {}),
              [targetKey]: nextHourly,
            },
          }
        : isHourly
          ? {}
          : { hourlyGross: nextHourly }),
    };

    onApplySettings(patch);
    setAppliedOnce(true);
    onNotify(true, 'Bordro verileri ayarlara uygulandı ve kaydedildi.');
  };

  return (
    <section className="card-signature text-white rounded-2xl shadow-md overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-white/15 text-white flex items-center justify-center shrink-0">
            <Camera size={18} />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white">
              📸 Bordro Fotoğrafından Otomatik Kur
            </p>
            <p className="text-[11px] text-sky-100 mt-0.5 truncate">
              Cihaz içi Türkçe OCR · Sunucuya veri göndermez
            </p>
          </div>
        </div>
        <ChevronDown
          size={18}
          className={`text-white/75 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div className="px-4 pb-4 pt-3 space-y-3.5 border-t border-white/20">
          <p className="text-xs text-sky-100 leading-relaxed">
            Bordro fotoğrafınızı yükleyin; saatlik/aylık ücret, gün esası, kümülatif matrah ve ek kalemler cihazınızda çözümlenip ayarlara aktarılsın.
          </p>

          {/* 1. Bordro Slot */}
          <div className="rounded-xl border border-white/20 bg-white/10 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-white">1. Bordro Fotoğrafı</span>
              {slot1 && (
                <button
                  type="button"
                  onClick={() => clearSlot(1)}
                  className="text-[11px] font-medium text-rose-200 flex items-center gap-1 py-1 px-2 rounded-lg hover:bg-white/10 transition"
                >
                  <Trash2 size={12} /> Kaldır
                </button>
              )}
            </div>

            {slot1 ? (
              <div className="flex items-center gap-3 bg-white/15 rounded-xl p-2 border border-white/20">
                <img
                  src={slot1.thumbUrl}
                  alt="1. Bordro önizleme"
                  className="w-14 h-14 rounded-lg object-cover border border-white/25 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-white truncate">{slot1.file.name}</p>
                  <p className="text-[11px] text-sky-100 mt-0.5">
                    {(slot1.file.size / 1024).toFixed(0)} KB
                    {analysis?.payslips[0]?.periodMonth !== null &&
                    analysis?.payslips[0]?.periodMonth !== undefined
                      ? ` · ${MONTH_NAMES[analysis.payslips[0].periodMonth]} ${analysis.payslips[0].periodYear ?? ''}`
                      : ''}
                  </p>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => gallery1Ref.current?.click()}
                  className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl bg-white/15 border border-white/25 text-white text-xs font-semibold px-3 py-2.5 active:scale-[0.98] transition hover:bg-white/20"
                >
                  <ImagePlus size={15} className="text-sky-200 shrink-0" />
                  <span className="whitespace-nowrap">Galeriden Seç</span>
                </button>
                <button
                  type="button"
                  onClick={() => camera1Ref.current?.click()}
                  className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl bg-white/15 border border-white/25 text-white text-xs font-semibold px-3 py-2.5 active:scale-[0.98] transition hover:bg-white/20"
                >
                  <Camera size={15} className="text-rose-200 shrink-0" />
                  <span className="whitespace-nowrap">Kamera Çek</span>
                </button>
              </div>
            )}

            <input
              ref={gallery1Ref}
              type="file"
              accept="image/*"
              onChange={(e) => {
                handleSelectFile(1, e.target.files?.[0]);
                e.target.value = '';
              }}
              className="hidden"
            />
            <input
              ref={camera1Ref}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => {
                handleSelectFile(1, e.target.files?.[0]);
                e.target.value = '';
              }}
              className="hidden"
            />
          </div>

          {/* 2. Bordro (Opsiyonel) */}
          {!showSlot2 && !slot2 ? (
            <button
              type="button"
              onClick={() => setShowSlot2(true)}
              className="w-full min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-white/40 text-white text-xs font-medium px-3 py-2.5 active:scale-[0.99] transition hover:bg-white/10"
            >
              <Plus size={14} className="shrink-0" />
              Daha Kesin Sonuç İçin 2. Bordro Ekle (Opsiyonel — Farklı Bir Ay)
            </button>
          ) : (
            <div className="rounded-xl border border-white/20 bg-white/10 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white">
                  2. Bordro Fotoğrafı (Farklı Ay)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    clearSlot(2);
                    setShowSlot2(false);
                  }}
                  className="text-[11px] font-medium text-sky-100 hover:text-white py-1 px-2 rounded-lg"
                >
                  Kapat
                </button>
              </div>

              {slot2 ? (
                <div className="flex items-center gap-3 bg-white/15 rounded-xl p-2 border border-white/20">
                  <img
                    src={slot2.thumbUrl}
                    alt="2. Bordro önizleme"
                    className="w-14 h-14 rounded-lg object-cover border border-white/25 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-white truncate">{slot2.file.name}</p>
                    <p className="text-[11px] text-sky-100 mt-0.5">
                      {(slot2.file.size / 1024).toFixed(0)} KB
                      {analysis?.payslips[1]?.periodMonth !== null &&
                      analysis?.payslips[1]?.periodMonth !== undefined
                        ? ` · ${MONTH_NAMES[analysis.payslips[1].periodMonth]} ${analysis.payslips[1].periodYear ?? ''}`
                        : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => clearSlot(2)}
                    className="p-2 text-rose-200 rounded-lg hover:bg-white/10"
                    aria-label="2. Bordroyu Sil"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => gallery2Ref.current?.click()}
                    className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl bg-white/15 border border-white/25 text-white text-xs font-semibold px-3 py-2.5 active:scale-[0.98] transition hover:bg-white/20"
                  >
                    <ImagePlus size={15} className="text-sky-200 shrink-0" />
                    <span className="whitespace-nowrap">Galeriden Seç</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => camera2Ref.current?.click()}
                    className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl bg-white/15 border border-white/25 text-white text-xs font-semibold px-3 py-2.5 active:scale-[0.98] transition hover:bg-white/20"
                  >
                    <Camera size={15} className="text-rose-200 shrink-0" />
                    <span className="whitespace-nowrap">Kamera Çek</span>
                  </button>
                </div>
              )}

              <input
                ref={gallery2Ref}
                type="file"
                accept="image/*"
                onChange={(e) => {
                  handleSelectFile(2, e.target.files?.[0]);
                  e.target.value = '';
                }}
                className="hidden"
              />
              <input
                ref={camera2Ref}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(e) => {
                  handleSelectFile(2, e.target.files?.[0]);
                  e.target.value = '';
                }}
                className="hidden"
              />
            </div>
          )}

          {/* Analyze CTA */}
          {slot1 && (
            <button
              type="button"
              disabled={running}
              onClick={runOcrAnalysis}
              className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-white text-primary py-3 px-4 text-xs font-bold shadow-sm active:scale-[0.98] transition disabled:opacity-60"
            >
              {running ? (
                <>
                  <Loader2 size={15} className="animate-spin shrink-0" />
                  <span>Çözümleniyor (%{progressPct})...</span>
                </>
              ) : (
                <>
                  <Sparkles size={15} className="shrink-0" />
                  <span>{analysis ? 'Yeniden Analiz Et' : 'Bordroyu Analiz Et'}</span>
                </>
              )}
            </button>
          )}

          {/* Progress Bar */}
          {running && (
            <div className="space-y-1.5">
              <div className="w-full h-2 rounded-full bg-white/20 overflow-hidden">
                <div
                  className="h-full bg-white transition-all duration-200"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <p className="text-[11px] text-sky-100 text-center">{progressLabel}</p>
            </div>
          )}

          {/* Error Banner */}
          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl bg-rose-500/25 border border-rose-200/40 px-3 py-2.5 text-xs text-rose-100">
              <AlertTriangle size={15} className="shrink-0 mt-0.5 text-rose-200" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Results & Editable Summary */}
          {analysis && draft && (
            <div className="pt-3 border-t border-white/20 space-y-3.5">
              {analysis.detectedSummary.length > 0 && (
                <div className="rounded-xl bg-white/10 border border-white/20 px-3 py-2.5">
                  <p className="text-[11px] font-semibold text-white mb-1">
                    Bordrodan Okunan Değerler
                  </p>
                  <p className="text-[11px] text-sky-100 leading-relaxed num">
                    {analysis.detectedSummary.join(' · ')}
                  </p>
                </div>
              )}

              {analysis.comparisonNote && (
                <div className="flex items-start gap-2 rounded-xl bg-emerald-400/20 border border-emerald-200/40 px-3 py-2.5 text-[11px] text-emerald-100">
                  <CheckCircle2 size={14} className="shrink-0 mt-0.5 text-emerald-200" />
                  <span>{analysis.comparisonNote}</span>
                </div>
              )}

              {analysis.showThirtyDayWarning && (
                <div className="flex items-start gap-2 rounded-xl bg-amber-400/20 border border-amber-200/40 px-3 py-2.5 text-[11px] text-amber-100 leading-relaxed">
                  <Info size={14} className="shrink-0 mt-0.5 text-amber-200" />
                  <span>{THIRTY_DAY_WARNING_TEXT}</span>
                </div>
              )}

              {/* 4-Scenario Reverse Verification */}
              {analysis.scenarios.length > 0 && (
                <div className="rounded-xl bg-white/10 border border-white/20 p-3 space-y-1.5">
                  <p className="text-[11px] font-semibold text-white">
                    4 Senaryolu Tersine Doğrulama Testi (Geçici Kazançlar Dahil)
                  </p>
                  <div className="space-y-1">
                    {analysis.scenarios.map((sc, idx) => {
                      const isBest = idx === 0;
                      const simNet = sc.simulatedNets[0] ?? 0;
                      return (
                        <div
                          key={`${sc.salaryType}-${sc.monthBasis}`}
                          className={`flex items-center justify-between gap-2 text-[11px] px-2 py-1 rounded-lg ${
                            isBest
                              ? 'bg-white text-primary font-semibold shadow-2xs'
                              : 'text-sky-100'
                          }`}
                        >
                          <span className="truncate">
                            {isBest ? '✓ ' : ''}
                            {sc.label}
                          </span>
                          <span className="num shrink-0">
                            {simNet > 0 ? `${fmtTL(simNet)} TL` : '—'}
                            {analysis.payslips[0]?.netPaid && simNet > 0
                              ? ` (Δ ${fmtTL(sc.avgError)})`
                              : ''}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Core Settings Fields */}
              <div className="space-y-3">
                <p className="text-xs font-semibold text-white">
                  Tespit Edilen Temel Ayarlar (Düzenlenebilir)
                </p>

                <div>
                  <label className="text-[11px] font-medium text-sky-100 block mb-1">
                    Ücret Tipi
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {SALARY_LABELS.map((opt) => {
                      const active = draft.salaryType === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => patchDraft({ salaryType: opt.value })}
                          className={`min-h-[40px] rounded-xl border px-2.5 py-2 text-xs font-semibold text-left transition ${
                            active
                              ? 'bg-white text-primary border-white shadow-sm'
                              : 'bg-white/15 border-white/25 text-white/90 hover:bg-white/20'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] font-medium text-sky-100 block mb-1">
                      {draft.salaryType.startsWith('hourly')
                        ? 'Saatlik Ücret (TL)'
                        : 'Aylık Maaş (TL)'}
                    </label>
                    <NumericInput
                      value={draft.salaryAmount}
                      onChangeNumber={(v) => patchDraft({ salaryAmount: v })}
                      placeholder="0"
                      className="num w-full border border-white/25 rounded-xl px-3 py-2 text-sm bg-white/15 text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-white/40 focus:border-white/50"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-sky-100 block mb-1">
                      Gün Esası
                    </label>
                    <div className="grid grid-cols-2 gap-1">
                      {(
                        [
                          { v: 'fixed30', label: 'Sabit 30' },
                          { v: 'actual', label: 'Fiili Gün' },
                        ] as { v: MonthBasis; label: string }[]
                      ).map((b) => (
                        <button
                          key={b.v}
                          type="button"
                          onClick={() => patchDraft({ monthBasis: b.v })}
                          className={`min-h-[38px] rounded-xl border px-2 py-2 text-[11px] font-semibold transition ${
                            draft.monthBasis === b.v
                              ? 'bg-white text-primary border-white shadow-sm'
                              : 'bg-white/15 border-white/25 text-white/90 hover:bg-white/20'
                          }`}
                        >
                          {b.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] font-medium text-sky-100 block mb-1">
                      Çalışma Saati
                    </label>
                    <NumericInput
                      value={draft.workHours}
                      onChangeNumber={(v) =>
                        patchDraft({
                          workHours: v,
                          ...(v >= 30 && v <= 260
                            ? { payslipWorkDays: Math.max(1, Math.min(31, Math.round(v / 7.5))) }
                            : {}),
                        })
                      }
                      placeholder="225"
                      className="num w-full border border-white/25 rounded-xl px-3 py-2 text-sm bg-white/15 text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-white/40 focus:border-white/50"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-sky-100 block mb-1">
                      Çalışılan Gün
                    </label>
                    <NumericInput
                      integer
                      value={draft.payslipWorkDays}
                      onChangeNumber={(v) => {
                        const clamped = Math.max(1, Math.min(31, v));
                        patchDraft({
                          payslipWorkDays: clamped,
                          workHours: Number((clamped * 7.5).toFixed(1)),
                        });
                      }}
                      placeholder="30"
                      className="num w-full border border-white/25 rounded-xl px-3 py-2 text-sm bg-white/15 text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-white/40 focus:border-white/50"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] font-medium text-sky-100 block mb-1">
                      İkramiye (Saat)
                    </label>
                    <NumericInput
                      value={draft.bonusHours}
                      onChangeNumber={(v) => patchDraft({ bonusHours: v })}
                      placeholder="0"
                      className="num w-full border border-white/25 rounded-xl px-3 py-2 text-sm bg-white/15 text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-white/40 focus:border-white/50"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-sky-100 block mb-1">
                      Sendika (Saat)
                    </label>
                    <NumericInput
                      value={draft.unionHours}
                      onChangeNumber={(v) => patchDraft({ unionHours: v })}
                      placeholder="0"
                      className="num w-full border border-white/25 rounded-xl px-3 py-2 text-sm bg-white/15 text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-white/40 focus:border-white/50"
                    />
                  </div>
                </div>

                {draft.bonusHours === 0 && (
                  <div className="rounded-xl bg-amber-400/20 border border-amber-200/40 px-3 py-2 text-[11px] text-amber-100 leading-relaxed">
                    ⚠️ Bordroda ikramiye tutarı tespit edilemedi (veya bu aya ait değil). Düzenli ikramiyeniz varsa lütfen saat cinsinden (ör. 75 saat) kontrol edip ekleyin.
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] font-medium text-sky-100 block mb-1">
                      Kümülatif Matrah (TL)
                    </label>
                    <NumericInput
                      value={draft.carriedTaxBase}
                      onChangeNumber={(v) => patchDraft({ carriedTaxBase: v })}
                      placeholder="0"
                      className="num w-full border border-white/25 rounded-xl px-3 py-2 text-sm bg-white/15 text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-white/40 focus:border-white/50"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-sky-100 block mb-1">
                      Çocuk Sayısı
                    </label>
                    <NumericInput
                      integer
                      value={draft.childCount}
                      onChangeNumber={(v) =>
                        patchDraft({ childCount: Math.max(0, Math.min(5, v)) })
                      }
                      placeholder="0"
                      className="num w-full border border-white/25 rounded-xl px-3 py-2 text-sm bg-white/15 text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-white/40 focus:border-white/50"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-[11px] text-sky-100 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.autoCarry}
                    onChange={(e) => patchDraft({ autoCarry: e.target.checked })}
                    className="rounded border-white/40 accent-white"
                  />
                  <span>Önceki aylardan otomatik matrah devrini aktif tut</span>
                </label>
              </div>

              {/* Detected Extra Items with 3-Option Payment Mode */}
              <div className="space-y-2.5 pt-3 border-t border-white/20">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-white">
                      Tespit Edilen Ek Kalemler ve Ödeme Tipi
                    </p>
                    <p className="text-[10px] text-sky-100 mt-0.5">
                      Günlük seçilen kalemler otomatik olarak {draft.payslipWorkDays} güne bölünür
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addCustomExtraItem}
                    className="flex items-center gap-1 text-[11px] font-semibold text-primary px-2.5 py-1.5 rounded-lg bg-white hover:bg-sky-50 transition shrink-0 shadow-sm"
                  >
                    <Plus size={12} /> Kalem Ekle
                  </button>
                </div>

                {draft.extraItems.length === 0 ? (
                  <p className="text-[11px] text-sky-100 bg-white/10 border border-white/20 rounded-xl px-3 py-2.5">
                    Bordroda ek ödeme kalemi tespit edilmedi. Dilerseniz yukarıdan manuel kalem ekleyebilirsiniz.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {draft.extraItems.map((item) => {
                      const dailyVal =
                        item.amount / Math.max(1, draft.payslipWorkDays || 1);
                      return (
                        <div
                          key={item.id}
                          className={`rounded-xl border p-2.5 space-y-2 transition ${
                            item.mode === 'one_time'
                              ? 'bg-white/5 border-white/15'
                              : 'bg-white/10 border-white/25'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={item.name}
                              onChange={(e) =>
                                updateExtraItem(item.id, { name: e.target.value })
                              }
                              className="flex-1 min-w-0 border border-white/25 rounded-lg px-2.5 py-1.5 text-xs font-semibold bg-white/15 text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-white/40"
                            />
                            <div className="relative w-28 shrink-0">
                              <NumericInput
                                value={item.amount}
                                onChangeNumber={(v) =>
                                  updateExtraItem(item.id, { amount: v })
                                }
                                placeholder="0"
                                className="num w-full border border-white/25 rounded-lg pl-2.5 pr-6 py-1.5 text-xs font-semibold bg-white/15 text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-white/40"
                              />
                              <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-white/75">
                                TL
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => removeExtraItem(item.id)}
                              className="p-1.5 rounded-lg text-rose-200 hover:text-white hover:bg-white/10 transition shrink-0"
                              aria-label="Kalemi kaldır"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>

                          <div className="grid grid-cols-3 gap-1 bg-white/10 p-1 rounded-xl">
                            {EXTRA_MODE_OPTIONS.map((opt) => {
                              const active = item.mode === opt.value;
                              const isSimOnly = item.category === 'overtime' || item.category === 'night';
                              const lockedOut = isSimOnly && opt.value !== 'one_time';
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  disabled={lockedOut}
                                  onClick={() => {
                                    if (!lockedOut) updateExtraItem(item.id, { mode: opt.value });
                                  }}
                                  className={`min-h-[34px] rounded-lg px-1.5 py-1 text-[11px] font-medium transition ${
                                    active
                                      ? opt.value === 'one_time'
                                        ? 'bg-white/30 text-white font-semibold shadow-2xs'
                                        : 'bg-white text-primary font-semibold shadow-2xs'
                                      : lockedOut
                                        ? 'text-white/35 cursor-not-allowed'
                                        : 'text-white/80 hover:text-white'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>

                          {item.mode === 'daily_worked' && (
                            <p className="text-[10px] text-sky-100 font-medium num">
                              Günlük: {fmtTL(dailyVal)} TL/gün ({fmtTL(item.amount)} TL ÷{' '}
                              {draft.payslipWorkDays} gün) · Takvimde çalışılan günle çarpılır
                            </p>
                          )}
                          {item.mode === 'monthly_fixed' && (
                            <p className="text-[10px] text-emerald-200 font-medium num">
                              Her ay tam tutar ({fmtTL(item.amount)} TL) olarak Ayarlar&apos;a aktarılır
                            </p>
                          )}
                          {item.mode === 'one_time' && (
                            <p className="text-[10px] text-white/75">
                              {item.category === 'overtime' || item.category === 'night'
                                ? 'Sadece tersine doğrulama testine dahil edilir · Ayarlara aktarılmaz'
                                : 'Tek seferlik ödeme · Ayarlara kesinlikle aktarılmaz'}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Raw OCR Text toggle */}
              <div>
                <button
                  type="button"
                  onClick={() => setShowRawText((v) => !v)}
                  className="flex items-center gap-1.5 text-[11px] font-medium text-sky-100 hover:text-white transition"
                >
                  <FileText size={13} />
                  {showRawText ? 'Okunan Ham Metni Gizle' : 'Okunan Ham OCR Metnini Gör'}
                </button>
                {showRawText && (
                  <div className="mt-2 space-y-2">
                    {analysis.payslips.map((p, idx) => (
                      <pre
                        key={idx}
                        className="rounded-xl bg-black/40 border border-white/20 text-slate-100 p-3 text-[10px] leading-relaxed overflow-x-auto max-h-40 whitespace-pre-wrap"
                      >
                        {analysis.payslips.length > 1 ? `--- Bordro ${idx + 1} ---\n` : ''}
                        {p.rawText}
                      </pre>
                    ))}
                  </div>
                )}
              </div>

              {/* Apply CTA */}
              <button
                type="button"
                onClick={handleApplyToSettings}
                className={`w-full min-h-[48px] flex items-center justify-center gap-2 rounded-xl py-3 px-4 text-xs font-bold shadow-sm active:scale-[0.98] transition ${
                  appliedOnce
                    ? 'bg-emerald-500 text-white'
                    : 'bg-white text-primary hover:bg-sky-50'
                }`}
              >
                <CheckCircle2 size={16} />
                <span>{appliedOnce ? 'Ayarlara Uygulandı ✓' : 'Ayarlara Uygula'}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
