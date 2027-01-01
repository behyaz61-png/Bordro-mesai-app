import type { AppData, DayEntry, Settings } from './types';
import { DEFAULT_SETTINGS, emptyDayEntry } from './types';

const STORAGE_KEY = 'mesai-bordro-v1';

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

export function normalizeDayEntry(raw?: Partial<DayEntry> | null): DayEntry {
  const base = emptyDayEntry();
  if (!isPlainObject(raw)) return base;

  const status =
    raw.status === 'normal' || raw.status === 'annual' || raw.status === 'sick' || raw.status === 'unpaid'
      ? raw.status
      : base.status;

  const overtime =
    isPlainObject(raw.overtime) && Number(raw.overtime.hours) > 0
      ? {
          hours: Number(raw.overtime.hours),
          type: raw.overtime.type === 'holiday' ? ('holiday' as const) : ('weekday' as const),
        }
      : null;

  const nightHours =
    typeof raw.nightHours === 'number' && !isNaN(raw.nightHours) && raw.nightHours > 0
      ? raw.nightHours
      : 0;

  return {
    status,
    overtime,
    nightHours,
    extras: Array.isArray(raw.extras) ? raw.extras : [],
    deductions: Array.isArray(raw.deductions) ? raw.deductions : [],
  };
}

export function mergeSettings(rawSettings?: Partial<Settings> | null, nowIso = new Date().toISOString()): Settings {
  const merged: Settings = { ...DEFAULT_SETTINGS };
  if (isPlainObject(rawSettings)) {
    for (const [k, v] of Object.entries(rawSettings)) {
      if (v !== undefined && v !== null) {
        (merged as unknown as Record<string, unknown>)[k] = v;
      }
    }
  }

  merged.hourlyGrossHistory = {
    ...DEFAULT_SETTINGS.hourlyGrossHistory,
    ...(isPlainObject(rawSettings?.hourlyGrossHistory) ? rawSettings.hourlyGrossHistory : {}),
  };
  merged.benefits = Array.isArray(rawSettings?.benefits) ? rawSettings.benefits : [];
  merged.fixedExpenses = Array.isArray(rawSettings?.fixedExpenses) ? rawSettings.fixedExpenses : [];
  merged.monthlyInKindBenefits = isPlainObject(rawSettings?.monthlyInKindBenefits)
    ? rawSettings.monthlyInKindBenefits
    : {};
  merged.monthlyCashBenefits = isPlainObject(rawSettings?.monthlyCashBenefits)
    ? rawSettings.monthlyCashBenefits
    : {};
  merged.monthlySocialHistory = isPlainObject(rawSettings?.monthlySocialHistory)
    ? rawSettings.monthlySocialHistory
    : {};
  merged.monthlyTisDiff = isPlainObject(rawSettings?.monthlyTisDiff)
    ? rawSettings.monthlyTisDiff
    : {};

  merged.firstUsedAt = rawSettings?.firstUsedAt || nowIso;
  if (
    merged.salaryType !== 'hourly_gross' &&
    merged.salaryType !== 'hourly_net' &&
    merged.salaryType !== 'monthly_gross' &&
    merged.salaryType !== 'monthly_net'
  ) {
    merged.salaryType = DEFAULT_SETTINGS.salaryType;
  }
  if (merged.monthBasis !== 'actual' && merged.monthBasis !== 'fixed30') {
    merged.monthBasis = DEFAULT_SETTINGS.monthBasis;
  }
  if (typeof merged.hourlyGross === 'number' && !isNaN(merged.hourlyGross) && merged.hourlyGross > 5000) {
    merged.hourlyGross = Number((merged.hourlyGross / 225).toFixed(4));
  }
  const cleanedHistory: Record<string, number> = {};
  for (const [hk, hv] of Object.entries(merged.hourlyGrossHistory ?? {})) {
    if (typeof hv === 'number' && !isNaN(hv)) {
      cleanedHistory[hk] = hv > 5000 ? Number((hv / 225).toFixed(4)) : hv;
    }
  }
  merged.hourlyGrossHistory = cleanedHistory;

  if (typeof rawSettings?.salaryAmount !== 'number' || isNaN(rawSettings.salaryAmount)) {
    const rawHourly =
      typeof merged.hourlyGross === 'number' && !isNaN(merged.hourlyGross) && merged.hourlyGross > 0
        ? merged.hourlyGross
        : 0;
    if (rawHourly > 0) {
      merged.salaryAmount = rawHourly;
    } else {
      const histKeys = Object.keys(merged.hourlyGrossHistory).sort();
      const latestKey = histKeys.pop();
      const latestRate = latestKey ? merged.hourlyGrossHistory[latestKey] : 0;
      merged.salaryAmount = typeof latestRate === 'number' && !isNaN(latestRate) ? latestRate : 0;
    }
  } else if (
    (merged.salaryType === 'hourly_gross' || merged.salaryType === 'hourly_net') &&
    merged.salaryAmount > 5000
  ) {
    merged.salaryAmount = Number((merged.salaryAmount / 225).toFixed(4));
  }
  if (typeof rawSettings?.bonusHours !== 'number' || isNaN(rawSettings.bonusHours) || rawSettings.bonusHours < 0) {
    merged.bonusHours = DEFAULT_SETTINGS.bonusHours;
  }
  if (typeof rawSettings?.minWageNet !== 'number' || isNaN(rawSettings.minWageNet)) {
    merged.minWageNet = Math.round((merged.minWage || DEFAULT_SETTINGS.minWage) * 0.85 * 100) / 100;
  }
  if (typeof merged.stampTaxRate !== 'number' || isNaN(merged.stampTaxRate)) {
    merged.stampTaxRate = DEFAULT_SETTINGS.stampTaxRate;
  }
  if (typeof merged.legislationYear !== 'number' || isNaN(merged.legislationYear)) {
    merged.legislationYear = DEFAULT_SETTINGS.legislationYear;
  }
  if (!merged.legislationPeriod) {
    merged.legislationPeriod = String(merged.legislationYear ?? 2027);
  }
  if (typeof merged.remoteAutoSync !== 'boolean') {
    merged.remoteAutoSync = DEFAULT_SETTINGS.remoteAutoSync;
  }
  if (typeof merged.deductSickLeave !== 'boolean') {
    merged.deductSickLeave = DEFAULT_SETTINGS.deductSickLeave;
  }
  if (typeof merged.remoteConfigUrl !== 'string') {
    merged.remoteConfigUrl = DEFAULT_SETTINGS.remoteConfigUrl;
  }

  if (merged.childAssistKind !== 'net') {
    merged.childAssistKind = 'gross';
  }
  if (merged.fuelAssistKind !== 'net') {
    merged.fuelAssistKind = 'gross';
  }

  return merged;
}

export function mergeAppData(parsed?: Partial<AppData> | null, nowIso = new Date().toISOString()): AppData {
  const rawEntries = isPlainObject(parsed?.entries) ? parsed.entries : {};
  const normalizedEntries: Record<string, DayEntry> = {};
  for (const [key, val] of Object.entries(rawEntries)) {
    normalizedEntries[key] = normalizeDayEntry(val);
  }

  return {
    version: 1,
    settings: mergeSettings(parsed?.settings, nowIso),
    entries: normalizedEntries,
  };
}

export function loadData(): AppData {
  const nowIso = new Date().toISOString();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AppData>;
      return mergeAppData(parsed, nowIso);
    }
  } catch {
    // corrupted storage falls through to defaults
  }
  return mergeAppData(null, nowIso);
}

export function saveData(data: AppData): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

export function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

export const MONTH_NAMES = [
  'Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran',
  'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık',
];

export function dayKey(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function getEntry(data: AppData, key: string): DayEntry {
  return normalizeDayEntry(data?.entries?.[key]);
}

export function fmtTL(n: number): string {
  return n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
