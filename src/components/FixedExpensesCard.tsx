import { useState } from 'react';
import { ChevronDown, Plus, Receipt, Trash2 } from 'lucide-react';
import type { FixedExpense } from '@/lib/types';
import { fmtTL } from '@/lib/storage';

interface Props {
  expenses: FixedExpense[];
  onChange: (next: FixedExpense[]) => void;
  netSalary: number;
  privacyOn: boolean;
}

export default function FixedExpensesCard({ expenses, onChange, netSalary, privacyOn }: Props) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');

  const mask = (n: number) => (privacyOn ? '••••••' : fmtTL(n));

  const totalExpenses = expenses.reduce((sum, item) => sum + (item.amount || 0), 0);
  const freeCash = netSalary - totalExpenses;

  const addExpense = () => {
    const parsed = Number(amount.replace(',', '.'));
    if (!parsed || parsed <= 0) return;
    const trimmed = name.trim();
    const item: FixedExpense = {
      id: crypto.randomUUID(),
      name: trimmed || 'Sabit Gider',
      amount: parsed,
    };
    onChange([...expenses, item]);
    setName('');
    setAmount('');
  };

  const removeExpense = (id: string) => {
    onChange(expenses.filter((item) => item.id !== id));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addExpense();
    }
  };

  return (
    <section className="card-signature rounded-2xl shadow-sm overflow-hidden mt-3 text-white">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-4 py-3.5 text-left active:bg-white/10 transition"
        aria-expanded={open}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-white/15 text-white flex items-center justify-center shrink-0">
            <Receipt size={16} />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-white">Kişisel Sabit Giderler</p>
            <p className="text-[10px] text-sky-100 mt-0.5 truncate">
              {expenses.length > 0 ? (
                <>
                  {expenses.length} kalem · Toplam:{' '}
                  <span className="num font-semibold text-rose-200">−{mask(totalExpenses)} TL</span>
                </>
              ) : (
                'Kredi, kira, BES, fatura gibi ödemelerinizi ekleyin'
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
          <div className="flex gap-2">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Adı (ör. Kira, Kredi, BES)"
              className="flex-1 min-w-0 bg-white/15 text-white placeholder:text-white/50 border border-white/25 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-white/30 focus:border-white"
            />
            <div className="relative w-28 shrink-0">
              <input
                type="number"
                inputMode="decimal"
                min="0"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                onBlur={() => {
                  const n = Number(amount.replace(',', '.'));
                  if (amount.trim() !== '' && (isNaN(n) || n <= 0)) setAmount('');
                }}
                onKeyDown={handleKeyDown}
                placeholder="0"
                className="num w-full bg-white/15 text-white placeholder:text-white/50 border border-white/25 rounded-xl pl-3 pr-8 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-white/30 focus:border-white"
              />
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-white/80">TL</span>
            </div>
            <button
              type="button"
              onClick={addExpense}
              className="p-2.5 rounded-xl bg-white text-claret active:scale-95 transition shrink-0 shadow-sm"
              aria-label="Sabit gider ekle"
            >
              <Plus size={18} />
            </button>
          </div>

          {expenses.length > 0 ? (
            <ul className="space-y-1.5">
              {expenses.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between bg-white/10 border border-white/15 rounded-xl px-3 py-2 text-xs"
                >
                  <span className="font-medium text-white truncate pr-2">{item.name}</span>
                  <span className="flex items-center gap-2.5 shrink-0">
                    <span className="num font-semibold text-rose-200">−{mask(item.amount)} TL</span>
                    <button
                      type="button"
                      onClick={() => removeExpense(item.id)}
                      className="text-rose-200 hover:text-white p-0.5 transition"
                      aria-label={`${item.name} giderini sil`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[11px] text-sky-100 leading-relaxed">
              Eklediğiniz sabit giderler kaydedilir ve her ay net maaşınızdan düşülerek cebinizde kalan serbest tutar hesaplanır.
            </p>
          )}

          <div className="border-t border-white/20 pt-2.5 space-y-1.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-sky-100">Ele Geçecek Net Tutar</span>
              <span className="num font-semibold text-white">{mask(netSalary)} TL</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sky-100">Kişisel Sabit Giderler</span>
              <span className="num font-semibold text-rose-200">
                {totalExpenses > 0 ? `−${mask(totalExpenses)} TL` : `${mask(0)} TL`}
              </span>
            </div>
          </div>
        </div>
      )}

      {(open || expenses.length > 0) && (
        <div className="bg-black/20 border-t border-white/20 text-white px-4 py-3.5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] uppercase tracking-wide text-sky-100 font-medium">
                Cebinizde Kalan Serbest Para
              </p>
              <p className={`num text-xl font-bold mt-0.5 ${!privacyOn && freeCash < 0 ? 'text-rose-200' : 'text-white'}`}>
                {mask(freeCash)} TL
              </p>
            </div>
            <div className="text-right text-[11px] space-y-0.5 text-sky-100 shrink-0">
              <p className="num">Net: {mask(netSalary)} TL</p>
              <p className="num">
                Gider: {totalExpenses > 0 ? `−${mask(totalExpenses)}` : mask(0)} TL
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
