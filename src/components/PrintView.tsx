import type { PayrollResult } from '@/lib/payroll';
import { fmtTL } from '@/lib/storage';

interface Props {
  result: PayrollResult;
  monthLabel: string;
}

export default function PrintView({ result, monthLabel }: Props) {
  return (
    <div className="print-root" style={{ fontFamily: 'Inter, system-ui, sans-serif', color: '#0f172a', padding: '32px', maxWidth: '640px', margin: '0 auto' }}>
      <div style={{ borderBottom: '3px solid #0077C8', paddingBottom: '12px', marginBottom: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <div style={{ fontSize: '18px', fontWeight: 700, color: '#0077C8' }}>BORDRO FİŞİ</div>
          <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>{monthLabel}</div>
        </div>
        <div style={{ fontSize: '10px', color: '#94a3b8', textAlign: 'right' }}>
          Mesai ve Bordro Takip
          <br />
          {new Date().toLocaleDateString('tr-TR')}
        </div>
      </div>

      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
        <tbody>
          {result.lines
            .filter((l) => l.kind !== 'net')
            .map((l, i) => {
              const isTotal = l.kind === 'total';
              return (
                <tr key={`${l.label}-${i}`} style={{ background: isTotal ? '#E0F0FB' : undefined, borderBottom: '1px solid #e2e8f0' }}>
                  <td style={{ padding: '7px 8px', fontWeight: isTotal ? 700 : 500 }}>
                    {l.label}
                    {l.detail && <span style={{ color: '#94a3b8', fontSize: '10px', marginLeft: '6px' }}>{l.detail}</span>}
                  </td>
                  <td style={{ padding: '7px 8px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: isTotal ? 700 : 600, color: l.kind === 'deduction' ? '#EF4444' : l.kind === 'total' ? '#0077C8' : '#0f172a', whiteSpace: 'nowrap' }}>
                    {l.kind === 'deduction' ? '\u2212' : ''}
                    {fmtTL(Math.abs(l.amount))} TL
                  </td>
                </tr>
              );
            })}
        </tbody>
      </table>

      <div style={{ marginTop: '16px', background: '#8A1538', color: '#fff', borderRadius: '10px', padding: '14px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.5px', color: '#F3D6E0' }}>Ele Geçecek Net Tutar</div>
          <div style={{ fontSize: '22px', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{fmtTL(result.netSalary)} TL</div>
        </div>
        <div style={{ textAlign: 'right', fontSize: '11px', color: '#F3D6E0', fontVariantNumeric: 'tabular-nums' }}>
          <div>Brüt: {fmtTL(result.totalGross)} TL</div>
          <div>Kesinti: {fmtTL(result.totalDeductions)} TL</div>
        </div>
      </div>

      <p style={{ marginTop: '20px', fontSize: '9px', color: '#94a3b8', textAlign: 'center' }}>
        Bu belge Mesai ve Bordro Takip uygulamasında hesaplanan tahmini değerleri gösterir; resmi bordro yerine geçmez.
      </p>
    </div>
  );
}
