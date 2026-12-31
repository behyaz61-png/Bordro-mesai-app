import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Clock, MoonStar, Gift, MinusCircle, Save, Eraser, Trash2, Minus, Plus } from 'lucide-react';
import { DEFAULT_SETTINGS, type DayEntry, type DayStatus, type Settings } from '@/lib/types';
import { fmtTL } from '@/lib/storage';

interface Props {
  day: number;
  monthLabel: string;
  initial: DayEntry;
  statusOptions: { value: DayStatus; label: string }[];
  settings: Settings;
  onSave: (e: DayEntry) => void;
  onClear: () => void;
  onClose: () => void;
}

function makeId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export default function DaySheet({ monthLabel, initial, statusOptions, settings, onSave, onClear, onClose }: Props) {
  const safeSettings: Settings = { ...DEFAULT_SETTINGS, ...(settings ?? {}) };
  const safeNightInitial = typeof initial?.nightHours === 'number' && initial.nightHours > 0 ? initial.nightHours : 0;

  const [entry, setEntry] = useState<DayEntry>({
    status: initial?.status ?? 'normal',
    overtime: initial?.overtime ?? null,
    nightHours: safeNightInitial,
    extras: [...(initial?.extras ?? [])],
    deductions: [...(initial?.deductions ?? [])],
  });
  const [otHours, setOtHours] = useState<string>(
    initial?.overtime?.hours && initial.overtime.hours > 0 ? String(initial.overtime.hours) : '',
  );
  const [otType, setOtType] = useState<'weekday' | 'holiday'>(initial?.overtime?.type ?? 'weekday');
  const [nightShift, setNightShift] = useState(safeNightInitial > 0);
  const [nightHours, setNightHours] = useState<string>(safeNightInitial > 0 ? String(safeNightInitial) : '7.5');
  const [extraAmount, setExtraAmount] = useState('');
  const [extraDesc, setExtraDesc] = useState('');
  const [extraKind, setExtraKind] = useState<'gross' | 'net'>('gross');
  const [dedAmount, setDedAmount] = useState('');
  const [dedDesc, setDedDesc] = useState('');

  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, []);

  const quickOvertime = [1, 1.5, 2, 3.5, 8.5, 9];

  const buildEntry = (): DayEntry => {
    const parsedNight = Number((nightHours ?? '').replace(',', '.'));
    const parsedOt = Number((otHours ?? '').replace(',', '.'));
    const e: DayEntry = {
      status: entry?.status ?? 'normal',
      overtime: parsedOt > 0 ? { hours: parsedOt, type: otType } : null,
      nightHours: nightShift && parsedNight > 0 ? parsedNight : 0,
      extras: [...(entry?.extras ?? [])],
      deductions: [...(entry?.deductions ?? [])],
    };
    return e;
  };

  const toggleNightShift = (next: boolean) => {
    setNightShift(next);
    if (next) {
      const current = Number((nightHours ?? '').replace(',', '.'));
      if (!nightHours || isNaN(current) || current <= 0) {
        setNightHours('7.5');
      }
    }
  };

  const stepNightHours = (delta: number) => {
    const current = Number((nightHours ?? '').replace(',', '.'));
    const base = isNaN(current) ? 0 : current;
    const next = Math.max(0, Math.round((base + delta) * 10) / 10);
    setNightHours(next === 0 ? '' : String(next));
  };

  const addExtra = () => {
    const amt = Number(extraAmount.replace(',', '.'));
    if (!amt || amt <= 0) return;
    setEntry((p) => ({
      ...p,
      extras: [...(p?.extras ?? []), { id: makeId(), amount: amt, kind: extraKind, desc: extraDesc.trim() }],
    }));
    setExtraAmount('');
    setExtraDesc('');
  };

  const addDeduction = () => {
    const amt = Number(dedAmount.replace(',', '.'));
    if (!amt || amt <= 0) return;
    setEntry((p) => ({
      ...p,
      deductions: [...(p?.deductions ?? []), { id: makeId(), amount: amt, desc: dedDesc.trim() }],
    }));
    setDedAmount('');
    setDedDesc('');
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      data-app-portal="true"
      className="fixed inset-0 flex items-end"
      style={{ zIndex: 99999 }}
    >
      <div className="absolute inset-0 bg-slate-900/50 animate-fade-in" onClick={onClose} />
      <div className="relative w-full bg-card rounded-t-2xl max-h-[85vh] overflow-y-auto animate-sheet-up shadow-2xl">
        <div className="sticky top-0 bg-card px-4 pt-3 pb-3 border-b border-slate-100 flex items-center justify-between">
          <div>
            <div className="w-10 h-1 bg-slate-200 rounded-full mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-900">{monthLabel}</p>
            <p className="text-[11px] text-slate-400">Günlük mesai kaydı</p>
          </div>
          <button onClick={onClose} className="p-2 rounded-xl hover:bg-slate-100" aria-label="Kapat">
            <X size={18} className="text-slate-500" />
          </button>
        </div>

        <div className="px-4 py-4 space-y-5">
          {/* Status */}
          <div>
            <label className="text-xs font-medium text-slate-600 block mb-1.5">Gün Durumu</label>
            <div className="grid grid-cols-2 gap-1.5">
              {statusOptions.map((s) => (
                <button
                  key={s.value}
                  onClick={() => setEntry((p) => ({ ...p, status: s.value }))}
                  className={`text-xs py-2 px-2 rounded-xl border transition active:scale-95 ${
                    entry.status === s.value
                      ? 'bg-primary text-white border-primary font-medium'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
            {entry.status === 'unpaid' && (
              <p className="text-[11px] text-loss mt-1.5">7,5 saatlik normal çalışma ücreti bu aydan düşülecek.</p>
            )}
            {entry.status === 'annual' && (
              <p className="text-[11px] text-gain mt-1.5">Maaştan kesinti yapılmaz.</p>
            )}
            {entry.status === 'sick' && (
              safeSettings.deductSickLeave !== false ? (
                <p className="text-[11px] text-loss mt-1.5">7,5 saatlik normal çalışma ücreti bu aydan düşülecek.</p>
              ) : (
                <p className="text-[11px] text-gain mt-1.5">Maaştan kesinti yapılmaz.</p>
              )
            )}
          </div>

          {/* Overtime */}
          <div>
            <label className="text-xs font-medium text-slate-600 flex items-center gap-1 mb-1.5">
              <Clock size={12} /> Fazla Mesai (Saat)
            </label>
            <div className="flex gap-1.5 mb-2 overflow-x-auto pb-0.5">
              {quickOvertime.map((hours) => (
                <button
                  key={hours}
                  onClick={() => setOtHours(String(hours))}
                  className={`shrink-0 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition active:scale-95 ${
                    Number(otHours) === hours
                      ? 'border-claret bg-claret text-white'
                      : 'border-primary/25 bg-primary-light text-primary hover:border-claret hover:text-claret'
                  }`}
                >
                  {hours}s
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="number"
                inputMode="decimal"
                step="0.5"
                min="0"
                value={otHours}
                onChange={(e) => setOtHours(e.target.value)}
                onBlur={() => {
                  const n = Number(otHours.replace(',', '.'));
                  if (otHours.trim() !== '' && (isNaN(n) || n <= 0)) setOtHours('');
                }}
                placeholder="0"
                className="num flex-1 border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
              />
              <div className="flex rounded-xl overflow-hidden border border-slate-200">
                <button
                  onClick={() => setOtType('weekday')}
                  className={`px-3 text-xs transition ${otType === 'weekday' ? 'bg-primary text-white font-medium' : 'bg-white text-slate-600'}`}
                >
                  Hafta İçi ({safeSettings.weekdayMultiplier ?? 1.5}x)
                </button>
                <button
                  onClick={() => setOtType('holiday')}
                  className={`px-3 text-xs transition ${otType === 'holiday' ? 'bg-primary text-white font-medium' : 'bg-white text-slate-600'}`}
                >
                  Pazar / Tatil ({safeSettings.holidayMultiplier ?? 2}x)
                </button>
              </div>
            </div>
          </div>

          {/* Night shift toggle & editable hours */}
          <div className="bg-primary-light/60 rounded-xl p-3 space-y-2.5">
            <label className="flex items-center justify-between cursor-pointer">
              <span className="flex items-center gap-2">
                <MoonStar size={15} className="text-claret" />
                <span>
                  <span className="text-xs font-semibold text-slate-800 block">Gece Çalışması</span>
                  <span className="text-[10px] text-slate-500">
                    Açıldığında varsayılan 7,5 saat gelir; elle düzenlenebilir
                  </span>
                </span>
              </span>
              <input
                type="checkbox"
                checked={nightShift}
                onChange={(e) => toggleNightShift(e.target.checked)}
                className="sr-only"
              />
              <span
                onClick={(e) => {
                  e.preventDefault();
                  toggleNightShift(!nightShift);
                }}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${nightShift ? 'bg-claret' : 'bg-slate-300'}`}
              >
                <span className={`inline-block h-[18px] w-[18px] rounded-full bg-white shadow transition ${nightShift ? 'translate-x-[22px]' : 'translate-x-0.5'}`} />
              </span>
            </label>

            {nightShift && (
              <div className="flex items-center gap-2 pt-2 border-t border-primary/15">
                <span className="text-[11px] font-medium text-slate-600 shrink-0">Süre (Saat):</span>
                <div className="flex items-center gap-1.5 flex-1">
                  <button
                    type="button"
                    onClick={() => stepNightHours(-0.5)}
                    className="w-9 h-9 rounded-xl bg-white border border-slate-200 text-slate-700 flex items-center justify-center active:scale-95 transition shrink-0"
                    aria-label="Gece saatini azalt"
                  >
                    <Minus size={14} />
                  </button>
                  <div className="relative flex-1">
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.5"
                      min="0"
                      value={nightHours}
                      onChange={(e) => setNightHours(e.target.value)}
                      onBlur={() => {
                        const n = Number(nightHours.replace(',', '.'));
                        if (nightHours.trim() !== '' && (isNaN(n) || n <= 0)) setNightHours('');
                      }}
                      placeholder="0"
                      className="num w-full bg-white border border-slate-200 rounded-xl pl-3 pr-10 py-2 text-sm font-semibold text-center focus:outline-none focus:ring-2 focus:ring-claret/30 focus:border-claret"
                    />
                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">
                      saat
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => stepNightHours(0.5)}
                    className="w-9 h-9 rounded-xl bg-white border border-slate-200 text-slate-700 flex items-center justify-center active:scale-95 transition shrink-0"
                    aria-label="Gece saatini artır"
                  >
                    <Plus size={14} />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Extra payment */}
          <div>
            <label className="text-xs font-medium text-slate-600 flex items-center gap-1 mb-1.5">
              <Gift size={12} /> Ek Ödeme
            </label>
            <div className="flex gap-2">
              <div className="relative w-28 shrink-0">
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  value={extraAmount}
                  onChange={(e) => setExtraAmount(e.target.value)}
                  onBlur={() => {
                    const n = Number(extraAmount.replace(',', '.'));
                    if (extraAmount.trim() !== '' && (isNaN(n) || n <= 0)) setExtraAmount('');
                  }}
                  placeholder="0"
                  className="num w-full border border-slate-200 rounded-xl pl-3 pr-8 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                />
                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">TL</span>
              </div>
              <div className="flex rounded-xl overflow-hidden border border-slate-200">
                <button
                  onClick={() => setExtraKind('gross')}
                  className={`px-3 text-xs transition ${extraKind === 'gross' ? 'bg-primary text-white font-medium' : 'bg-white text-slate-600'}`}
                >
                  Brüt
                </button>
                <button
                  onClick={() => setExtraKind('net')}
                  className={`px-3 text-xs transition ${extraKind === 'net' ? 'bg-primary text-white font-medium' : 'bg-white text-slate-600'}`}
                >
                  Net
                </button>
              </div>
              <input
                type="text"
                value={extraDesc}
                onChange={(e) => setExtraDesc(e.target.value)}
                placeholder="Açıklama"
                className="flex-1 min-w-0 border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
              />
              <button onClick={addExtra} className="p-2.5 rounded-xl bg-primary-light text-primary active:scale-95 transition" aria-label="Ekle">
                <PlusIcon />
              </button>
            </div>
            {(entry?.extras ?? []).length > 0 && (
              <ul className="mt-2 space-y-1">
                {(entry?.extras ?? []).map((x) => (
                  <li key={x.id} className="flex items-center justify-between bg-slate-50 rounded-lg px-3 py-1.5 text-xs">
                    <span className="text-slate-600 truncate">{x.desc || 'Ek ödeme'}</span>
                    <span className="flex items-center gap-2 shrink-0">
                      <span className={`num font-semibold ${x.kind === 'gross' ? 'text-gain' : 'text-gain/80'}`}>
                        {fmtTL(x.amount ?? 0)} TL ({x.kind === 'gross' ? 'brüt' : 'net'})
                      </span>
                      <button
                        onClick={() => setEntry((p) => ({ ...p, extras: (p?.extras ?? []).filter((i) => i.id !== x.id) }))}
                        className="text-loss/70 hover:text-loss"
                        aria-label="Sil"
                      >
                        <Trash2 size={13} />
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Deduction / advance */}
          <div>
            <label className="text-xs font-medium text-slate-600 flex items-center gap-1 mb-1.5">
              <MinusCircle size={12} /> Avans / Kesinti
            </label>
            <div className="flex gap-2">
              <div className="relative w-28 shrink-0">
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  value={dedAmount}
                  onChange={(e) => setDedAmount(e.target.value)}
                  onBlur={() => {
                    const n = Number(dedAmount.replace(',', '.'));
                    if (dedAmount.trim() !== '' && (isNaN(n) || n <= 0)) setDedAmount('');
                  }}
                  placeholder="0"
                  className="num w-full border border-slate-200 rounded-xl pl-3 pr-8 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                />
                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">TL</span>
              </div>
              <input
                type="text"
                value={dedDesc}
                onChange={(e) => setDedDesc(e.target.value)}
                placeholder="Açıklama"
                className="flex-1 min-w-0 border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
              />
              <button onClick={addDeduction} className="p-2.5 rounded-xl bg-red-50 text-loss active:scale-95 transition" aria-label="Ekle">
                <PlusIcon />
              </button>
            </div>
            {(entry?.deductions ?? []).length > 0 && (
              <ul className="mt-2 space-y-1">
                {(entry?.deductions ?? []).map((d) => (
                  <li key={d.id} className="flex items-center justify-between bg-slate-50 rounded-lg px-3 py-1.5 text-xs">
                    <span className="text-slate-600 truncate">{d.desc || 'Kesinti'}</span>
                    <span className="flex items-center gap-2 shrink-0">
                      <span className="num font-semibold text-loss">-{fmtTL(d.amount ?? 0)} TL</span>
                      <button
                        onClick={() => setEntry((p) => ({ ...p, deductions: (p?.deductions ?? []).filter((i) => i.id !== d.id) }))}
                        className="text-loss/70 hover:text-loss"
                        aria-label="Sil"
                      >
                        <Trash2 size={13} />
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Actions */}
        <div className="sticky bottom-0 bg-card border-t border-slate-100 px-4 py-3 safe-bottom flex gap-2 shadow-[0_-4px_12px_rgba(0,0,0,0.05)]">
          <button
            onClick={onClear}
            className="flex items-center justify-center gap-1.5 flex-1 border border-slate-200 text-slate-600 rounded-xl py-3 text-sm font-medium active:scale-[0.98] transition"
          >
            <Eraser size={15} /> Günü Temizle
          </button>
          <button
            onClick={() => onSave(buildEntry())}
            className="flex items-center justify-center gap-1.5 flex-[2] bg-claret text-white rounded-xl py-3 text-sm font-semibold active:scale-[0.98] transition shadow-sm"
          >
            <Save size={15} /> Kaydet
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function PlusIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}
