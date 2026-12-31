import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Plus, Trash2, Download, Upload, CheckCircle, AlertCircle, Clock, AlertTriangle, ShieldCheck, ExternalLink, RotateCcw } from 'lucide-react';
import { DEFAULT_SETTINGS, type AppData, type Benefit, type MonthBasis, type MonthlySocialOverride, type SalaryType, type Settings } from '@/lib/types';
import { MONTH_NAMES, fmtTL, mergeAppData } from '@/lib/storage';
import { computeCarriedTaxBase, computePayroll, getBaseDays, getBonusHours, hourlyGrossForMonth, monthKey, socialForMonth } from '@/lib/payroll';
import { PWAInstallCard } from '@/components/PWAInstallCard';
import LegislationSettingsCard from '@/components/LegislationSettingsCard';
import BordroOcrCard from '@/components/BordroOcrCard';
import NumericInput from '@/components/NumericInput';

const SALARY_TYPE_OPTIONS: { value: SalaryType; label: string }[] = [
  { value: 'hourly_gross', label: 'Saatlik Brüt Ücret' },
  { value: 'hourly_net', label: 'Saatlik Net Ücret' },
  { value: 'monthly_gross', label: 'Aylık Sabit Brüt Maaş' },
  { value: 'monthly_net', label: 'Aylık Sabit Net Maaş' },
];

const MONTH_BASIS_OPTIONS: { value: MonthBasis; label: string; desc: string }[] = [
  {
    value: 'actual',
    label: 'Fiili Gün Sayısı (28 / 30 / 31 Gün)',
    desc: 'Ay kaç gün çekiyorsa (fiili gün × 7,5 saat) onun üzerinden normal çalışma hesaplar.',
  },
  {
    value: 'fixed30',
    label: 'Sabit 30 Gün (Her Ay 225 Saat)',
    desc: 'Şubat (28) veya 31 çeken aylarda da normal çalışmayı sabit 30 gün (225 saat) üzerinden hesaplar.',
  },
];

interface Props {
  data: AppData;
  setData: (d: AppData) => void;
  year: number;
  month: number;
}

function Section({ title, subtitle, children, defaultOpen = false }: { title: string; subtitle?: string; children: React.ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="card-signature text-white rounded-2xl shadow-md overflow-hidden">
      <button onClick={() => setOpen(!open)} className="w-full flex items-center justify-between px-4 py-3.5 text-left">
        <div>
          <p className="text-sm font-semibold text-white">{title}</p>
          {subtitle && <p className="text-[11px] text-sky-100 mt-0.5">{subtitle}</p>}
        </div>
        <ChevronDown size={18} className={`text-white/75 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="px-4 pb-4 pt-3 space-y-4 border-t border-white/20">{children}</div>}
    </div>
  );
}

function Field({
  label,
  value,
  onChangeNumber,
  suffix,
  hint,
}: {
  label: string;
  value: number;
  onChangeNumber: (v: number) => void;
  suffix?: string;
  hint?: string;
}) {
  return (
    <div>
      <label className="text-xs font-medium text-sky-100 block mb-1">{label}</label>
      <div className="relative">
        <NumericInput
          value={value}
          onChangeNumber={onChangeNumber}
          placeholder="0"
          className={`num w-full border border-white/25 rounded-xl pl-3 ${suffix ? 'pr-12' : 'pr-3'} py-2.5 text-sm bg-white/15 text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-white/40 focus:border-white/50`}
        />
        {suffix && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-white/75">{suffix}</span>}
      </div>
      {hint && <p className="text-[10px] text-sky-100/90 mt-1">{hint}</p>}
    </div>
  );
}

export default function SettingsTab({ data, setData, year, month }: Props) {
  const s = data.settings;
  const fileRef = useRef<HTMLInputElement>(null);
  const [toast, setToast] = useState<{ ok: boolean; msg: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const update = (patch: Partial<Settings>) => {
    setData({ ...data, settings: { ...s, ...patch } });
  };

  const salaryType: SalaryType = s.salaryType ?? 'hourly_gross';
  const monthBasis: MonthBasis = s.monthBasis ?? 'actual';

  const handleSelectSalaryType = (nextType: SalaryType) => {
    if (nextType === salaryType) return;
    const wasMonthly = salaryType === 'monthly_gross' || salaryType === 'monthly_net';
    const isNextMonthly = nextType === 'monthly_gross' || nextType === 'monthly_net';
    const curAmt = Number(s.salaryAmount) || 0;

    let nextAmt = curAmt;
    if (nextType === 'hourly_gross') {
      const histOrHourly = hourlyGrossForMonth({ ...s, salaryType: 'hourly_gross' }, year, month);
      if (histOrHourly > 0 && histOrHourly <= 5000) {
        nextAmt = histOrHourly;
      } else if (wasMonthly && curAmt > 2000) {
        nextAmt = Number((curAmt / 225).toFixed(2));
      }
    } else if (!isNextMonthly && wasMonthly && curAmt > 2000) {
      nextAmt = Number((curAmt / 225).toFixed(2));
    } else if (isNextMonthly && !wasMonthly) {
      const baseHourly = salaryType === 'hourly_gross' ? hourlyGrossForMonth(s, year, month) : curAmt;
      if (baseHourly > 0 && baseHourly <= 5000) {
        nextAmt = Number((baseHourly * 225).toFixed(2));
      }
    }

    update({
      salaryType: nextType,
      salaryAmount: nextAmt,
      ...(nextType === 'hourly_gross' ? { hourlyGross: nextAmt } : {}),
    });
  };

  const updateSalaryAmount = (value: number) => {
    if (salaryType === 'hourly_gross') {
      update({
        salaryAmount: value,
        hourlyGross: value,
        hourlyGrossHistory: {
          ...(s.hourlyGrossHistory ?? {}),
          [monthKey(year, month)]: value,
        },
      });
    } else {
      update({ salaryAmount: value });
    }
  };

  const salaryInputValue =
    salaryType === 'hourly_gross'
      ? hourlyGrossForMonth(s, year, month)
      : (s.salaryAmount ?? 0);

  const effectiveCarried = s.autoCarry
    ? month > 0
      ? computeCarriedTaxBase(year, month, s, data.entries)
      : 0
    : s.carriedTaxBase;
  const computedHourlyGross = hourlyGrossForMonth(s, year, month, effectiveCarried);
  const bonusHoursValue = getBonusHours(s);

  const monthlyGrossRange = (() => {
    if (salaryType !== 'monthly_net' || salaryInputValue <= 0) return null;
    let runningCarried = 0;
    let minGross = Infinity;
    let maxGross = 0;
    for (let m = 0; m < 12; m++) {
      const res = computePayroll(year, m, {}, s, runningCarried);
      runningCarried += res.taxBase;
      if (res.totalGross < minGross) minGross = res.totalGross;
      if (res.totalGross > maxGross) maxGross = res.totalGross;
    }
    if (!isFinite(minGross) || maxGross <= 0) return null;
    return { min: minGross, max: maxGross };
  })();

  const salaryMeta: Record<SalaryType, { label: string; suffix: string; hint: string }> = {
    hourly_gross: {
      label: 'Saatlik Brüt Ücret',
      suffix: 'TL/saat',
      hint: 'Bu ücret seçili aydan itibaren geçerlidir; önceki ayların saat ücreti korunur.',
    },
    hourly_net: {
      label: 'Saatlik Net Ücret',
      suffix: 'TL/saat',
      hint: 'Vergi dilimi yükselse de normal çalışma + ikramiye baz netiniz her ay sabit kalacak şekilde brüt saat ücreti hesaplanır.',
    },
    monthly_gross: {
      label: 'Aylık Sabit Brüt Maaş',
      suffix: 'TL/ay',
      hint: 'Brüt saat ücreti otomatik olarak Aylık Brüt Maaş / 225 formülüyle hesaplanır.',
    },
    monthly_net: {
      label: 'Aylık Sabit Net Maaş',
      suffix: 'TL/ay',
      hint: 'Ek mesai, avans ve kesintiler hariç 12 ay boyunca net maaşınızın sabit kalması için gereken brüt ücret her ay için hesaplanır.',
    },
  };

  const activeSocial = socialForMonth(s, year, month);
  const activeMonthPayroll = computePayroll(year, month, data.entries, s, effectiveCarried);

  const updateSocial = (patch: MonthlySocialOverride) => {
    const hasHistory = Object.keys(s.monthlySocialHistory ?? {}).length > 0;
    if (hasHistory) {
      const k = monthKey(year, month);
      update({
        ...patch,
        monthlySocialHistory: {
          ...(s.monthlySocialHistory ?? {}),
          [k]: {
            ...activeSocial,
            ...patch,
          },
        },
      });
    } else {
      update(patch);
    }
  };

  const addBenefit = () => {
    const b: Benefit = { id: crypto.randomUUID(), name: '', amount: 0, kind: 'gross' };
    updateSocial({ benefits: [...activeSocial.benefits, b] });
  };

  const updateBenefit = (id: string, patch: Partial<Benefit>) => {
    updateSocial({ benefits: activeSocial.benefits.map((b) => (b.id === id ? { ...b, ...patch } : b)) });
  };

  const removeBenefit = (id: string) => {
    updateSocial({ benefits: activeSocial.benefits.filter((b) => b.id !== id) });
  };

  const showToast = (ok: boolean, msg: string) => {
    setToast({ ok, msg });
    setTimeout(() => setToast(null), 3000);
  };

  const lastBackupDate = s.lastBackupAt ? new Date(s.lastBackupAt) : null;
  const refBackupIso = s.lastBackupAt ?? s.firstUsedAt;
  const daysSinceBackup = refBackupIso
    ? Math.floor((Date.now() - new Date(refBackupIso).getTime()) / (1000 * 60 * 60 * 24))
    : 0;
  const needsBackupReminder = daysSinceBackup > 30;
  const lastBackupText = lastBackupDate
    ? lastBackupDate.toLocaleDateString('tr-TR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Henüz yedek alınmadı';

  const downloadBackup = () => {
    const backupTime = new Date().toISOString();
    const nextData: AppData = {
      ...data,
      settings: { ...s, lastBackupAt: backupTime },
    };
    const blob = new Blob([JSON.stringify(nextData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mesai-bordro-yedek-${backupTime.slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setData(nextData);
    showToast(true, 'Yedek dosyası indirildi.');
  };

  const onRestoreFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as AppData;
        if (!parsed || typeof parsed !== 'object' || !parsed.settings) throw new Error('format');
        setData(mergeAppData(parsed));
        showToast(true, 'Yedek başarıyla geri yüklendi.');
      } catch {
        showToast(false, 'Geçersiz yedek dosyası.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="px-4 pt-4 pb-2 space-y-3">
      <BordroOcrCard
        settings={s}
        year={year}
        month={month}
        onApplySettings={update}
        onNotify={showToast}
      />

      <Section title="1. Temel Ücret ve Saat Formülleri" subtitle="Ücret tipi, maaş tutarı, ikramiye ve sendika" defaultOpen>
        <div>
          <label className="text-xs font-medium text-sky-100 block mb-1.5">Ücret Hesaplama Tipi</label>
          <div className="grid grid-cols-2 gap-1.5">
            {SALARY_TYPE_OPTIONS.map((opt) => {
              const active = salaryType === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => handleSelectSalaryType(opt.value)}
                  className={`rounded-xl border px-2.5 py-2.5 text-xs font-semibold text-left transition active:scale-[0.98] ${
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

        <div>
          <label className="text-xs font-medium text-sky-100 block mb-1.5">Aylık Çalışma Günü Esası</label>
          <div className="grid grid-cols-1 gap-1.5">
            {MONTH_BASIS_OPTIONS.map((opt) => {
              const active = monthBasis === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => update({ monthBasis: opt.value })}
                  className={`rounded-xl border px-3 py-2.5 text-left transition active:scale-[0.99] ${
                    active
                      ? 'bg-white text-primary border-white shadow-sm'
                      : 'bg-white/15 border-white/25 text-white/90 hover:bg-white/20'
                  }`}
                >
                  <span className="block text-xs font-semibold">{opt.label}</span>
                  <span className={`block text-[10px] mt-0.5 leading-snug ${active ? 'text-primary/80' : 'text-sky-100/90'}`}>
                    {opt.desc}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <label className="flex items-center justify-between gap-3 bg-white/10 border border-white/20 rounded-xl px-3 py-3 cursor-pointer">
          <span className="min-w-0">
            <span className="text-xs font-medium text-white block">
              Raporlu Günler Maaştan Kesilsin
            </span>
            <span className="text-[10px] text-sky-100 block mt-0.5 leading-snug">
              Açıkken raporlu günlerde 7,5 saatlik normal ücret maaştan düşülür, kapalıyken kesinti yapılmaz
            </span>
          </span>
          <span
            onClick={(e) => {
              e.preventDefault();
              update({ deductSickLeave: s.deductSickLeave === false });
            }}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${
              s.deductSickLeave !== false ? 'bg-emerald-400' : 'bg-white/25'
            }`}
          >
            <span
              className={`inline-block h-[18px] w-[18px] rounded-full bg-white shadow transition ${
                s.deductSickLeave !== false ? 'translate-x-[22px]' : 'translate-x-0.5'
              }`}
            />
          </span>
          <input
            type="checkbox"
            checked={s.deductSickLeave !== false}
            onChange={(e) => update({ deductSickLeave: e.target.checked })}
            className="hidden"
          />
        </label>

        <Field
          label={salaryMeta[salaryType].label}
          value={salaryInputValue}
          onChangeNumber={updateSalaryAmount}
          suffix={salaryMeta[salaryType].suffix}
          hint={salaryMeta[salaryType].hint}
        />

        {salaryType === 'monthly_net' && salaryInputValue > 0 && monthlyGrossRange && (
          <div className="bg-white/10 border border-white/20 rounded-xl px-3 py-2.5 space-y-1 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sky-100 font-medium">
                Tahmini Brüt Maaş (Ocak – Aralık)
              </span>
              <span className="num font-bold text-white text-right">
                {fmtTL(monthlyGrossRange.min)} TL – {fmtTL(monthlyGrossRange.max)} TL
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px] text-sky-100">
              <span>Brüt Saat Ücreti ({MONTH_NAMES[month]} {year})</span>
              <span className="num font-semibold text-white">{fmtTL(computedHourlyGross)} TL/saat</span>
            </div>
          </div>
        )}

        {salaryType !== 'hourly_gross' && salaryType !== 'monthly_net' && salaryInputValue > 0 && (
          <div className="flex items-center justify-between bg-white/10 border border-white/20 rounded-xl px-3 py-2 text-xs">
            <span className="text-sky-100 font-medium">
              Hesaplanan Brüt Saat Ücreti ({MONTH_NAMES[month]} {year})
            </span>
            <span className="num font-bold text-white">{fmtTL(computedHourlyGross)} TL/saat</span>
          </div>
        )}

        <Field
          label="Aylık Sabit İkramiye (Saat)"
          value={bonusHoursValue}
          onChangeNumber={(v) => update({ bonusHours: Math.max(0, v) })}
          suffix="saat"
          hint="Varsayılan 75 saattir. İkramiye almıyorsanız 0 girebilirsiniz."
        />

        <Field label="Sendika Aidatı Çarpanı (Saat)" value={s.unionHours} onChangeNumber={(v) => update({ unionHours: v })} suffix="saat" hint="Sendika aidatı = bu saat x brüt saat ücreti (varsayılan 7,5)." />
      </Section>

      <Section title="2. Vardiya ve Mesai Oranları" subtitle="Gece farkı ve fazla mesai çarpanları">
        <Field label="Gece Vardiyası Farkı Oranı" value={s.nightRatePct} onChangeNumber={(v) => update({ nightRatePct: v })} suffix="%" hint="Gece farkı = gece saati x brüt saat ücreti x oran." />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Fazla Mesai — Hafta İçi" value={s.weekdayMultiplier} onChangeNumber={(v) => update({ weekdayMultiplier: v })} suffix="x" />
          <Field label="Fazla Mesai — Pazar / Tatil" value={s.holidayMultiplier} onChangeNumber={(v) => update({ holidayMultiplier: v })} suffix="x" />
        </div>
      </Section>

      <Section title="3. Kümülatif Matrah ve Vergi Devri" subtitle="Önceki aylardan matrah devri ve istisna motoru">
        <Field label="Devreden Kümülatif Vergi Matrahı" value={s.carriedTaxBase} onChangeNumber={(v) => update({ carriedTaxBase: v })} suffix="TL" hint={s.autoCarry ? "Ocak ayının başlangıç matrahı olarak kullanılır; sonraki aylar kayıtlarınızdan otomatik toplanır." : "Önceki aylardan devreden gelir vergisi matrahı. Dilim geçişleri buna göre hesaplanır."} />
        <label className="flex items-center justify-between gap-3 bg-white/10 border border-white/20 rounded-xl px-3 py-3 cursor-pointer">
          <span>
            <span className="text-xs font-medium text-white block">Önceki aylardan otomatik topla (Otomatik Devir)</span>
            <span className="text-[10px] text-sky-100">Seçili aydan önceki ayların matrahları kayıtlarınızdan hesaplanır</span>
          </span>
          <span
            onClick={(e) => {
              e.preventDefault();
              update({ autoCarry: !s.autoCarry });
            }}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${s.autoCarry ? 'bg-emerald-400' : 'bg-white/25'}`}
          >
            <span className={`inline-block h-[18px] w-[18px] rounded-full bg-white shadow transition ${s.autoCarry ? 'translate-x-[22px]' : 'translate-x-0.5'}`} />
          </span>
          <input type="checkbox" checked={s.autoCarry} onChange={(e) => update({ autoCarry: e.target.checked })} className="hidden" />
        </label>
        <p className="text-[11px] text-sky-100 leading-relaxed">
          Asgari Ücret İstisna Motoru: Brüt asgari ücretin %85'i, Ocak'tan itibaren kümülatif olarak simüle edilir ve asgari ücretlinin o ayki gelir + damga vergisi (dilim geçişleri dahil) hesaplanarak istisna uygulanır.
        </p>
      </Section>

      <LegislationSettingsCard
        settings={s}
        onUpdateSettings={update}
        onNotify={showToast}
      />

      <Section title="4. Yan Haklar ve Yardımlar" subtitle="Çocuk, yakacak ve ek kalemler">
        <div>
          <label className="text-xs font-medium text-sky-100 block mb-1">Çocuk Sayısı</label>
          <div className="flex gap-1.5">
            {[0, 1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => update({ childCount: n })}
                className={`num flex-1 rounded-xl border py-2 text-xs font-semibold transition active:scale-95 ${
                  (s.childCount ?? 0) === n
                    ? 'bg-white text-primary border-white shadow-sm'
                    : 'bg-white/15 border-white/25 text-white/90 hover:bg-white/20'
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="text-xs font-medium text-sky-100 block mb-1">
            Çocuk Başına Yardım ({activeSocial.childAssistKind === 'net' ? 'Net' : 'Brüt'})
          </label>
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <NumericInput
                value={activeSocial.childAssistAmount}
                onChangeNumber={(v) => updateSocial({ childAssistAmount: v })}
                placeholder="0"
                className="num w-full border border-white/25 rounded-xl pl-3 pr-9 py-2.5 text-sm bg-white/15 text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-white/40 focus:border-white/50"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-white/75">TL</span>
            </div>
            <div className="flex rounded-xl overflow-hidden border border-white/25 shrink-0">
              <button
                type="button"
                onClick={() => updateSocial({ childAssistKind: 'gross' })}
                className={`px-2.5 py-2.5 text-xs transition ${
                  activeSocial.childAssistKind === 'gross'
                    ? 'bg-white text-primary font-semibold'
                    : 'bg-white/15 text-white/85'
                }`}
              >
                Brüt
              </button>
              <button
                type="button"
                onClick={() => updateSocial({ childAssistKind: 'net' })}
                className={`px-2.5 py-2.5 text-xs transition ${
                  activeSocial.childAssistKind === 'net'
                    ? 'bg-white text-primary font-semibold'
                    : 'bg-white/15 text-white/85'
                }`}
              >
                Net
              </button>
            </div>
          </div>
          <p className="text-[10px] text-sky-100/90 mt-1">
            Toplam Çocuk Yardımı:{' '}
            <strong className="num text-white">
              {fmtTL((s.childCount ?? 0) * activeSocial.childAssistAmount)} TL
            </strong>
            {activeSocial.childAssistKind === 'net' && (s.childCount ?? 0) > 0 && activeSocial.childAssistAmount > 0 && (
              <>
                {' '}
                (Net → Brüt karşılığı:{' '}
                <strong className="num text-white">{fmtTL(activeMonthPayroll.childAssist)} TL</strong>)
              </>
            )}
            {' '}(SGK'dan en fazla 2 çocuk istisna; Gelir Vergisi matrahından tamamı düşülür.)
          </p>
        </div>

        <div>
          <label className="text-xs font-medium text-sky-100 block mb-1">
            Yakacak Yardımı ({activeSocial.fuelAssistKind === 'net' ? 'Net' : 'Brüt'})
          </label>
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <NumericInput
                value={activeSocial.fuelAssist}
                onChangeNumber={(v) => updateSocial({ fuelAssist: v })}
                placeholder="0"
                className="num w-full border border-white/25 rounded-xl pl-3 pr-9 py-2.5 text-sm bg-white/15 text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-white/40 focus:border-white/50"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-white/75">TL</span>
            </div>
            <div className="flex rounded-xl overflow-hidden border border-white/25 shrink-0">
              <button
                type="button"
                onClick={() => updateSocial({ fuelAssistKind: 'gross' })}
                className={`px-2.5 py-2.5 text-xs transition ${
                  activeSocial.fuelAssistKind === 'gross'
                    ? 'bg-white text-primary font-semibold'
                    : 'bg-white/15 text-white/85'
                }`}
              >
                Brüt
              </button>
              <button
                type="button"
                onClick={() => updateSocial({ fuelAssistKind: 'net' })}
                className={`px-2.5 py-2.5 text-xs transition ${
                  activeSocial.fuelAssistKind === 'net'
                    ? 'bg-white text-primary font-semibold'
                    : 'bg-white/15 text-white/85'
                }`}
              >
                Net
              </button>
            </div>
          </div>
          <p className="text-[10px] text-sky-100/90 mt-1">
            {activeSocial.fuelAssistKind === 'net'
              ? activeSocial.fuelAssist > 0
                ? `Net tutar ${MONTH_NAMES[month]} ayı SGK, Gelir Vergisi ve Damga Vergisine göre otomatik brüte tamamlanır (Brüt: ${fmtTL(activeMonthPayroll.fuelAssist)} TL).`
                : 'Net seçildiğinde tutar ilgili ayın SGK, Gelir Vergisi ve Damga Vergisi oranlarına göre otomatik brüte tamamlanır.'
              : '0 yaparak sıfırlayabilirsiniz; brüt kazanca eklenir.'}
          </p>
        </div>

        <Field label="Toplam Yıllık İzin Hakkı (Gün)" value={s.annualLeaveEntitlement} onChangeNumber={(v) => update({ annualLeaveEntitlement: v })} suffix="gün" hint="Takvimde Yıllık İzin işaretlenen her gün bu haktan düşülür." />
        {activeSocial.benefits.map((b) => {
          const isDaily = b.basis === 'daily';
          const monthDays = getBaseDays(s, year, month);
          return (
            <div key={b.id} className="rounded-xl border border-white/20 bg-white/10 p-2.5 space-y-2">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={b.name}
                  onChange={(e) => updateBenefit(b.id, { name: e.target.value })}
                  placeholder="Adı (ör. Yol Yardımı)"
                  className="flex-1 min-w-0 bg-white/15 border border-white/25 rounded-xl px-3 py-2 text-sm text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-white/40 focus:border-white/50"
                />
                <div className="relative w-28 shrink-0">
                  <NumericInput
                    value={b.amount}
                    onChangeNumber={(v) => updateBenefit(b.id, { amount: v })}
                    placeholder="0"
                    className="num w-full bg-white/15 border border-white/25 rounded-xl pl-2.5 pr-9 py-2 text-sm text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-white/40 focus:border-white/50"
                  />
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-white/75">
                    {isDaily ? 'TL/g' : 'TL'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => removeBenefit(b.id)}
                  className="p-2 rounded-xl bg-rose-500/25 text-rose-200 hover:bg-rose-500/35 active:scale-95 transition shrink-0"
                  aria-label="Sil"
                >
                  <Trash2 size={15} />
                </button>
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex rounded-lg overflow-hidden border border-white/25 bg-white/10">
                  <button
                    type="button"
                    onClick={() => updateBenefit(b.id, { kind: 'gross' })}
                    className={`px-2.5 py-1.5 text-[11px] transition ${b.kind === 'gross' ? 'bg-white text-primary font-semibold' : 'text-white/85'}`}
                  >
                    Brüt
                  </button>
                  <button
                    type="button"
                    onClick={() => updateBenefit(b.id, { kind: 'net' })}
                    className={`px-2.5 py-1.5 text-[11px] transition ${b.kind === 'net' ? 'bg-white text-primary font-semibold' : 'text-white/85'}`}
                  >
                    Net
                  </button>
                </div>
                <div className="flex rounded-lg overflow-hidden border border-white/25 bg-white/10">
                  <button
                    type="button"
                    onClick={() => updateBenefit(b.id, { basis: 'monthly' })}
                    className={`px-2.5 py-1.5 text-[11px] transition ${!isDaily ? 'bg-white text-primary font-semibold' : 'text-white/85'}`}
                  >
                    Aylık Sabit
                  </button>
                  <button
                    type="button"
                    onClick={() => updateBenefit(b.id, { basis: 'daily' })}
                    className={`px-2.5 py-1.5 text-[11px] transition ${isDaily ? 'bg-white text-primary font-semibold' : 'text-white/85'}`}
                  >
                    Günlük (Gidilen Gün)
                  </button>
                </div>
              </div>
              {isDaily && b.amount > 0 && (
                <p className="text-[10px] text-sky-100 num">
                  {MONTH_NAMES[month]} tahminî ({monthDays} gün): {fmtTL(b.amount * monthDays)} TL (Takvimdeki izin/rapor günleri düşülür)
                </p>
              )}
            </div>
          );
        })}
        <button
          onClick={addBenefit}
          className="w-full flex items-center justify-center gap-1.5 border border-dashed border-white/40 text-white rounded-xl py-3 text-sm font-medium active:scale-[0.98] transition hover:bg-white/10"
        >
          <Plus size={15} /> Yan Hak Ekle
        </button>
        <p className="text-[10px] text-sky-100/90">Eklediğiniz kalemler Toplam Brüt Kazanca dahil edilir; SGK ve Gelir Vergisi matrahından kesintiye uğrar.</p>
      </Section>

      <Section
        title="5. Veri Yedekleme"
        subtitle={`Son yedek: ${lastBackupDate ? lastBackupDate.toLocaleDateString('tr-TR') : 'Henüz alınmadı'}`}
        defaultOpen={needsBackupReminder}
      >
        <div className="flex items-center justify-between bg-white/10 border border-white/20 rounded-xl px-3 py-2.5 text-xs">
          <span className="flex items-center gap-1.5 text-sky-100 font-medium">
            <Clock size={14} className="text-white" /> Son Yedekleme Tarihi
          </span>
          <span className="num font-semibold text-white">{lastBackupText}</span>
        </div>
        {needsBackupReminder && (
          <div className="flex items-start gap-2 rounded-xl bg-amber-400/20 border border-amber-200/40 px-3 py-2.5 text-xs text-amber-100">
            <AlertTriangle size={15} className="shrink-0 mt-0.5 text-amber-200" />
            <span>
              Verilerinizi yedeklemeyi unutmayın ({daysSinceBackup} gündür yedek alınmadı).
            </span>
          </div>
        )}
        <button
          onClick={downloadBackup}
          className="w-full flex items-center justify-center gap-2 bg-white text-primary rounded-xl py-3 text-sm font-bold active:scale-[0.98] transition shadow-sm"
        >
          <Download size={16} /> Verileri Yedekle (JSON İndir)
        </button>
        <button
          onClick={() => fileRef.current?.click()}
          className="w-full flex items-center justify-center gap-2 border border-white/30 bg-white/15 text-white rounded-xl py-3 text-sm font-medium active:scale-[0.98] transition hover:bg-white/20"
        >
          <Upload size={16} /> Yedekten Geri Yükle
        </button>
        <input ref={fileRef} type="file" accept="application/json,.json" onChange={onRestoreFile} className="hidden" />
        {!confirmReset ? (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="w-full flex items-center justify-center gap-2 border border-rose-300/40 bg-rose-500/20 text-rose-100 rounded-xl py-2.5 text-xs font-semibold active:scale-[0.98] transition hover:bg-rose-500/30"
          >
            <RotateCcw size={14} /> Tüm Verileri Sıfırla
          </button>
        ) : (
          <div className="rounded-xl bg-rose-500/25 border border-rose-200/40 p-3 space-y-2">
            <p className="text-[11px] font-medium text-rose-100">
              Cihazdaki tüm mesai, bordro, gider ve ücret kayıtları kalıcı olarak silinecek. Onaylıyor musunuz?
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  localStorage.removeItem('mesai-bordro-v1');
                  setData({
                    version: 1,
                    settings: { ...DEFAULT_SETTINGS, firstUsedAt: new Date().toISOString() },
                    entries: {},
                  });
                  setConfirmReset(false);
                  showToast(true, 'Tüm veriler sıfırlandı.');
                }}
                className="flex-1 rounded-lg bg-rose-600 py-2 text-xs font-semibold text-white active:scale-[0.98] transition"
              >
                Evet, Sıfırla
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="flex-1 rounded-lg bg-white/15 border border-white/25 py-2 text-xs font-medium text-white active:scale-[0.98] transition"
              >
                Vazgeç
              </button>
            </div>
          </div>
        )}
        <p className="text-[11px] text-sky-100/90">Tüm veriler yalnızca bu cihazın yerel hafızasında saklanır; internet gerekmez.</p>
      </Section>

      <PWAInstallCard />

      <div className="card-signature text-white rounded-2xl shadow-md px-4 py-3">
        <p className="text-xs font-semibold text-white">Reklam ve Destek</p>
        <p className="text-[11px] text-sky-100 mt-0.5 leading-relaxed">
          Uygulamanın tamamen ücretsiz kalması için yalnızca uygulama açılışında ve alt bölümde banner reklamı gösterilir; uygulama içi işlemler reklamsızdır.
        </p>
      </div>

      <a
        href="/privacy.html"
        target="_blank"
        rel="noopener noreferrer"
        className="card-signature text-white rounded-2xl shadow-md px-4 py-3 flex items-center justify-between gap-3 active:scale-[0.99] transition hover:opacity-95"
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-xl bg-white/15 text-white flex items-center justify-center shrink-0">
            <ShieldCheck size={16} />
          </span>
          <span className="min-w-0">
            <span className="block text-xs font-semibold text-white">Gizlilik Politikası</span>
            <span className="block text-[10px] text-sky-100 mt-0.5">
              Veri güvenliği, yerel depolama ve AdMob bilgilendirmesi
            </span>
          </span>
        </span>
        <ExternalLink size={15} className="text-white/75 shrink-0" />
      </a>

      <p className="pt-1 pb-16 text-center text-[10px] text-slate-400 tracking-wide">
        Geliştirici: Behlül — Vardiya ve Bordro Takip
      </p>

      {toast &&
        createPortal(
          <div data-app-portal="true" className={`fixed left-1/2 -translate-x-1/2 bottom-32 z-[100000] flex items-center gap-2 px-4 py-2.5 rounded-xl shadow-lg text-xs font-medium animate-fade-in ${toast.ok ? 'bg-gain text-white' : 'bg-loss text-white'}`}>
            {toast.ok ? <CheckCircle size={14} /> : <AlertCircle size={14} />}
            {toast.msg}
          </div>,
          document.body,
        )}
    </div>
  );
}
