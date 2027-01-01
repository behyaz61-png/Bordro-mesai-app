import { DEFAULT_REMOTE_CONFIG_URL, type Settings } from './types';

export interface RemoteLegislationPayload {
  year: number;
  period: string;
  minWageGross: number;
  minWageNet: number;
  sgkCeiling: number;
  stampTaxRate: number;
  bracket1: number;
  bracket2: number;
  bracket3: number;
  bracket4: number;
  severanceCeiling?: number;
  updatedAt?: string;
}

export interface RemoteSyncResult {
  status: 'updated' | 'up_to_date' | 'offline' | 'offline_fallback' | 'error';
  updated: boolean;
  message: string;
  checkedAt: string;
  patch?: Partial<Settings>;
  remote?: RemoteLegislationPayload;
}

export const SAMPLE_REMOTE_CONFIG_JSON = `{
  "year": 2027,
  "period": "2027",
  "minWageGross": 42966,
  "minWageNet": 36521.1,
  "sgkCeiling": 386694,
  "stampTaxRate": 0.00759,
  "brackets": {
    "bracket1": 240000,
    "bracket2": 500000,
    "bracket3": 1900000,
    "bracket4": 6700000
  },
  "severanceCeiling": 88475.84
}`;

function toPositiveNumber(val: unknown): number | null {
  const n = typeof val === 'number' ? val : typeof val === 'string' ? Number(val.replace(',', '.')) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

function normalizeStampRate(val: unknown): number | null {
  const n = toPositiveNumber(val);
  if (n === null) return null;
  // Support both decimal ratio (0.00759) and percent notation (0.759)
  if (n > 0.05 && n <= 10) return n / 100;
  if (n > 0 && n <= 0.05) return n;
  return null;
}

function extractEntry(obj: Record<string, unknown>, fallbackYear?: number): RemoteLegislationPayload | null {
  const yearRaw = toPositiveNumber(obj.year) ?? fallbackYear;
  if (!yearRaw || yearRaw < 2020 || yearRaw > 2100) return null;
  const year = Math.trunc(yearRaw);

  const bracketsObj =
    obj.brackets && typeof obj.brackets === 'object' ? (obj.brackets as Record<string, unknown>) : obj;

  const minWageGross =
    toPositiveNumber(obj.minWageGross) ??
    toPositiveNumber(obj.minWage) ??
    toPositiveNumber(obj.brutAsgariUcret);
  const sgkCeiling = toPositiveNumber(obj.sgkCeiling) ?? toPositiveNumber(obj.sgkTavani);
  const bracket1 = toPositiveNumber(bracketsObj.bracket1 ?? obj.bracket1);
  const bracket2 = toPositiveNumber(bracketsObj.bracket2 ?? obj.bracket2);
  const bracket3 = toPositiveNumber(bracketsObj.bracket3 ?? obj.bracket3);
  const bracket4 = toPositiveNumber(bracketsObj.bracket4 ?? obj.bracket4);

  if (!minWageGross || !sgkCeiling || !bracket1 || !bracket2 || !bracket3 || !bracket4) {
    return null;
  }
  if (!(bracket1 < bracket2 && bracket2 < bracket3 && bracket3 < bracket4)) {
    return null;
  }

  const minWageNet =
    toPositiveNumber(obj.minWageNet) ??
    toPositiveNumber(obj.netAsgariUcret) ??
    Math.round(minWageGross * 0.85 * 100) / 100;

  const stampTaxRate =
    normalizeStampRate(obj.stampTaxRate ?? obj.damgaVergisiOrani ?? obj.damgaOrani) ?? 0.00759;

  const severanceCeiling =
    toPositiveNumber(obj.severanceCeiling ?? obj.kidemTavani) ?? undefined;

  const period =
    typeof obj.period === 'string' && obj.period.trim() ? obj.period.trim() : String(year);

  const updatedAt = typeof obj.updatedAt === 'string' ? obj.updatedAt : undefined;

  return {
    year,
    period,
    minWageGross,
    minWageNet,
    sgkCeiling,
    stampTaxRate,
    bracket1,
    bracket2,
    bracket3,
    bracket4,
    severanceCeiling,
    updatedAt,
  };
}

export function parseRemoteLegislationJson(raw: unknown): RemoteLegislationPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const root = raw as Record<string, unknown>;

  // Multi-year map support: { latestYear?: number, years: { "2026": {...}, "2027": {...} } }
  if (root.years && typeof root.years === 'object' && !Array.isArray(root.years)) {
    const yearsMap = root.years as Record<string, unknown>;
    const yearKeys = Object.keys(yearsMap)
      .map((k) => ({ key: k, num: Number(k) }))
      .filter((x) => Number.isFinite(x.num))
      .sort((a, b) => b.num - a.num);

    const latestPreferred = toPositiveNumber(root.latestYear);
    if (latestPreferred && yearsMap[String(latestPreferred)] && typeof yearsMap[String(latestPreferred)] === 'object') {
      const parsedPreferred = extractEntry(yearsMap[String(latestPreferred)] as Record<string, unknown>, latestPreferred);
      if (parsedPreferred) return parsedPreferred;
    }
    for (const yk of yearKeys) {
      const candidate = yearsMap[yk.key];
      if (candidate && typeof candidate === 'object') {
        const parsed = extractEntry(candidate as Record<string, unknown>, yk.num);
        if (parsed) return parsed;
      }
    }
  }

  // Direct object support
  return extractEntry(root);
}

export function resolveRemoteConfigUrl(rawUrl?: string): string | null {
  const trimmed = (rawUrl ?? DEFAULT_REMOTE_CONFIG_URL).trim();
  if (!trimmed) return null;

  const isFileProtocol = typeof window !== 'undefined' && window.location.protocol === 'file:';

  if (trimmed.startsWith('./') || trimmed.startsWith('/')) {
    if (isFileProtocol) {
      // Relative fetch under file:// Android WebView is blocked; silently skip for offline fallback.
      return null;
    }
    return trimmed;
  }
  try {
    const base = typeof window !== 'undefined' ? window.location.href : 'https://localhost/';
    const parsed = new URL(trimmed, base);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function differs(a: number | undefined, b: number, eps = 0.01): boolean {
  if (a === undefined || isNaN(a)) return true;
  return Math.abs(a - b) > eps;
}

export async function syncRemoteLegislation(
  settings: Settings,
  options: { manual?: boolean; overrideUrl?: string } = {},
): Promise<RemoteSyncResult> {
  const checkedAt = new Date().toISOString();
  const manual = Boolean(options.manual);

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      status: 'offline',
      updated: false,
      checkedAt,
      message: 'İnternet bağlantısı yok. Telefon hafızasındaki mevcut veriler kullanılıyor.',
    };
  }

  const rawUrl = options.overrideUrl ?? settings.remoteConfigUrl ?? DEFAULT_REMOTE_CONFIG_URL;
  const resolvedUrl = resolveRemoteConfigUrl(rawUrl);
  if (!resolvedUrl) {
    const isFileLocalRel =
      typeof window !== 'undefined' &&
      window.location.protocol === 'file:' &&
      rawUrl.trim().startsWith('./');
    return {
      status: isFileLocalRel ? 'offline_fallback' : 'error',
      updated: false,
      checkedAt,
      message: isFileLocalRel
        ? 'Çevrimdışı uygulama modunda yerel veriler kullanılıyor. Uzaktan güncelleme için https:// JSON adresi girebilirsiniz.'
        : 'Geçerli bir https:// veya http:// JSON yapılandırma URL’si girin.',
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6500);

  try {
    const res = await fetch(resolvedUrl, {
      cache: 'no-store',
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!res.ok) {
      return {
        status: 'offline_fallback',
        updated: false,
        checkedAt,
        message: 'Uzak sunucuya ulaşılamadı. Yerel hafızadaki son güncel parametreler kullanılıyor.',
      };
    }

    const json = await res.json();
    const remote = parseRemoteLegislationJson(json);
    if (!remote) {
      return {
        status: 'error',
        updated: false,
        checkedAt,
        message: 'Uzak JSON dosyası beklenen mevzuat formatıyla uyuşmuyor.',
      };
    }

    const localYear = settings.legislationYear ?? 2027;
    const localPeriod = settings.legislationPeriod ?? String(localYear);
    const isNewerYear = remote.year > localYear;
    const isNewerPeriod = remote.year === localYear && remote.period !== localPeriod;

    const valuesChanged =
      differs(settings.minWage, remote.minWageGross) ||
      differs(settings.minWageNet ?? settings.minWage * 0.85, remote.minWageNet) ||
      differs(settings.sgkCeiling, remote.sgkCeiling) ||
      differs(settings.stampTaxRate ?? 0.00759, remote.stampTaxRate, 0.000001) ||
      differs(settings.bracket1, remote.bracket1) ||
      differs(settings.bracket2, remote.bracket2) ||
      differs(settings.bracket3, remote.bracket3) ||
      differs(settings.bracket4, remote.bracket4) ||
      (remote.severanceCeiling !== undefined && differs(settings.severanceCeiling, remote.severanceCeiling));

    // In silent startup mode, do not overwrite intentional manual edits for the same year & period
    const shouldApply = manual
      ? isNewerYear || isNewerPeriod || valuesChanged
      : isNewerYear || isNewerPeriod || (settings.legislationSource !== 'manual' && valuesChanged);

    if (!shouldApply) {
      return {
        status: 'up_to_date',
        updated: false,
        checkedAt,
        remote,
        patch: { lastRemoteCheckAt: checkedAt },
        message: `${remote.period} mevzuat parametreleri zaten güncel.`,
      };
    }

    const patch: Partial<Settings> = {
      minWage: remote.minWageGross,
      minWageNet: remote.minWageNet,
      sgkCeiling: remote.sgkCeiling,
      stampTaxRate: remote.stampTaxRate,
      bracket1: remote.bracket1,
      bracket2: remote.bracket2,
      bracket3: remote.bracket3,
      bracket4: remote.bracket4,
      ...(remote.severanceCeiling !== undefined ? { severanceCeiling: remote.severanceCeiling } : {}),
      legislationYear: remote.year,
      legislationPeriod: remote.period,
      legislationSource: 'remote',
      legislationUpdatedAt: checkedAt,
      lastRemoteCheckAt: checkedAt,
    };

    const message = isNewerYear
      ? `${remote.year} Vergi Dilimleri ve Asgari Ücret Güncellendi`
      : isNewerPeriod
        ? `${remote.period} Dönemi Mevzuat Parametreleri Güncellendi`
        : `${remote.year} Vergi Dilimleri ve Asgari Ücret Güncellendi`;

    return {
      status: 'updated',
      updated: true,
      checkedAt,
      patch,
      remote,
      message,
    };
  } catch {
    clearTimeout(timeout);
    return {
      status: 'offline_fallback',
      updated: false,
      checkedAt,
      message: 'Bağlantı sağlanamadı. Yerel hafızadaki son güncel mevzuat parametreleri korunuyor.',
    };
  }
}
