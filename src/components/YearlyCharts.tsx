import { useEffect, useState } from 'react';
import { BarChart3, PieChart } from 'lucide-react';
import type { PayrollResult } from '@/lib/payroll';
import { MONTH_NAMES, fmtTL } from '@/lib/storage';

const SHORT_MONTHS = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];

interface Props {
  year: number;
  months: PayrollResult[];
  privacyOn: boolean;
  showBarChart?: boolean;
}

export default function YearlyCharts({ year, months, privacyOn, showBarChart = true }: Props) {
  const mask = (n: number) => (privacyOn ? '••••••' : fmtTL(n));

  const findDefaultMonth = () => {
    const now = new Date();
    if (year === now.getFullYear() && months[now.getMonth()]?.totalGross > 0) {
      return now.getMonth();
    }
    for (let i = 11; i >= 0; i--) {
      if (months[i]?.totalGross > 0) return i;
    }
    return null;
  };

  const [selectedMonth, setSelectedMonth] = useState<number | null>(findDefaultMonth);

  useEffect(() => {
    setSelectedMonth(findDefaultMonth());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [year]);

  const maxBarValue = Math.max(
    ...months.map((r) => Math.max(r.netSalary + r.netDeductions, r.overtimeGross)),
    1,
  );
  const hasAnyData = months.some((r) => r.totalGross > 0);
  const selected = selectedMonth !== null ? months[selectedMonth] : null;

  // Yearly totals for distribution donut chart
  let totalGross = 0;
  let totalNet = 0;
  let totalSgk = 0;
  let totalTax = 0;
  for (const r of months) {
    totalGross += r.totalGross;
    totalNet += Math.max(r.netSalary + r.netDeductions, 0);
    totalSgk += Math.max(r.sgk + r.unemployment, 0);
    totalTax += Math.max(r.incomeTax + r.stampTax - r.taxExemption, 0);
  }
  const totalOther = Math.max(totalGross - totalNet - totalSgk - totalTax, 0);

  const denom = Math.max(totalGross, 1);
  const netPct = hasAnyData ? Math.min(100, (totalNet / denom) * 100) : 0;
  const sgkPct = hasAnyData ? Math.min(100 - netPct, (totalSgk / denom) * 100) : 0;
  const taxPct = hasAnyData ? Math.min(100 - netPct - sgkPct, (totalTax / denom) * 100) : 0;
  const otherPct = hasAnyData ? Math.max(0, 100 - netPct - sgkPct - taxPct) : 0;

  const sgkEnd = netPct + sgkPct;
  const taxEnd = sgkEnd + taxPct;
  const gradient = hasAnyData
    ? `conic-gradient(#0077C8 0 ${netPct}%, #64748B ${netPct}% ${sgkEnd}%, #8A1538 ${sgkEnd}% ${taxEnd}%, #CBD5E1 ${taxEnd}% 100%)`
    : 'conic-gradient(#E2E8F0 0 100%)';

  const distItems = [
    { label: 'Ele Geçen Net Maaş', value: totalNet, pct: netPct, color: '#0077C8' },
    { label: 'SGK ve İşsizlik', value: totalSgk, pct: sgkPct, color: '#64748B' },
    { label: 'Gelir ve Damga Vergisi', value: totalTax, pct: taxPct, color: '#8A1538' },
    ...(totalOther > 0.5
      ? [{ label: 'Sendika ve Diğer Kesintiler', value: totalOther, pct: otherPct, color: '#CBD5E1' }]
      : []),
  ];

  return (
    <div className="px-4 pt-4 space-y-3">
      {/* 1. Aylık Net Kazanç ve Fazla Mesai Grafiği */}
      {showBarChart && (
      <section className="bg-card rounded-2xl shadow-sm p-4 border-l-4 border-primary">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-primary-light text-primary flex items-center justify-center shrink-0">
              <BarChart3 size={15} />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs font-bold text-slate-900 truncate">Aylık Net Kazanç ve Fazla Mesai</h3>
              <p className="text-[10px] text-slate-400">Karşılaştırma için ay sütununa dokunun</p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 text-[10px] text-slate-500 shrink-0">
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-sm bg-primary inline-block" />
              Net
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-sm bg-accent inline-block" />
              Mesai
            </span>
          </div>
        </div>

        {/* Bars */}
        <div className="grid grid-cols-12 gap-0.5 pt-2 pb-1">
          {months.map((r, m) => {
            const earnedNet = r.netSalary + r.netDeductions;
            const netHeight = earnedNet > 0 ? Math.max(4, (earnedNet / maxBarValue) * 100) : 0;
            const otHeight = r.overtimeGross > 0 ? Math.max(4, (r.overtimeGross / maxBarValue) * 100) : 0;
            const isSelected = selectedMonth === m;
            return (
              <button
                key={m}
                type="button"
                onClick={() => setSelectedMonth((prev) => (prev === m ? null : m))}
                className={`flex flex-col items-center rounded-lg py-1 px-0.5 transition active:scale-95 ${
                  isSelected ? 'bg-primary-light/80 ring-1 ring-primary/30' : 'hover:bg-slate-50'
                }`}
                aria-label={`${MONTH_NAMES[m]} ${year} detayı`}
              >
                <div className="h-24 w-full flex items-end justify-center gap-[2px] px-0.5">
                  <div
                    className={`w-1.5 rounded-t transition-all ${
                      earnedNet > 0 ? 'bg-primary' : 'bg-slate-100 h-1'
                    }`}
                    style={earnedNet > 0 ? { height: `${netHeight}%` } : undefined}
                  />
                  <div
                    className={`w-1.5 rounded-t transition-all ${
                      r.overtimeGross > 0 ? 'bg-accent' : 'bg-slate-100 h-1'
                    }`}
                    style={r.overtimeGross > 0 ? { height: `${otHeight}%` } : undefined}
                  />
                </div>
                <span
                  className={`mt-1.5 text-[9px] font-medium ${
                    isSelected ? 'text-primary font-bold' : 'text-slate-400'
                  }`}
                >
                  {SHORT_MONTHS[m]}
                </span>
              </button>
            );
          })}
        </div>

        {/* Selected month tooltip/detail panel */}
        {selected && selectedMonth !== null ? (
          <div className="mt-2.5 rounded-xl bg-slate-50 border border-slate-100 px-3 py-2.5">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-bold text-slate-900">
                {MONTH_NAMES[selectedMonth]} {year}
              </span>
              <span className="num text-[10px] font-semibold text-primary">
                {selected.overtimeHours.toFixed(1)} saat fazla mesai
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="flex items-center justify-between bg-white rounded-lg px-2.5 py-1.5 border border-slate-100">
                <span className="text-slate-500">Net Maaş</span>
                <span className="num font-bold text-primary">{mask(selected.netSalary + selected.netDeductions)} TL</span>
              </div>
              <div className="flex items-center justify-between bg-white rounded-lg px-2.5 py-1.5 border border-slate-100">
                <span className="text-slate-500">Fazla Mesai</span>
                <span className="num font-bold text-amber-600">{mask(selected.overtimeGross)} TL</span>
              </div>
            </div>
          </div>
        ) : (
          <p className="mt-2 text-center text-[10px] text-slate-400">
            {hasAnyData
              ? 'Tutarları görmek için yukarıdaki ay sütunlarından birine dokunun.'
              : 'Bu yıl için grafik verisi henüz oluşmadı.'}
          </p>
        )}
      </section>
      )}

      {/* 2. Yıllık Kesinti ve Net Kazanç Dağılımı */}
      <section className="bg-card rounded-2xl shadow-sm p-4 border-l-4 border-claret">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-claret-light text-claret flex items-center justify-center shrink-0">
              <PieChart size={15} />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs font-bold text-slate-900 truncate">Yıllık Kesinti ve Net Kazanç Dağılımı</h3>
              <p className="text-[10px] text-slate-400">Toplam brüt kazanç üzerinden oran ve tutar</p>
            </div>
          </div>
          <span className="num text-xs font-semibold text-slate-600 shrink-0">
            {mask(totalGross)} TL
          </span>
        </div>

        <div className="flex items-center gap-4">
          <div className="relative w-28 h-28 rounded-full shrink-0" style={{ background: gradient }}>
            <div className="absolute inset-[18px] rounded-full bg-card flex items-center justify-center text-center">
              <div>
                <p className="text-[9px] text-slate-400">Net Oran</p>
                <p className="num text-xs font-bold text-primary">
                  {hasAnyData ? `%${Math.round(netPct)}` : '%0'}
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-2 min-w-0 flex-1">
            {distItems.map((item) => (
              <div key={item.label} className="text-[10px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 min-w-0 text-slate-600">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                    <span className="truncate">{item.label}</span>
                  </span>
                  <span className="num shrink-0 font-bold text-slate-800">
                    %{item.pct.toFixed(1)}
                  </span>
                </div>
                <p className="num text-[10px] text-slate-400 pl-3.5">
                  {mask(item.value)} TL
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
