import { useEffect, useState } from 'react';
import {
  RefreshCw,
  Globe,
  CheckCircle2,
  WifiOff,
  AlertCircle,
  ChevronDown,
  Copy,
  Check,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { DEFAULT_REMOTE_CONFIG_URL, DEFAULT_SETTINGS, type Settings } from '@/lib/types';
import { fmtTL } from '@/lib/storage';
import { formatStampRatePct, getStampRate } from '@/lib/payroll';
import { SAMPLE_REMOTE_CONFIG_JSON, syncRemoteLegislation } from '@/lib/remoteConfig';

interface Props {
  settings: Settings;
  onUpdateSettings: (patch: Partial<Settings>) => void;
  onNotify?: (ok: boolean, msg: string) => void;
}

export default function LegislationSettingsCard({ settings, onUpdateSettings, onNotify }: Props) {
  const [syncing, setSyncing] = useState(false);
  const [syncBanner, setSyncBanner] = useState<{
    tone: 'ok' | 'info' | 'warn' | 'err';
    text: string;
  } | null>(null);
  const [showRemoteAdvanced, setShowRemoteAdvanced] = useState(false);
  const [showSchema, setShowSchema] = useState(false);
  const [copiedSchema, setCopiedSchema] = useState(false);

  const stampPctNum = Math.round(getStampRate(settings) * 100 * 10000) / 10000;
  const [stampInput, setStampInput] = useState(String(stampPctNum));

  useEffect(() => {
    const currentParsed = Number(stampInput.replace(',', '.'));
    if (isNaN(currentParsed) || Math.abs(currentParsed - stampPctNum) > 0.00001) {
      setStampInput(String(stampPctNum));
    }
  }, [stampPctNum]);

  const activeYear = settings.legislationYear ?? 2026;
  const activePeriod = settings.legislationPeriod ?? String(activeYear);
  const minWageNet =
    settings.minWageNet !== undefined
      ? settings.minWageNet
      : Math.round(settings.minWage * 0.85 * 100) / 100;
  const autoSync = settings.remoteAutoSync ?? true;
  const remoteUrl = settings.remoteConfigUrl ?? DEFAULT_REMOTE_CONFIG_URL;

  const num = (v: string): number => {
    const n = Number(v.replace(',', '.'));
    return isNaN(n) || n < 0 ? 0 : n;
  };

  const manualPatch = (patch: Partial<Settings>) => {
    onUpdateSettings({
      ...patch,
      legislationSource: 'manual',
      legislationUpdatedAt: new Date().toISOString(),
    });
  };

  const handleMinWageGrossChange = (val: string) => {
    const gross = num(val);
    manualPatch({
      minWage: gross,
      minWageNet: Math.round(gross * 0.85 * 100) / 100,
    });
  };

  const handleStampInputChange = (val: string) => {
    setStampInput(val);
    const parsedPct = Number(val.replace(',', '.'));
    if (!isNaN(parsedPct) && parsedPct >= 0 && parsedPct <= 10) {
      manualPatch({ stampTaxRate: parsedPct / 100 });
    }
  };

  const handleManualSync = async () => {
    setSyncing(true);
    setSyncBanner(null);
    const result = await syncRemoteLegislation(settings, { manual: true });
    setSyncing(false);

    if (result.patch) {
      onUpdateSettings(result.patch);
    } else {
      onUpdateSettings({ lastRemoteCheckAt: result.checkedAt });
    }

    if (result.status === 'updated') {
      setSyncBanner({ tone: 'ok', text: result.message });
      onNotify?.(true, result.message);
    } else if (result.status === 'up_to_date') {
      setSyncBanner({ tone: 'info', text: result.message });
      onNotify?.(true, result.message);
    } else if (result.status === 'offline' || result.status === 'offline_fallback') {
      setSyncBanner({ tone: 'warn', text: result.message });
    } else {
      setSyncBanner({ tone: 'err', text: result.message });
      onNotify?.(false, result.message);
    }
  };

  const copySchema = async () => {
    try {
      await navigator.clipboard.writeText(SAMPLE_REMOTE_CONFIG_JSON);
      setCopiedSchema(true);
      setTimeout(() => setCopiedSchema(false), 2000);
    } catch {
      // clipboard unavailable
    }
  };

  const sourceLabel =
    settings.legislationSource === 'remote'
      ? 'Uzaktan Güncel'
      : settings.legislationSource === 'manual'
        ? 'Elle Düzenlendi'
        : 'Varsayılan';

  const lastCheckLabel = settings.lastRemoteCheckAt
    ? new Date(settings.lastRemoteCheckAt).toLocaleString('tr-TR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Henüz kontrol edilmedi';

  return (
    <section className="bg-card rounded-2xl shadow-sm border-l-4 border-claret overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-claret/10 text-claret flex items-center justify-center shrink-0">
            <ShieldCheck size={16} />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-900">Mevzuat & Vergi Parametreleri</h3>
            <p className="text-[11px] text-slate-400 mt-0.5 truncate">
              {activePeriod} dönemi · {sourceLabel}
            </p>
          </div>
        </div>
        <span className="num shrink-0 rounded-lg bg-primary-light px-2.5 py-1 text-[11px] font-bold text-primary">
          {activeYear}
        </span>
      </div>

      <div className="px-4 py-4 space-y-4">
        {/* Quick overview grid */}
        <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 border border-slate-100 p-3 text-xs">
          <div>
            <p className="text-[10px] text-slate-400">Brüt / Net Asgari Ücret</p>
            <p className="num font-bold text-slate-900 mt-0.5">
              {fmtTL(settings.minWage)} / {fmtTL(minWageNet)} TL
            </p>
          </div>
          <div>
            <p className="text-[10px] text-slate-400">SGK Tavanı · Damga</p>
            <p className="num font-bold text-slate-900 mt-0.5">
              {fmtTL(settings.sgkCeiling)} TL · %{formatStampRatePct(settings)}
            </p>
          </div>
          <div className="col-span-2 pt-1.5 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-1 text-[10px] text-slate-500">
            <span>Dilimler:</span>
            <span className="num font-semibold text-slate-700">
              {(settings.bracket1 / 1000).toFixed(0)}B · {(settings.bracket2 / 1000).toFixed(0)}B ·{' '}
              {(settings.bracket3 / 1_000_000).toFixed(1).replace('.', ',')}M ·{' '}
              {(settings.bracket4 / 1_000_000).toFixed(1).replace('.', ',')}M TL
            </span>
          </div>
        </div>

        {/* Manual Sync Button */}
        <div className="space-y-2">
          <button
            type="button"
            disabled={syncing}
            onClick={handleManualSync}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-claret text-white py-2.5 px-3 text-xs font-semibold shadow-sm active:scale-[0.98] transition disabled:opacity-60"
          >
            <RefreshCw size={14} className={syncing ? 'animate-spin' : ''} />
            {syncing ? 'Mevzuat Kontrol Ediliyor...' : 'İnternetten Şimdi Güncelle'}
          </button>

          {syncBanner && (
            <div
              className={`flex items-start gap-2 rounded-xl px-3 py-2 text-[11px] font-medium border ${
                syncBanner.tone === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : syncBanner.tone === 'info'
                    ? 'bg-primary-light/70 border-primary/20 text-primary'
                    : syncBanner.tone === 'warn'
                      ? 'bg-amber-50 border-amber-200 text-amber-800'
                      : 'bg-red-50 border-red-200 text-loss'
              }`}
            >
              {syncBanner.tone === 'ok' || syncBanner.tone === 'info' ? (
                <CheckCircle2 size={14} className="shrink-0 mt-0.5" />
              ) : syncBanner.tone === 'warn' ? (
                <WifiOff size={14} className="shrink-0 mt-0.5" />
              ) : (
                <AlertCircle size={14} className="shrink-0 mt-0.5" />
              )}
              <span>{syncBanner.text}</span>
            </div>
          )}

          <p className="text-[10px] text-slate-400 flex items-center justify-between">
            <span>Son çevrimiçi kontrol:</span>
            <span className="num">{lastCheckLabel}</span>
          </p>
        </div>

        {/* Manual editable legislation inputs */}
        <div className="space-y-3 pt-2 border-t border-slate-100">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-700">Mevzuat Rakamları (Elle Düzenlenebilir)</p>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  minWage: DEFAULT_SETTINGS.minWage,
                  minWageNet: DEFAULT_SETTINGS.minWageNet,
                  sgkCeiling: DEFAULT_SETTINGS.sgkCeiling,
                  stampTaxRate: DEFAULT_SETTINGS.stampTaxRate,
                  bracket1: DEFAULT_SETTINGS.bracket1,
                  bracket2: DEFAULT_SETTINGS.bracket2,
                  bracket3: DEFAULT_SETTINGS.bracket3,
                  bracket4: DEFAULT_SETTINGS.bracket4,
                  legislationYear: DEFAULT_SETTINGS.legislationYear,
                  legislationPeriod: DEFAULT_SETTINGS.legislationPeriod,
                  legislationSource: 'default',
                })
              }
              className="flex items-center gap-1 text-[10px] font-medium text-slate-400 hover:text-primary transition"
            >
              <RotateCcw size={11} /> 2026 Varsayılana Dön
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-[11px] font-medium text-slate-600 block mb-1">Aktif Mevzuat Yılı</label>
              <input
                type="number"
                inputMode="numeric"
                value={activeYear}
                onChange={(e) => {
                  const y = Math.trunc(num(e.target.value)) || 2026;
                  manualPatch({ legislationYear: y, legislationPeriod: String(y) });
                }}
                className="num w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-600 block mb-1">Damga Vergisi Oranı (%)</label>
              <div className="relative">
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.001"
                  min="0"
                  value={stampInput}
                  onChange={(e) => handleStampInputChange(e.target.value)}
                  className="num w-full border border-slate-200 rounded-xl pl-3 pr-8 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">%</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-[11px] font-medium text-slate-600 block mb-1">Brüt Asgari Ücret</label>
              <div className="relative">
                <input
                  type="number"
                  inputMode="decimal"
                  value={settings.minWage}
                  onChange={(e) => handleMinWageGrossChange(e.target.value)}
                  className="num w-full border border-slate-200 rounded-xl pl-3 pr-8 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">TL</span>
              </div>
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-600 block mb-1">Net Asgari Ücret</label>
              <div className="relative">
                <input
                  type="number"
                  inputMode="decimal"
                  value={minWageNet}
                  onChange={(e) => manualPatch({ minWageNet: num(e.target.value) })}
                  className="num w-full border border-slate-200 rounded-xl pl-3 pr-8 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">TL</span>
              </div>
            </div>
          </div>

          <div>
            <label className="text-[11px] font-medium text-slate-600 block mb-1">SGK Aylık Tavanı</label>
            <div className="relative">
              <input
                type="number"
                inputMode="decimal"
                value={settings.sgkCeiling}
                onChange={(e) => manualPatch({ sgkCeiling: num(e.target.value) })}
                className="num w-full border border-slate-200 rounded-xl pl-3 pr-8 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">TL</span>
            </div>
          </div>

          <div className="rounded-xl bg-primary-light/60 p-3">
            <p className="text-xs font-medium text-primary mb-2">
              Gelir Vergisi Dilim Sınırları (Kümülatif Matrah)
            </p>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-medium text-slate-600 block mb-1">1. Dilim bitişi (%15)</label>
                <div className="relative">
                  <input
                    type="number"
                    inputMode="decimal"
                    value={settings.bracket1}
                    onChange={(e) => manualPatch({ bracket1: num(e.target.value) })}
                    className="num w-full bg-white border border-slate-200 rounded-xl pl-2.5 pr-7 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-slate-400">TL</span>
                </div>
              </div>
              <div>
                <label className="text-[11px] font-medium text-slate-600 block mb-1">2. Dilim bitişi (%20)</label>
                <div className="relative">
                  <input
                    type="number"
                    inputMode="decimal"
                    value={settings.bracket2}
                    onChange={(e) => manualPatch({ bracket2: num(e.target.value) })}
                    className="num w-full bg-white border border-slate-200 rounded-xl pl-2.5 pr-7 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-slate-400">TL</span>
                </div>
              </div>
              <div>
                <label className="text-[11px] font-medium text-slate-600 block mb-1">3. Dilim bitişi (%27)</label>
                <div className="relative">
                  <input
                    type="number"
                    inputMode="decimal"
                    value={settings.bracket3}
                    onChange={(e) => manualPatch({ bracket3: num(e.target.value) })}
                    className="num w-full bg-white border border-slate-200 rounded-xl pl-2.5 pr-7 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-slate-400">TL</span>
                </div>
              </div>
              <div>
                <label className="text-[11px] font-medium text-slate-600 block mb-1">4. Dilim bitişi (%35)</label>
                <div className="relative">
                  <input
                    type="number"
                    inputMode="decimal"
                    value={settings.bracket4}
                    onChange={(e) => manualPatch({ bracket4: num(e.target.value) })}
                    className="num w-full bg-white border border-slate-200 rounded-xl pl-2.5 pr-7 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-slate-400">TL</span>
                </div>
                <p className="text-[9px] text-slate-400 mt-0.5">Üzeri: %40</p>
              </div>
            </div>
          </div>
        </div>

        {/* Remote Config URL & Auto-Sync settings */}
        <div className="rounded-xl border border-slate-200/80 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowRemoteAdvanced((v) => !v)}
            className="w-full flex items-center justify-between px-3 py-2.5 bg-slate-50/80 text-left"
          >
            <span className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <Globe size={14} className="text-primary" />
              Uzak JSON Yapılandırma Adresi (Remote Config)
            </span>
            <ChevronDown
              size={15}
              className={`text-slate-400 transition-transform ${showRemoteAdvanced ? 'rotate-180' : ''}`}
            />
          </button>

          {showRemoteAdvanced && (
            <div className="p-3 space-y-3 bg-white border-t border-slate-100">
              <label className="flex items-center justify-between cursor-pointer gap-3">
                <span>
                  <span className="text-xs font-medium text-slate-800 block">
                    Açılışta internetten otomatik kontrol et
                  </span>
                  <span className="text-[10px] text-slate-400">
                    Bağlantı yoksa yerel hafızadaki verilerle hatasız devam eder
                  </span>
                </span>
                <span
                  onClick={(e) => {
                    e.preventDefault();
                    onUpdateSettings({ remoteAutoSync: !autoSync });
                  }}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${
                    autoSync ? 'bg-primary' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-[18px] w-[18px] rounded-full bg-white shadow transition ${
                      autoSync ? 'translate-x-[22px]' : 'translate-x-0.5'
                    }`}
                  />
                </span>
                <input
                  type="checkbox"
                  checked={autoSync}
                  onChange={(e) => onUpdateSettings({ remoteAutoSync: e.target.checked })}
                  className="sr-only"
                />
              </label>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-medium text-slate-600">
                    JSON Yapılandırma URL (GitHub Raw vb.)
                  </label>
                  {remoteUrl !== DEFAULT_REMOTE_CONFIG_URL && (
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ remoteConfigUrl: DEFAULT_REMOTE_CONFIG_URL })}
                      className="text-[10px] text-primary font-medium"
                    >
                      Varsayılana dön
                    </button>
                  )}
                </div>
                <input
                  type="url"
                  value={remoteUrl}
                  onChange={(e) => onUpdateSettings({ remoteConfigUrl: e.target.value })}
                  placeholder="https://raw.githubusercontent.com/kullanici/depo/main/mevzuat-config.json"
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                />
                <p className="text-[10px] text-slate-400 mt-1 leading-relaxed">
                  GitHub Raw JSON veya web barındırma adresinizi girebilirsiniz. İnternet veya sunucu erişimi yoksa son kayıtlı değerler korunur.
                </p>
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => setShowSchema((v) => !v)}
                  className="text-[11px] font-semibold text-primary underline underline-offset-2"
                >
                  {showSchema ? 'JSON Şablonunu Gizle' : 'Örnek GitHub JSON Formatını Göster'}
                </button>
                {showSchema && (
                  <div className="mt-2 rounded-xl bg-slate-900 text-slate-100 p-3 relative">
                    <button
                      type="button"
                      onClick={copySchema}
                      className="absolute right-2.5 top-2.5 flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/20 px-2 py-1 text-[10px] font-medium text-white transition"
                    >
                      {copiedSchema ? <Check size={11} /> : <Copy size={11} />}
                      {copiedSchema ? 'Kopyalandı' : 'Kopyala'}
                    </button>
                    <pre className="text-[10px] leading-relaxed overflow-x-auto pr-14">
                      {SAMPLE_REMOTE_CONFIG_JSON}
                    </pre>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
