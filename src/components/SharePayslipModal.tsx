import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Download, Share2, Copy, Check } from 'lucide-react';
import type { PayrollResult } from '@/lib/payroll';
import { daysInMonth, fmtTL } from '@/lib/storage';

interface Props {
  year: number;
  month: number;
  monthLabel: string;
  result: PayrollResult;
  privacyOn: boolean;
  onClose: () => void;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function renderSummaryBlob(
  monthLabel: string,
  totalWorkedHours: number,
  normalHours: number,
  overtimeHours: number,
  totalGrossText: string,
  totalDeductionsText: string,
  netSalaryText: string,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    const W = 960;
    const H = 1080;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      resolve(null);
      return;
    }

    // Surface background
    ctx.fillStyle = '#F4F7FA';
    ctx.fillRect(0, 0, W, H);

    // Card shadow & white body
    const cx = 48;
    const cy = 48;
    const cw = W - 96;
    const ch = H - 96;

    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.12)';
    ctx.shadowBlur = 36;
    ctx.shadowOffsetY = 12;
    drawRoundedRect(ctx, cx, cy, cw, ch, 36);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.restore();

    // Clip card content
    ctx.save();
    drawRoundedRect(ctx, cx, cy, cw, ch, 36);
    ctx.clip();

    // Top Trabzonspor Bordo-Mavi header
    const headerH = 240;
    const grad = ctx.createLinearGradient(cx, cy, cx + cw, cy + headerH);
    grad.addColorStop(0, '#0077C8');
    grad.addColorStop(0.54, '#0068AD');
    grad.addColorStop(1, '#6D1D3A');
    ctx.fillStyle = grad;
    ctx.fillRect(cx, cy, cw, headerH);

    // Claret bottom border accent on header
    ctx.fillStyle = '#8A1538';
    ctx.fillRect(cx, cy + headerH - 10, cw, 10);

    // Header text
    ctx.fillStyle = '#E0F2FE';
    ctx.font = '600 22px Inter, system-ui, -apple-system, sans-serif';
    ctx.fillText('MESAİ VE BORDRO TAKİP', cx + 44, cy + 68);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 46px Inter, system-ui, -apple-system, sans-serif';
    ctx.fillText('Bordro Özeti', cx + 44, cy + 128);

    ctx.fillStyle = '#E0F2FE';
    ctx.font = '600 28px Inter, system-ui, -apple-system, sans-serif';
    ctx.fillText(monthLabel, cx + 44, cy + 178);

    // Top right pill
    const pillW = 248;
    const pillH = 44;
    const pillX = cx + cw - 44 - pillW;
    const pillY = cy + 44;
    drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 22);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 18px Inter, system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('DİJİTAL BORDRO', pillX + pillW / 2, pillY + 29);
    ctx.textAlign = 'left';

    // Rows
    const rows = [
      {
        label: 'Dönem',
        sub: 'Aylık bordro hesaplama dönemi',
        value: monthLabel,
        color: '#0F172A',
      },
      {
        label: 'Toplam Çalışma / Mesai Saati',
        sub: `Normal: ${normalHours.toFixed(1)}s · Fazla Mesai: ${overtimeHours.toFixed(1)}s`,
        value: `${totalWorkedHours.toFixed(1)} saat`,
        color: '#0077C8',
      },
      {
        label: 'Toplam Brüt Kazanç',
        sub: 'Normal, ikramiye, mesai ve yardımlar',
        value: `${totalGrossText} TL`,
        color: '#059669',
      },
      {
        label: 'Toplam Kesinti',
        sub: 'SGK, vergi, sendika ve kişisel kesintiler',
        value: `−${totalDeductionsText} TL`,
        color: '#EF4444',
      },
    ];

    let ry = cy + headerH + 34;
    rows.forEach((row, index) => {
      ctx.fillStyle = '#334155';
      ctx.font = '600 25px Inter, system-ui, -apple-system, sans-serif';
      ctx.fillText(row.label, cx + 44, ry + 34);

      ctx.fillStyle = '#94A3B8';
      ctx.font = '400 20px Inter, system-ui, -apple-system, sans-serif';
      ctx.fillText(row.sub, cx + 44, ry + 66);

      ctx.fillStyle = row.color;
      ctx.font = '700 28px Inter, system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(row.value, cx + cw - 44, ry + 48);
      ctx.textAlign = 'left';

      if (index < rows.length - 1) {
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx + 44, ry + 96);
        ctx.lineTo(cx + cw - 44, ry + 96);
        ctx.stroke();
      }
      ry += 116;
    });

    // Net Salary Bordo Banner
    const netX = cx + 36;
    const netY = ry + 18;
    const netW = cw - 72;
    const netH = 166;
    const netGrad = ctx.createLinearGradient(netX, netY, netX + netW, netY + netH);
    netGrad.addColorStop(0, '#6D1D3A');
    netGrad.addColorStop(1, '#8A1538');
    drawRoundedRect(ctx, netX, netY, netW, netH, 24);
    ctx.fillStyle = netGrad;
    ctx.fill();

    ctx.fillStyle = '#F3D6E0';
    ctx.font = '600 22px Inter, system-ui, -apple-system, sans-serif';
    ctx.fillText('ELE GEÇECEK NET MAAŞ', netX + 34, netY + 52);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 54px Inter, system-ui, -apple-system, sans-serif';
    ctx.fillText(`${netSalaryText} TL`, netX + 34, netY + 124);

    // Footer
    ctx.fillStyle = '#94A3B8';
    ctx.font = '500 18px Inter, system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      `Mesai ve Bordro Takip · ${new Date().toLocaleDateString('tr-TR')}`,
      cx + cw / 2,
      cy + ch - 28,
    );

    ctx.restore();
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

export default function SharePayslipModal({
  year,
  month,
  monthLabel,
  result,
  privacyOn,
  onClose,
}: Props) {
  const [copied, setCopied] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const mask = (n: number) => (privacyOn ? '••••••' : fmtTL(n));

  const normalHours = Math.max(0, (daysInMonth(year, month) - result.unpaidDays) * 7.5);
  const totalWorkedHours = normalHours + result.overtimeHours;

  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, []);

  const showStatus = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(null), 3000);
  };

  const buildShareText = () =>
    [
      `Mesai ve Bordro Takip — ${monthLabel}`,
      `Çalışma / Mesai: ${totalWorkedHours.toFixed(1)} saat (Normal: ${normalHours.toFixed(1)}s, FM: ${result.overtimeHours.toFixed(1)}s)`,
      `Toplam Brüt: ${mask(result.totalGross)} TL`,
      `Toplam Kesinti: −${mask(result.totalDeductions)} TL`,
      `Ele Geçecek Net Maaş: ${mask(result.netSalary)} TL`,
    ].join('\n');

  const createPngBlob = () =>
    renderSummaryBlob(
      monthLabel,
      totalWorkedHours,
      normalHours,
      result.overtimeHours,
      mask(result.totalGross),
      mask(result.totalDeductions),
      mask(result.netSalary),
    );

  const handleDownloadPng = async () => {
    setBusy(true);
    try {
      const blob = await createPngBlob();
      if (!blob) {
        showStatus('Görsel oluşturulamadı.');
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `bordro-ozeti-${year}-${String(month + 1).padStart(2, '0')}.png`;
      a.click();
      URL.revokeObjectURL(url);
      showStatus('Bordro özeti PNG olarak indirildi.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(buildShareText());
      setCopied(true);
      showStatus('Özet metni panoya kopyalandı.');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      showStatus('Metin kopyalanamadı.');
    }
  };

  const handleShare = async () => {
    setBusy(true);
    try {
      const text = buildShareText();
      const blob = await createPngBlob();

      if (navigator.share) {
        if (blob) {
          const file = new File(
            [blob],
            `bordro-ozeti-${year}-${String(month + 1).padStart(2, '0')}.png`,
            { type: 'image/png' },
          );
          if (navigator.canShare && navigator.canShare({ files: [file] })) {
            await navigator.share({
              title: `${monthLabel} Bordro Özeti`,
              text,
              files: [file],
            });
            return;
          }
        }
        await navigator.share({
          title: `${monthLabel} Bordro Özeti`,
          text,
        });
        return;
      }

      await navigator.clipboard.writeText(text);
      setCopied(true);
      showStatus('Paylaşım için özet metni kopyalandı.');
      setTimeout(() => setCopied(false), 2500);
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        await handleCopyText();
      }
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div data-app-portal="true" className="fixed inset-0 z-[100000] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="absolute inset-0 bg-slate-900/60 animate-fade-in" onClick={onClose} />
      <div className="relative w-full max-w-md bg-surface rounded-t-2xl sm:rounded-2xl max-h-[92vh] overflow-y-auto animate-sheet-up shadow-2xl">
        <div className="sticky top-0 z-10 bg-surface/95 backdrop-blur px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <div>
            <p className="text-sm font-bold text-slate-900">Görsel Bordro Özeti</p>
            <p className="text-[11px] text-slate-400">PNG olarak kaydedin veya doğrudan paylaşın</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-slate-100 text-slate-500"
            aria-label="Kapat"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {/* Preview Receipt Card */}
          <div className="bg-card rounded-2xl shadow-lg overflow-hidden border border-slate-200">
            <div
              className="px-4 py-4 text-white border-b-4 border-claret"
              style={{ background: 'linear-gradient(135deg, #0077C8 0%, #0068AD 54%, #6D1D3A 100%)' }}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-sky-100 font-semibold">
                    Mesai ve Bordro Takip
                  </p>
                  <h3 className="text-lg font-bold mt-0.5">Bordro Özeti</h3>
                  <p className="text-xs text-sky-100 font-medium mt-0.5">{monthLabel}</p>
                </div>
                <span className="rounded-full border border-white/30 bg-white/15 px-2.5 py-1 text-[9px] font-bold tracking-wide">
                  DİJİTAL BORDRO
                </span>
              </div>
            </div>

            <div className="px-4 py-2 divide-y divide-slate-100 text-xs">
              <div className="flex items-center justify-between py-2.5">
                <span className="text-slate-600 font-medium">Dönem</span>
                <span className="font-bold text-slate-900">{monthLabel}</span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <div>
                  <p className="text-slate-600 font-medium">Toplam Çalışma / Mesai Saati</p>
                  <p className="num text-[10px] text-slate-400">
                    Normal: {normalHours.toFixed(1)}s · Fazla Mesai: {result.overtimeHours.toFixed(1)}s
                  </p>
                </div>
                <span className="num font-bold text-primary shrink-0">
                  {totalWorkedHours.toFixed(1)} saat
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-slate-600 font-medium">Toplam Brüt</span>
                <span className="num font-bold text-gain">{mask(result.totalGross)} TL</span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-slate-600 font-medium">Toplam Kesinti</span>
                <span className="num font-bold text-loss">−{mask(result.totalDeductions)} TL</span>
              </div>
            </div>

            <div
              className="mx-3 mb-3 rounded-xl px-4 py-3.5 text-white"
              style={{ background: 'linear-gradient(135deg, #6D1D3A 0%, #8A1538 100%)' }}
            >
              <p className="text-[10px] uppercase tracking-wide text-claret-light font-semibold">
                Ele Geçecek Net Maaş
              </p>
              <p className="num text-2xl font-bold mt-0.5">{mask(result.netSalary)} TL</p>
            </div>
          </div>

          {statusMsg && (
            <p className="text-center text-xs font-medium text-gain animate-fade-in">{statusMsg}</p>
          )}

          {/* Action buttons */}
          <div className="space-y-2 safe-bottom">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleDownloadPng}
                className="flex items-center justify-center gap-1.5 bg-primary text-white rounded-xl py-3 text-xs font-semibold active:scale-[0.98] transition shadow-sm disabled:opacity-60"
              >
                <Download size={15} /> Resim İndir (PNG)
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleShare}
                className="flex items-center justify-center gap-1.5 bg-claret text-white rounded-xl py-3 text-xs font-semibold active:scale-[0.98] transition shadow-sm disabled:opacity-60"
              >
                <Share2 size={15} /> Paylaş (WhatsApp)
              </button>
            </div>
            <button
              type="button"
              onClick={handleCopyText}
              className="w-full flex items-center justify-center gap-1.5 bg-card border border-slate-200 text-slate-700 rounded-xl py-2.5 text-xs font-medium active:scale-[0.98] transition"
            >
              {copied ? <Check size={14} className="text-gain" /> : <Copy size={14} />}
              {copied ? 'Metin Kopyalandı' : 'Özet Metnini Kopyala'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
