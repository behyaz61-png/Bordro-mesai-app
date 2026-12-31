import { useState } from 'react';
import { ChevronDown, Package, Banknote, Plus, Trash2, Info } from 'lucide-react';
import type { CashSocialBenefit, InKindBenefit } from '@/lib/types';
import type { PayrollResult } from '@/lib/payroll';
import { fmtTL } from '@/lib/storage';

const IN_KIND_PRESETS = [
  'Yılbaşı Paketi',
  'Hediye Çeki',
  'Ayakkabı Yardımı',
  'Çikolata',
  'Deterjan',
  'Havlu',
  'Özel İsim',
] as const;

const CASH_SUGGESTIONS = [
  'Bayram Harçlığı',
  'Ramazan Yemek Parası',
  'İkramiye Desteği',
] as const;

interface Props {
  monthLabel: string;
  inKindItems: InKindBenefit[];
  cashItems: CashSocialBenefit[];
  onChangeInKind: (next: InKindBenefit[]) => void;
  onChangeCash: (next: CashSocialBenefit[]) => void;
  result: PayrollResult;
  privacyOn: boolean;
}

export default function MonthlyBenefitsCard({
  monthLabel,
  inKindItems,
  cashItems,
  onChangeInKind,
  onChangeCash,
  result,
  privacyOn,
}: Props) {
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'inKind' | 'cash'>('inKind');

  const [inKindPreset, setInKindPreset] = useState<string>(IN_KIND_PRESETS[0]);
  const [inKindCustomName, setInKindCustomName] = useState('');
  const [inKindAmount, setInKindAmount] = useState('');

  const [cashName, setCashName] = useState('');
  const [cashAmount, setCashAmount] = useState('');

  const mask = (n: number) => (privacyOn ? '••••••' : fmtTL(n));

  const totalCount = inKindItems.length + cashItems.length;

  const addInKind = () => {
    const amt = Number(inKindAmount.replace(',', '.'));
    if (!amt || amt <= 0) return;
    const itemName =
      inKindPreset === 'Özel İsim'
        ? inKindCustomName.trim() || 'Özel Ayni Yardım'
        : inKindPreset;
    onChangeInKind([
      ...inKindItems,
      { id: crypto.randomUUID(), name: itemName, grossAmount: amt },
    ]);
    setInKindAmount('');
    if (inKindPreset === 'Özel İsim') setInKindCustomName('');
  };

  const addCash = () => {
    const amt = Number(cashAmount.replace(',', '.'));
    if (!amt || amt <= 0) return;
    onChangeCash([
      ...cashItems,
      {
        id: crypto.randomUUID(),
        name: cashName.trim() || 'Nakit Sosyal Yardım',
        grossAmount: amt,
      },
    ]);
    setCashName('');
    setCashAmount('');
  };

  return (
    <section className="card-signature rounded-2xl shadow-sm overflow-hidden mb-3 text-white">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-4 py-3.5 text-left active:bg-white/10 transition"
        aria-expanded={open}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-white/15 text-white flex items-center justify-center shrink-0">
            <Package size={16} />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-white">
              Ayni & Nakit Sosyal Yardımlar ({monthLabel})
            </p>
            <p className="text-[10px] text-sky-100 mt-0.5 truncate">
              {totalCount > 0 ? (
                <>
                  {inKindItems.length} ayni · {cashItems.length} nakit yardım aktif
                </>
              ) : (
                'Yılbaşı paketi, hediye çeki, bayram harçlığı vb. ekleyin'
              )}
            </p>
          </div>
        </div>
        <ChevronDown
          size={18}
          className={`text-white/80 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div className="px-4 pb-4 pt-3 space-y-3 border-t border-white/20">
          {/* Sub-tabs */}
          <div className="grid grid-cols-2 gap-1.5 bg-white/15 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setActiveTab('inKind')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-[11px] font-semibold transition ${
                activeTab === 'inKind'
                  ? 'bg-white text-claret shadow-sm'
                  : 'text-white/85 hover:text-white'
              }`}
            >
              <Package size={13} />
              Ayni (Geri Düşülen)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('cash')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-[11px] font-semibold transition ${
                activeTab === 'cash'
                  ? 'bg-white text-primary shadow-sm'
                  : 'text-white/85 hover:text-white'
              }`}
            >
              <Banknote size={13} />
              Nakit Sosyal Yardım
            </button>
          </div>

          {activeTab === 'inKind' ? (
            <div className="space-y-3">
              <div className="flex items-start gap-2 rounded-xl bg-white/10 border border-white/20 px-3 py-2 text-[10px] text-sky-100 leading-snug">
                <Info size={13} className="text-sky-200 shrink-0 mt-0.5" />
                <span>
                  Brüt tutar <strong className="text-white">SGK matrahına eklenmez</strong>; kümülatif gelir vergisi ve damga vergisi (%0,759) matrahına dahil edilir. Vergi sonrası net ürün bedeli <strong className="text-white">Özel Kesintiler</strong>’den otomatik düşülür.
                </span>
              </div>

              <div>
                <label className="text-[11px] font-medium text-sky-100 block mb-1.5">
                  Ayni Yardım Türü
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {IN_KIND_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setInKindPreset(preset)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition active:scale-95 ${
                        inKindPreset === preset
                          ? 'bg-white text-claret border-white font-semibold'
                          : 'bg-white/15 border-white/25 text-white hover:bg-white/20'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              {inKindPreset === 'Özel İsim' && (
                <input
                  type="text"
                  value={inKindCustomName}
                  onChange={(e) => setInKindCustomName(e.target.value)}
                  placeholder="Özel ürün / yardım adı yazın"
                  className="w-full bg-white/15 text-white placeholder:text-white/50 border border-white/25 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-white/30 focus:border-white"
                />
              )}

              <div>
                <label className="text-[11px] font-medium text-sky-100 block mb-1">
                  Brüt Tutar (TL)
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      value={inKindAmount}
                      onChange={(e) => setInKindAmount(e.target.value)}
                      onBlur={() => {
                        const n = Number(inKindAmount.replace(',', '.'));
                        if (inKindAmount.trim() !== '' && (isNaN(n) || n <= 0)) setInKindAmount('');
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addInKind();
                        }
                      }}
                      placeholder="0"
                      className="num w-full bg-white/15 text-white placeholder:text-white/50 border border-white/25 rounded-xl pl-3 pr-9 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-white/30 focus:border-white"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-white/80">
                      TL
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={addInKind}
                    className="flex items-center gap-1 px-4 py-2.5 rounded-xl bg-white text-claret text-xs font-bold active:scale-95 transition shrink-0 shadow-sm"
                  >
                    <Plus size={15} /> Ekle
                  </button>
                </div>
              </div>

              {result.inKindBreakdowns.length > 0 && (
                <ul className="space-y-2">
                  {result.inKindBreakdowns.map((ik) => (
                    <li
                      key={ik.id}
                      className="rounded-xl bg-white/10 border border-white/20 px-3 py-2.5 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-white truncate">
                          {ik.name}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="num text-xs font-bold text-white">
                            Brüt: {mask(ik.grossAmount)} TL
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              onChangeInKind(inKindItems.filter((x) => x.id !== ik.id))
                            }
                            className="text-rose-200 hover:text-white p-0.5"
                            aria-label={`${ik.name} sil`}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-sky-100">
                        <span className="num">
                          GV ({mask(ik.incomeTax)}) + DV ({mask(ik.stampTax)}) = {mask(ik.totalTax)} TL
                        </span>
                        <span className="num font-semibold text-rose-200">
                          Kesinti: −{mask(ik.netDeducted)} TL
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-start gap-2 rounded-xl bg-white/10 border border-white/20 px-3 py-2 text-[10px] text-sky-100 leading-snug">
                <Info size={13} className="text-sky-200 shrink-0 mt-0.5" />
                <span>
                  Girilen brüt tutar üzerinden yasal kesintiler (SGK %14, İşsizlik %1, Gelir Vergisi, Damga %0,759) hesaplanır ve kalan <strong className="text-white">net tutar</strong> maaşa eklenir.
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {CASH_SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setCashName(s)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition active:scale-95 ${
                      cashName === s
                        ? 'bg-white text-primary border-white font-semibold'
                        : 'bg-white/15 border-white/25 text-white hover:bg-white/20'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={cashName}
                  onChange={(e) => setCashName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addCash();
                    }
                  }}
                  placeholder="Yardım adı (ör. Bayram Harçlığı)"
                  className="flex-1 min-w-0 bg-white/15 text-white placeholder:text-white/50 border border-white/25 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-white/30 focus:border-white"
                />
                <div className="relative w-28 shrink-0">
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    value={cashAmount}
                    onChange={(e) => setCashAmount(e.target.value)}
                    onBlur={() => {
                      const n = Number(cashAmount.replace(',', '.'));
                      if (cashAmount.trim() !== '' && (isNaN(n) || n <= 0)) setCashAmount('');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addCash();
                      }
                    }}
                    placeholder="0"
                    className="num w-full bg-white/15 text-white placeholder:text-white/50 border border-white/25 rounded-xl pl-3 pr-8 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-white/30 focus:border-white"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-white/80">TL</span>
                </div>
                <button
                  type="button"
                  onClick={addCash}
                  className="p-2.5 rounded-xl bg-white text-primary active:scale-95 transition shrink-0 shadow-sm"
                  aria-label="Nakit sosyal yardım ekle"
                >
                  <Plus size={18} />
                </button>
              </div>

              {result.cashSocialBreakdowns.length > 0 && (
                <ul className="space-y-2">
                  {result.cashSocialBreakdowns.map((cb) => (
                    <li
                      key={cb.id}
                      className="rounded-xl bg-white/10 border border-white/20 px-3 py-2.5 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-white truncate">
                          {cb.name}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="num text-xs font-bold text-white">
                            Brüt: {mask(cb.grossAmount)} TL
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              onChangeCash(cashItems.filter((x) => x.id !== cb.id))
                            }
                            className="text-rose-200 hover:text-white p-0.5"
                            aria-label={`${cb.name} sil`}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-sky-100">
                        <span className="num">
                          Kesinti: −{mask(cb.totalDeductions)} TL
                        </span>
                        <span className="num font-semibold text-emerald-200">
                          Net Katkı: +{mask(cb.netAdded)} TL
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
