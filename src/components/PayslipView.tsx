import type { PayrollLine, PayrollResult } from '@/lib/payroll';
import { fmtTL } from '@/lib/storage';

const GROSS_LABELS = new Set([
  'Normal Çalışma Brütü',
  'Sabit İkramiye Brütü',
  'Fazla Mesai Brüt Toplamı',
  'Gece Vardiyası Farkı',
  'Çocuk Yardımı',
  'Yakacak Yardımı (Brüt)',
  'Diğer Sabit Yardımlar (Brüt)',
  'Nakit Sosyal Yardımlar (Brüt)',
  'Ayni Yardımlar (Brüt)',
  'TİS Geriye Dönük Fark (Brüt)',
  'Günlük Ek Ödemeler (Brüt)',
  'TOPLAM BRÜT KAZANÇ',
]);

const LEGAL_LABELS = new Set([
  'SGK İşçi Payı (%14)',
  'İşsizlik Sig. İşçi Payı (%1)',
  'Sendika Aidatı',
  'Gelir Vergisi',
  'Damga Vergisi (%0,759)',
  'Asgari Ücret Vergi İstisnası',
]);

function isLegalLine(label: string): boolean {
  return LEGAL_LABELS.has(label) || label.startsWith('Damga Vergisi');
}

function Line({ label, detail, amount, kind }: PayrollLine) {
  if (kind === 'total') {
    return (
      <div className="flex items-center justify-between py-2.5 border-y border-primary/15 mt-1">
        <span className="text-sm font-bold text-slate-900">{label}</span>
        <span className="num text-sm font-bold text-primary">{fmtTL(amount)} TL</span>
      </div>
    );
  }
  const isDeduction = kind === 'deduction';
  return (
    <div className="flex items-start justify-between py-2">
      <div className="min-w-0 pr-3">
        <p className={`text-xs ${isDeduction ? 'text-slate-700' : 'text-slate-800'} font-medium`}>{label}</p>
        {detail && <p className="text-[10px] text-slate-400 mt-0.5">{detail}</p>}
      </div>
      <span className={`num text-xs font-semibold shrink-0 ${isDeduction ? 'text-loss' : 'text-gain'}`}>
        {isDeduction ? '\u2212' : ''}{fmtTL(Math.abs(amount))} TL
      </span>
    </div>
  );
}

function TaxBracketNote({ result }: { result: PayrollResult }) {
  const extra = result.incomeTax - result.taxBase * 0.15;
  const isExtra = extra > 0.01;
  return (
    <div className="my-1.5 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-amber-800">Vergi Dilimi Kaynaklı Ekstra Kesinti</span>
        <span className={`num text-xs font-bold shrink-0 ${isExtra ? 'text-loss' : 'text-gain'}`}>
          {isExtra ? `\u2212${fmtTL(extra)} TL` : '0 TL'}
        </span>
      </div>
      <p className="text-[10px] text-amber-700/90 mt-0.5 leading-snug">
        {isExtra
          ? 'Maaşınız %15 yerine üst vergi diliminden vergilendirildiği için oluşan ekstra vergi yüküdür.'
          : 'İlk dilim (%15) — ekstra dilim kesintisi yok.'}
      </p>
    </div>
  );
}

function GroupCard({ title, accent, lines, result }: { title: string; accent: 'blue' | 'claret' | 'slate'; lines: PayrollLine[]; result: PayrollResult }) {
  const accentClasses = {
    blue: 'border-primary text-primary',
    claret: 'border-claret text-claret',
    slate: 'border-slate-500 text-slate-700',
  }[accent];
  return (
    <section className={`bg-card rounded-2xl shadow-sm border-l-4 ${accentClasses.split(' ')[0]} overflow-hidden`}>
      <div className="px-4 py-3 border-b border-slate-100">
        <h3 className={`text-xs font-bold ${accentClasses.split(' ')[1]}`}>{title}</h3>
      </div>
      <div className="px-4 py-1">
        {lines.map((line, index) => (
          <div key={`${line.label}-${index}`}>
            <Line {...line} />
            {line.label === 'Gelir Vergisi' && <TaxBracketNote result={result} />}
          </div>
        ))}
      </div>
    </section>
  );
}

function DonutChart({ result }: { result: PayrollResult }) {
  const gross = Math.max(result.totalGross, 1);
  const net = Math.max(result.netSalary, 0);
  const tax = Math.max(result.incomeTax + result.stampTax - result.taxExemption, 0);
  const social = Math.max(result.sgk + result.unemployment + result.unionDeduction, 0);
  const other = Math.max(result.totalGross - net - tax - social, 0);
  const netPct = Math.min(100, (net / gross) * 100);
  const taxPct = Math.min(100 - netPct, (tax / gross) * 100);
  const socialPct = Math.min(100 - netPct - taxPct, (social / gross) * 100);
  const taxEnd = netPct + taxPct;
  const socialEnd = taxEnd + socialPct;
  const gradient = `conic-gradient(#0077C8 0 ${netPct}%, #8A1538 ${netPct}% ${taxEnd}%, #64748B ${taxEnd}% ${socialEnd}%, #CBD5E1 ${socialEnd}% 100%)`;
  const legend = [
    { label: 'Ele Geçen Net Maaş', value: net, color: '#0077C8' },
    { label: 'Vergi Kesintileri', value: tax, color: '#8A1538' },
    { label: 'SGK ve Sendika', value: social, color: '#64748B' },
    { label: 'Diğer kişisel kesintiler', value: other, color: '#CBD5E1' },
  ];

  return (
    <section className="bg-card rounded-2xl shadow-sm p-4">
      <div className="flex items-center justify-between mb-3">
        <div>
          <h3 className="text-xs font-bold text-slate-800">Brüt Kazanç Dağılımı</h3>
          <p className="text-[10px] text-slate-400 mt-0.5">Toplam brüt üzerinden yüzdelik görünüm</p>
        </div>
        <span className="num text-xs font-semibold text-slate-500">{fmtTL(result.totalGross)} TL</span>
      </div>
      <div className="flex items-center gap-4">
        <div className="relative w-28 h-28 rounded-full shrink-0" style={{ background: gradient }}>
          <div className="absolute inset-[18px] rounded-full bg-card flex items-center justify-center text-center">
            <div>
              <p className="text-[9px] text-slate-400">Net</p>
              <p className="num text-xs font-bold text-primary">{gross > 1 ? `${Math.round(netPct)}%` : '0%'}</p>
            </div>
          </div>
        </div>
        <div className="space-y-2 min-w-0 flex-1">
          {legend.map((item) => (
            <div key={item.label} className="flex items-center justify-between gap-2 text-[10px]">
              <span className="flex items-center gap-1.5 min-w-0 text-slate-600">
                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                <span className="truncate">{item.label}</span>
              </span>
              <span className="num shrink-0 font-semibold text-slate-700">{Math.round((item.value / gross) * 100)}%</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export default function PayslipView({ result }: { result: PayrollResult }) {
  const grossLines = result.lines.filter((line) => GROSS_LABELS.has(line.label));
  const legalLines = result.lines.filter((line) => isLegalLine(line.label));
  const personalLines = result.lines.filter((line) => !GROSS_LABELS.has(line.label) && !isLegalLine(line.label));

  return (
    <div className="space-y-3">
      <GroupCard title="1. Brüt Kazançlar" accent="blue" lines={grossLines} result={result} />
      <GroupCard title="2. Vergi ve Yasal Kesintiler" accent="claret" lines={legalLines} result={result} />
      <section className="bg-card rounded-2xl shadow-sm border-l-4 border-slate-500 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100">
          <h3 className="text-xs font-bold text-slate-700">3. Kişisel Kesintiler ve Net Sonuç</h3>
        </div>
        <div className="px-4 py-1">
          {personalLines.map((line, index) => <Line key={`${line.label}-${index}`} {...line} />)}
        </div>
        <div className="bg-claret text-white px-4 py-4 mt-1">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[11px] uppercase tracking-wide text-claret-light font-medium">Ele Geçecek Net Tutar</p>
              <p className="num text-2xl font-bold mt-0.5">{fmtTL(result.netSalary)} TL</p>
            </div>
            <div className="text-right text-[11px] space-y-0.5 text-slate-200">
              <p className="num">Brüt: {fmtTL(result.totalGross)} TL</p>
              <p className="num">Kesinti: {fmtTL(result.totalDeductions)} TL</p>
            </div>
          </div>
        </div>
      </section>
      <DonutChart result={result} />
    </div>
  );
}
