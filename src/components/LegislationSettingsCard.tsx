import { useState } from 'react';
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
import NumericInput from '@/components/NumericInput';

interface Props {
  settings: Settings;
  onUpdateSettings: (patch: Partial<Settings>) => void;
  onNotify?: (ok: boolean, msg: string) => void;
}

export default function LegislationSettingsCard({ settings, onUpdateSettings, onNotify }: Props) {
  const [open, setOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncBanner, setSyncBanner] = useState<{
    tone: 'ok' | 'info' | 'warn' | 'err';
    text: string;
  } | null>(null);
  const [showRemoteAdvanced, setShowRemoteAdvanced] = useState(false);
  const [showSchema, setShowSchema] = useState(false);
  const [copiedSchema, setCopiedSchema] = useState(false);

  const stampPctNum = Math.round(getStampRate(settings) * 100 * 10000) / 10000;
  const activeYear = settings.legislationYear ?? 2027;
  const activePeriod = settings.legislationPeriod ?? String(activeYear);
  const minWageNet =
    settings.minWageNet !== undefined
      ? settings.minWageNet
      : Math.round(settings.minWage * 0.85 * 100) / 100;
  const autoSync = settings.remoteAutoSync ?? true;
  const remoteUrl = settings.remoteConfigUrl ?? DEFAULT_REMOTE_CONFIG_URL;

  const manualPatch = (patch: Partial<Settings>) => {
    onUpdateSettings({
      ...patch,
      legislationSource: 'manual',
      legislationUpdatedAt: new Date().toISOString(),
    });
  };

  const handleMinWageGrossChange = (gross: number) => {
    manualPatch({
      minWage: gross,
      minWageNet: Math.round(gross * 0.85 * 100) / 100,
    });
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
    <section className="card-signature text-white rounded-2xl shadow-md overflow-hidden">
      {/* Header */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full px-4 py-3.5 border-b border-white/20 flex items-center justify-between gap-2 text-left"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-white/15 text-white flex items-center justify-center shrink-0">
            <ShieldCheck size={16} />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-white">Mevzuat & Vergi Parametreleri</h3>
            <p className="text-[11px] text-sky-100 mt-0.5 truncate">
              {activePeriod} dönemi · {sourceLabel}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="num rounded-lg bg-white/15 border border-white/20 px-2.5 py-1 text-[11px] font-bold text-white">
            {activeYear}
          </span>
          <ChevronDown
            size={18}
            className={`text-white/75 transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </div>
      </button>

      <div className="px-4 py-3.5 space-y-3.5">
        {/* Quick overview grid */}
        <div className="grid grid-cols-2 gap-2 rounded-xl bg-white/10 border border-white/20 p-3 text-xs">
          <div>
            <p className="text-[10px] text-sky-100">Brüt / Net Asgari Ücret</p>
            <p className="num font-bold text-white mt-0.5">
              {fmtTL(settings.minWage)} / {fmtTL(minWageNet)} TL
            </p>
          </div>
          <div>
            <p className="text-[10px] text-sky-100">SGK Tavanı · Damga</p>
            <p className="num font-bold text-white mt-0.5">
              {fmtTL(settings.sgkCeiling)} TL · %{formatStampRatePct(settings)}
            </p>
          </div>
          <div className="col-span-2 pt-1.5 border-t border-white/20 flex flex-wrap items-center justify-between gap-1 text-[10px] text-sky-100">
            <span>Dilimler:</span>
            <span className="num font-semibold text-white">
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
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-white text-claret py-2.5 px-3 text-xs font-bold shadow-sm active:scale-[0.98] transition disabled:opacity-60"
          >
            <RefreshCw size={14} className={syncing ? 'animate-spin' : ''} />
            {syncing ? 'Mevzuat Kontrol Ediliyor...' : 'İnternetten Şimdi Güncelle'}
          </button>

          {syncBanner && (
            <div
              className={`flex items-start gap-2 rounded-xl px-3 py-2 text-[11px] font-medium border ${
                syncBanner.tone === 'ok'
                  ? 'bg-emerald-400/20 border-emerald-200/40 text-emerald-100'
                  : syncBanner.tone === 'info'
                    ? 'bg-white/15 border-white/25 text-white'
                    : syncBanner.tone === 'warn'
                      ? 'bg-amber-400/20 border-amber-200/40 text-amber-100'
                      : 'bg-rose-500/25 border-rose-200/40 text-rose-100'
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

          <p className="text-[10px] text-sky-100 flex items-center justify-between">
            <span>Son çevrimiçi kontrol:</span>
            <span className="num text-white">{lastCheckLabel}</span>
          </p>
        </div>

        {open && (
          <div className="space-y-4 pt-3 border-t border-white/20">
            {/* Manual editable legislation inputs */}
            <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-white">Mevzuat Rakamları (Elle Düzenlenebilir)</p>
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
              className="flex items-center gap-1 text-[10px] font-medium text-sky-100 hover:text-white transition"
            >
              <RotateCcw size={11} /> 2027 Varsayılana Dön
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-[11px] font-medium text-sky-100 block mb-1">Aktif Mevzuat Yılı</label>
              <NumericInput
                integer
                value={activeYear}
                onChangeNumber={(y) => {
                  manualPatch({ legislationYear: y, legislationPeriod: String(y) });
                }}
                placeholder="0"
                className="num w-full border border-white/25 rounded-xl px-3 py-2 text-sm bg-white/15 text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-white/40 focus:border-white/50"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-sky-100 block mb-1">Damga Vergisi Oranı (%)</label>
              <div className="relative">
                <NumericInput
                  step="0.001"
                  min="0"
                  value={stampPctNum}
                  onChangeNumber={(parsedPct) => {
                    if (parsedPct >= 0 && parsedPct <= 10) {
                      manualPatch({ stampTaxRate: parsedPct / 100 });
                    }
                  }}
                  placeholder="0"
                  className="num w-full border border-white/25 rounded-xl pl-3 pr-8 py-2 text-sm bg-white/15 text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-white/40 focus:border-white/50"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-white/75">%</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-[11px] font-medium text-sky-100 block mb-1">Brüt Asgari Ücret</label>
              <div className="relative">
                <NumericInput
                  value={settings.minWage}
                  onChangeNumber={handleMinWageGrossChange}
                  placeholder="0"
                  className="num w-full border border-white/25 rounded-xl pl-3 pr-8 py-2 text-sm bg-white/15 text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-white/40 focus:border-white/50"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-white/75">TL</span>
              </div>
            </div>
            <div>
              <label className="text-[11px] font-medium text-sky-100 block mb-1">Net Asgari Ücret</label>
              <div className="relative">
                <NumericInput
                  value={minWageNet}
                  onChangeNumber={(v) => manualPatch({ minWageNet: v })}
                  placeholder="0"
                  className="num w-full border border-white/25 rounded-xl pl-3 pr-8 py-2 text-sm bg-white/15 text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-white/40 focus:border-white/50"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-white/75">TL</span>
              </div>
            </div>
          </div>

          <div>
            <label className="text-[11px] font-medium text-sky-100 block mb-1">SGK Aylık Tavanı</label>
            <div className="relative">
              <NumericInput
                value={settings.sgkCeiling}
                onChangeNumber={(v) => manualPatch({ sgkCeiling: v })}
                placeholder="0"
                className="num w-full border border-white/25 rounded-xl pl-3 pr-8 py-2 text-sm bg-white/15 text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-white/40 focus:border-white/50"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-white/75">TL</span>
            </div>
          </div>

          <div className="rounded-xl bg-white/10 border border-white/20 p-3">
            <p className="text-xs font-medium text-white mb-2">
              Gelir Vergisi Dilim Sınırları (Kümülatif Matrah)
            </p>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-medium text-sky-100 block mb-1">1. Dilim bitişi (%15)</label>
                <div className="relative">
                  <NumericInput
                    value={settings.bracket1}
                    onChangeNumber={(v) => manualPatch({ bracket1: v })}
                    placeholder="0"
                    className="num w-full bg-white/15 border border-white/25 rounded-xl pl-2.5 pr-7 py-2 text-xs text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-white/40 focus:border-white/50"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-white/75">TL</span>
                </div>
              </div>
              <div>
                <label className="text-[11px] font-medium text-sky-100 block mb-1">2. Dilim bitişi (%20)</label>
                <div className="relative">
                  <NumericInput
                    value={settings.bracket2}
                    onChangeNumber={(v) => manualPatch({ bracket2: v })}
                    placeholder="0"
                    className="num w-full bg-white/15 border border-white/25 rounded-xl pl-2.5 pr-7 py-2 text-xs text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-white/40 focus:border-white/50"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-white/75">TL</span>
                </div>
              </div>
              <div>
                <label className="text-[11px] font-medium text-sky-100 block mb-1">3. Dilim bitişi (%27)</label>
                <div className="relative">
                  <NumericInput
                    value={settings.bracket3}
                    onChangeNumber={(v) => manualPatch({ bracket3: v })}
                    placeholder="0"
                    className="num w-full bg-white/15 border border-white/25 rounded-xl pl-2.5 pr-7 py-2 text-xs text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-white/40 focus:border-white/50"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-white/75">TL</span>
                </div>
              </div>
              <div>
                <label className="text-[11px] font-medium text-sky-100 block mb-1">4. Dilim bitişi (%35)</label>
                <div className="relative">
                  <NumericInput
                    value={settings.bracket4}
                    onChangeNumber={(v) => manualPatch({ bracket4: v })}
                    placeholder="0"
                    className="num w-full bg-white/15 border border-white/25 rounded-xl pl-2.5 pr-7 py-2 text-xs text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-white/40 focus:border-white/50"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-white/75">TL</span>
                </div>
                <p className="text-[9px] text-sky-100/80 mt-0.5">Üzeri: %40</p>
              </div>
            </div>
          </div>
        </div>

        {/* Remote Config URL & Auto-Sync settings */}
        <div className="rounded-xl border border-white/20 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowRemoteAdvanced((v) => !v)}
            className="w-full flex items-center justify-between px-3 py-2.5 bg-white/10 text-left"
          >
            <span className="flex items-center gap-2 text-xs font-semibold text-white">
              <Globe size={14} className="text-sky-200" />
              Uzak JSON Yapılandırma Adresi (Remote Config)
            </span>
            <ChevronDown
              size={15}
              className={`text-white/75 transition-transform ${showRemoteAdvanced ? 'rotate-180' : ''}`}
            />
          </button>

          {showRemoteAdvanced && (
            <div className="p-3 space-y-3 bg-white/10 border-t border-white/20">
              <label className="flex items-center justify-between cursor-pointer gap-3">
                <span>
                  <span className="text-xs font-medium text-white block">
                    Açılışta internetten otomatik kontrol et
                  </span>
                  <span className="text-[10px] text-sky-100">
                    Bağlantı yoksa yerel hafızadaki verilerle hatasız devam eder
                  </span>
                </span>
                <span
                  onClick={(e) => {
                    e.preventDefault();
                    onUpdateSettings({ remoteAutoSync: !autoSync });
                  }}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${
                    autoSync ? 'bg-emerald-400' : 'bg-white/25'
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
                  <label className="text-[11px] font-medium text-sky-100">
                    JSON Yapılandırma URL (GitHub Raw vb.)
                  </label>
                  {remoteUrl !== DEFAULT_REMOTE_CONFIG_URL && (
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ remoteConfigUrl: DEFAULT_REMOTE_CONFIG_URL })}
                      className="text-[10px] text-white font-semibold underline"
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
                  className="w-full border border-white/25 rounded-xl px-3 py-2 text-xs bg-white/15 text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-white/40 focus:border-white/50"
                />
                <p className="text-[10px] text-sky-100/90 mt-1 leading-relaxed">
                  GitHub Raw JSON veya web barındırma adresinizi girebilirsiniz. İnternet veya sunucu erişimi yoksa son kayıtlı değerler korunur.
                </p>
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => setShowSchema((v) => !v)}
                  className="text-[11px] font-semibold text-white underline underline-offset-2"
                >
                  {showSchema ? 'JSON Şablonunu Gizle' : 'Örnek GitHub JSON Formatını Göster'}
                </button>
                {showSchema && (
                  <div className="mt-2 rounded-xl bg-black/40 border border-white/20 text-slate-100 p-3 relative">
                    <button
                      type="button"
                      onClick={copySchema}
                      className="absolute right-2.5 top-2.5 flex items-center gap-1 rounded-lg bg-white/15 hover:bg-white/25 px-2 py-1 text-[10px] font-medium text-white transition"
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
        )}
      </div>
    </section>
  );
}
