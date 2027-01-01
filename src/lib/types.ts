export type DayStatus = 'normal' | 'annual' | 'sick' | 'unpaid';

export type SalaryType = 'hourly_gross' | 'hourly_net' | 'monthly_gross' | 'monthly_net';

export type MonthBasis = 'actual' | 'fixed30';

export interface OvertimeEntry {
  hours: number;
  type: 'weekday' | 'holiday';
}

export interface ExtraPayment {
  id: string;
  amount: number;
  kind: 'gross' | 'net';
  desc: string;
}

export interface DeductionEntry {
  id: string;
  amount: number;
  desc: string;
}

export interface DayEntry {
  status: DayStatus;
  overtime: OvertimeEntry | null;
  nightHours: number;
  extras: ExtraPayment[];
  deductions: DeductionEntry[];
}

export interface Benefit {
  id: string;
  name: string;
  amount: number;
  kind: 'gross' | 'net';
  basis?: 'monthly' | 'daily';
}

export interface FixedExpense {
  id: string;
  name: string;
  amount: number;
}

export interface InKindBenefit {
  id: string;
  name: string;
  grossAmount: number;
}

export interface CashSocialBenefit {
  id: string;
  name: string;
  grossAmount: number;
}

export interface MonthlySocialOverride {
  childAssistAmount?: number;
  childAssistKind?: 'gross' | 'net';
  fuelAssist?: number;
  fuelAssistKind?: 'gross' | 'net';
  benefits?: Benefit[];
}

export interface TisAppliedDiff {
  label: string;
  periodStart: string;
  periodEnd: string;
  grossDiff: number;
  sgkDiff: number;
  unemploymentDiff: number;
  unionDiff: number;
  taxBaseDiff: number;
  benefitsNetDiff: number;
}

export interface Settings {
  salaryType: SalaryType;
  monthBasis: MonthBasis;
  salaryAmount: number;
  bonusHours: number;
  hourlyGross: number;
  unionHours: number;
  nightRatePct: number;
  weekdayMultiplier: number;
  holidayMultiplier: number;
  minWage: number;
  sgkCeiling: number;
  bracket1: number;
  bracket2: number;
  bracket3: number;
  bracket4: number;
  carriedTaxBase: number;
  hourlyGrossHistory: Record<string, number>;
  autoCarry: boolean;
  annualLeaveEntitlement: number;
  deductSickLeave?: boolean;
  benefits: Benefit[];
  fixedExpenses: FixedExpense[];
  monthlyInKindBenefits?: Record<string, InKindBenefit[]>;
  monthlyCashBenefits?: Record<string, CashSocialBenefit[]>;
  monthlySocialHistory?: Record<string, MonthlySocialOverride>;
  monthlyTisDiff?: Record<string, TisAppliedDiff>;
  childCount: number;
  childAssistAmount: number;
  childAssistKind?: 'gross' | 'net';
  fuelAssist: number;
  fuelAssistKind?: 'gross' | 'net';
  employmentStartDate: string;
  severanceCeiling: number;
  expectedInflationPct?: number;
  lastBackupAt?: string;
  firstUsedAt?: string;
  stampTaxRate?: number;
  minWageNet?: number;
  legislationYear?: number;
  legislationPeriod?: string;
  legislationUpdatedAt?: string;
  legislationSource?: 'default' | 'manual' | 'remote';
  remoteConfigUrl?: string;
  remoteAutoSync?: boolean;
  lastRemoteCheckAt?: string;
}

export interface AppData {
  version: number;
  settings: Settings;
  entries: Record<string, DayEntry>;
}

export const DEFAULT_REMOTE_CONFIG_URL = 'https://gist.githubusercontent.com/behyaz61-png/607d07d0b4048237d44493c271826525/raw/mevzuat-config.json';

export const DEFAULT_SETTINGS: Settings = {
  salaryType: 'hourly_gross',
  monthBasis: 'actual',
  salaryAmount: 0,
  bonusHours: 75,
  hourlyGross: 0,
  unionHours: 7.5,
  nightRatePct: 10,
  weekdayMultiplier: 1.5,
  holidayMultiplier: 2.0,
  minWage: 42966,
  minWageNet: 36521.1,
  sgkCeiling: 386694,
  stampTaxRate: 0.00759,
  bracket1: 240000,
  bracket2: 500000,
  bracket3: 1900000,
  bracket4: 6700000,
  carriedTaxBase: 0,
  hourlyGrossHistory: {},
  autoCarry: true,
  annualLeaveEntitlement: 14,
  deductSickLeave: true,
  benefits: [],
  fixedExpenses: [],
  childCount: 0,
  childAssistAmount: 407.71,
  childAssistKind: 'gross',
  fuelAssist: 3990.12,
  fuelAssistKind: 'gross',
  employmentStartDate: '',
  severanceCeiling: 88475.84,
  legislationYear: 2027,
  legislationPeriod: '2027',
  legislationSource: 'default',
  remoteConfigUrl: DEFAULT_REMOTE_CONFIG_URL,
  remoteAutoSync: true,
};

export function emptyDayEntry(): DayEntry {
  return {
    status: 'normal',
    overtime: null,
    nightHours: 0,
    extras: [],
    deductions: [],
  };
}

export function isDayEmpty(e: DayEntry): boolean {
  return (
    e.status === 'normal' &&
    !e.overtime &&
    !e.nightHours &&
    e.extras.length === 0 &&
    e.deductions.length === 0
  );
}
