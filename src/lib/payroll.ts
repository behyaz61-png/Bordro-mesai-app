import type { Benefit, DayEntry, Settings } from './types';
import { dayKey, daysInMonth, fmtTL } from './storage';

const DAMGA_RATE = 0.00759;
const SGK_WORKER = 0.14;
const UNEMPLOYMENT_WORKER = 0.01;
const NORMAL_HOURS = 7.5;
const DEFAULT_BONUS_HOURS = 75;
const MIN_WAGE_EXEMPT_RATIO = 0.85;

export function getBonusHours(s?: Settings): number {
  const b = s?.bonusHours;
  return typeof b === 'number' && !isNaN(b) && b >= 0 ? b : DEFAULT_BONUS_HOURS;
}

export function getBaseDays(s: Settings | undefined, year: number, month: number): number {
  return s?.monthBasis === 'fixed30' ? 30 : daysInMonth(year, month);
}

export function benefitAmountForDays(b: Benefit, workedDays: number): number {
  const amt = Math.max(0, b.amount || 0);
  return b.basis === 'daily' ? amt * Math.max(0, workedDays) : amt;
}

export function getStampRate(s?: Settings): number {
  const r = s?.stampTaxRate;
  return typeof r === 'number' && !isNaN(r) && r >= 0 ? r : DAMGA_RATE;
}

export function formatStampRatePct(s?: Settings): string {
  const pct = getStampRate(s) * 100;
  return pct.toLocaleString('tr-TR', { minimumFractionDigits: 3, maximumFractionDigits: 4 });
}

export interface TaxBreakdown {
  tax: number;
  stamp: number;
  exemption: number;
}

function bracketTax(cumulativeBase: number, s: Settings): number {
  // Absolute cumulative thresholds: portion of income up to each limit is taxed
  // at that bracket's rate, so crossing a limit (e.g. 1.5M) splits the month's
  // base between the lower and upper bracket rates.
  const t1 = s.bracket1;
  const t2 = s.bracket2;
  const t3 = s.bracket3;
  const t4 = s.bracket4;
  let tax = 0;
  if (cumulativeBase <= 0) return 0;
  tax += Math.min(cumulativeBase, t1) * 0.15;
  if (t2 > t1 && cumulativeBase > t1) tax += Math.max(0, Math.min(cumulativeBase, t2) - t1) * 0.20;
  if (t3 > t2 && cumulativeBase > t2) tax += Math.max(0, Math.min(cumulativeBase, t3) - t2) * 0.27;
  if (t4 > t3 && cumulativeBase > t3) tax += Math.max(0, Math.min(cumulativeBase, t4) - t3) * 0.35;
  if (cumulativeBase > t4) tax += (cumulativeBase - t4) * 0.40;
  return tax;
}

function marginalRate(cumulativeBase: number, s: Settings): number {
  if (cumulativeBase <= s.bracket1) return 0.15;
  if (cumulativeBase <= s.bracket2) return 0.20;
  if (cumulativeBase <= s.bracket3) return 0.27;
  if (cumulativeBase <= s.bracket4) return 0.35;
  return 0.40;
}

export interface TaxProgress {
  rate: number;
  nextRate: number | null;
  nextThreshold: number | null;
  remaining: number;
  percent: number;
}

export function taxProgress(cumulativeBase: number, s: Settings): TaxProgress {
  const thresholds = [s.bracket1, s.bracket2, s.bracket3, s.bracket4];
  const index = thresholds.findIndex((threshold) => cumulativeBase <= threshold);
  const nextThreshold = index === -1 ? null : thresholds[index];
  const previousThreshold = index <= 0 ? 0 : thresholds[index - 1];
  const range = nextThreshold === null ? Math.max(s.bracket4 - s.bracket3, 1) : Math.max(nextThreshold - previousThreshold, 1);
  const percent = nextThreshold === null ? 100 : Math.min(100, Math.max(0, ((cumulativeBase - previousThreshold) / range) * 100));
  return {
    rate: marginalRate(cumulativeBase, s),
    nextRate: nextThreshold === null ? null : marginalRate(nextThreshold + 0.01, s),
    nextThreshold,
    remaining: nextThreshold === null ? 0 : Math.max(0, nextThreshold - cumulativeBase),
    percent,
  };
}

function bracketTransitionLabel(endCum: number, startCum: number, s: Settings): string {
  const crossed = [s.bracket1, s.bracket2, s.bracket3, s.bracket4].filter((t) => endCum > t && startCum <= t);
  const rates = new Set<number>();
  rates.add(marginalRate(startCum > 0 ? startCum : 1, s));
  rates.add(marginalRate(endCum, s));
  if (crossed.length > 0) {
    const seq = [...rates].sort((a, b) => a - b).map((r) => `%${(r * 100).toFixed(0)}`);
    return `${seq.join(' -> ')} dilim geçişi`;
  }
  return `%${(marginalRate(endCum, s) * 100).toFixed(0)} dilim`;
}

export function computeTax(
  monthIncomeTaxBase: number,
  monthStampBase: number,
  carriedBase: number,
  year: number,
  month: number,
  s: Settings,
): TaxBreakdown {
  const prevCum = carriedBase;
  const cum = prevCum + monthIncomeTaxBase;

  const prevTax = bracketTax(prevCum, s);
  const cumTax = bracketTax(cum, s);
  const incomeTax = Math.max(0, cumTax - prevTax);

  const stampRate = getStampRate(s);
  const stampTax = monthStampBase * stampRate;

  // Minimum wage exemption simulation: min-wage earner's cumulative tax base
  // from January through the selected month (0-based `month`), taxed via brackets.
  // Stamp exemption applies to the full gross minimum wage each month.
  const minWageMonthly = s.minWage * MIN_WAGE_EXEMPT_RATIO;
  const mwPrevCum = minWageMonthly * month;
  const mwCum = minWageMonthly * (month + 1);
  const mwIncomeTax = bracketTax(mwCum, s) - bracketTax(mwPrevCum, s);
  const mwStamp = s.minWage * stampRate;
  const mwExemption = mwIncomeTax + mwStamp;

  const applied = Math.min(mwExemption, incomeTax + stampTax);
  return { tax: incomeTax, stamp: stampTax, exemption: applied };
}

export interface EffectiveSocial {
  childAssistAmount: number;
  childAssistKind: 'gross' | 'net';
  fuelAssist: number;
  fuelAssistKind: 'gross' | 'net';
  benefits: Benefit[];
}

export function socialForMonth(s: Settings, year: number, month: number): EffectiveSocial {
  const target = `${year}-${String(month + 1).padStart(2, '0')}`;
  const history = s.monthlySocialHistory ?? {};
  const effectiveKey = Object.keys(history)
    .filter((key) => key <= target)
    .sort()
    .pop();
  const ov = effectiveKey ? history[effectiveKey] : undefined;
  return {
    childAssistAmount: ov?.childAssistAmount ?? s.childAssistAmount ?? 0,
    childAssistKind: ov?.childAssistKind ?? s.childAssistKind ?? 'gross',
    fuelAssist: ov?.fuelAssist ?? s.fuelAssist ?? 0,
    fuelAssistKind: ov?.fuelAssistKind ?? s.fuelAssistKind ?? 'gross',
    benefits: ov?.benefits ?? s.benefits,
  };
}

interface SocialGrossInput {
  baseRegularGross: number;
  regularUnion: number;
  inKindGross: number;
  tisGross: number;
  tisSgk: number;
  tisUnemp: number;
  tisUnion: number;
  tisTaxBase: number;
  carried: number;
  year: number;
  month: number;
  s: Settings;
  social: EffectiveSocial;
}

function resolveSocialGross(input: SocialGrossInput): {
  childAssist: number;
  childSgkExempt: number;
  fuelAssist: number;
} {
  const {
    baseRegularGross,
    regularUnion,
    inKindGross,
    tisGross,
    tisSgk,
    tisUnemp,
    tisUnion,
    tisTaxBase,
    carried,
    year,
    month,
    s,
    social,
  } = input;

  const childCount = s.childCount ?? 0;
  const rawChildTotal = Math.max(0, childCount * social.childAssistAmount);
  const rawFuel = Math.max(0, social.fuelAssist);
  const isChildNet = social.childAssistKind === 'net' && rawChildTotal > 0;
  const isFuelNet = social.fuelAssistKind === 'net' && rawFuel > 0;

  if (!isChildNet && !isFuelNet) {
    return {
      childAssist: rawChildTotal,
      childSgkExempt: Math.min(childCount, 2) * Math.max(0, social.childAssistAmount),
      fuelAssist: rawFuel,
    };
  }

  const evalNetForSocial = (cGrossTotal: number, fGross: number): number => {
    const cSgkExempt = childCount > 0 ? (Math.min(childCount, 2) / childCount) * cGrossTotal : 0;
    const regGross = baseRegularGross + cGrossTotal + fGross;
    const totGross = regGross + inKindGross + tisGross;
    const sgkBaseTot = Math.max(0, regGross - cSgkExempt);
    const sgkApp = Math.min(sgkBaseTot, s.sgkCeiling);
    const regSgk = sgkApp * SGK_WORKER;
    const regUnemp = sgkApp * UNEMPLOYMENT_WORKER;
    const tb =
      Math.max(0, regGross - cGrossTotal - regSgk - regUnemp - regularUnion) +
      tisTaxBase +
      inKindGross;
    const { tax, stamp, exemption } = computeTax(tb, totGross, carried, year, month, s);
    return (
      totGross -
      (regSgk + tisSgk + regUnemp + tisUnemp + regularUnion + tisUnion + tax + stamp - exemption)
    );
  };

  const solveMargin = (
    targetDelta: number,
    evalAt: (x: number) => number,
    baseNet: number,
  ): number => {
    if (targetDelta <= 0) return 0;
    if (evalAt(0) - baseNet >= targetDelta) return 0;
    let lo = 0;
    let hi = Math.max(100, targetDelta * 2.5);
    while (evalAt(hi) - baseNet < targetDelta && hi < 10_000_000) {
      hi *= 2;
    }
    for (let i = 0; i < 48; i++) {
      const mid = (lo + hi) / 2;
      if (evalAt(mid) - baseNet >= targetDelta) hi = mid;
      else lo = mid;
    }
    return (lo + hi) / 2;
  };

  let childAssist = rawChildTotal;
  let fuelAssist = rawFuel;

  if (isChildNet && isFuelNet) {
    fuelAssist = solveMargin(rawFuel, (f) => evalNetForSocial(0, f), evalNetForSocial(0, 0));
    for (let iter = 0; iter < 3; iter++) {
      const baseWithoutChild = evalNetForSocial(0, fuelAssist);
      childAssist = solveMargin(
        rawChildTotal,
        (c) => evalNetForSocial(c, fuelAssist),
        baseWithoutChild,
      );
      const baseWithoutFuel = evalNetForSocial(childAssist, 0);
      fuelAssist = solveMargin(
        rawFuel,
        (f) => evalNetForSocial(childAssist, f),
        baseWithoutFuel,
      );
    }
  } else if (isChildNet) {
    const baseWithoutChild = evalNetForSocial(0, fuelAssist);
    childAssist = solveMargin(
      rawChildTotal,
      (c) => evalNetForSocial(c, fuelAssist),
      baseWithoutChild,
    );
  } else if (isFuelNet) {
    const baseWithoutFuel = evalNetForSocial(childAssist, 0);
    fuelAssist = solveMargin(
      rawFuel,
      (f) => evalNetForSocial(childAssist, f),
      baseWithoutFuel,
    );
  }

  const childSgkExempt =
    childCount > 0 ? (Math.min(childCount, 2) / childCount) * childAssist : 0;
  return { childAssist, childSgkExempt, fuelAssist };
}

function solveHourlyGrossForTargetBaseNet(
  targetNet: number,
  year: number,
  month: number,
  carried: number,
  s: Settings,
): number {
  if (!isFinite(targetNet) || targetNet <= 0) return 0;

  const baseDays = getBaseDays(s, year, month);
  const baseHours = baseDays * NORMAL_HOURS;
  const bonusH = getBonusHours(s);
  const social = socialForMonth(s, year, month);
  const benefitsGross = social.benefits
    .filter((b) => b.kind === 'gross')
    .reduce((a, b) => a + benefitAmountForDays(b, baseDays), 0);
  const benefitsNet = social.benefits
    .filter((b) => b.kind === 'net')
    .reduce((a, b) => a + benefitAmountForDays(b, baseDays), 0);

  const evalBaseNet = (r: number): number => {
    const normalGross = baseHours * r;
    const bonusGross = bonusH * r;
    const unionDeduction = s.unionHours * r;
    const baseRegularGross = normalGross + bonusGross + benefitsGross;
    const { childAssist, childSgkExempt, fuelAssist } = resolveSocialGross({
      baseRegularGross,
      regularUnion: unionDeduction,
      inKindGross: 0,
      tisGross: 0,
      tisSgk: 0,
      tisUnemp: 0,
      tisUnion: 0,
      tisTaxBase: 0,
      carried,
      year,
      month,
      s,
      social,
    });
    const totalGrossBeforeCeil = baseRegularGross + childAssist + fuelAssist;
    const sgkBaseTotal = Math.max(0, totalGrossBeforeCeil - childSgkExempt);
    const sgkApplied = Math.min(sgkBaseTotal, s.sgkCeiling);
    const sgk = sgkApplied * SGK_WORKER;
    const unemployment = sgkApplied * UNEMPLOYMENT_WORKER;
    const taxBase = Math.max(0, totalGrossBeforeCeil - childAssist - sgk - unemployment - unionDeduction);
    const { tax: incomeTax, stamp: stampTax, exemption } = computeTax(
      taxBase,
      totalGrossBeforeCeil,
      carried,
      year,
      month,
      s,
    );
    const totalDeductions = sgk + unemployment + unionDeduction + incomeTax + stampTax - exemption;
    return totalGrossBeforeCeil - totalDeductions + benefitsNet;
  };

  if (evalBaseNet(0) >= targetNet) return 0;

  let lo = 0;
  let hi = Math.max(1, targetNet / Math.max(1, baseHours + bonusH)) * 2.5;
  while (evalBaseNet(hi) < targetNet && hi < 1_000_000) {
    hi *= 2;
  }

  for (let i = 0; i < 64; i++) {
    const mid = (lo + hi) / 2;
    if (evalBaseNet(mid) >= targetNet) hi = mid;
    else lo = mid;
  }

  return (lo + hi) / 2;
}

export function hourlyGrossForMonth(
  s: Settings,
  year: number,
  month: number,
  carriedOverride?: number,
): number {
  const salaryType = s.salaryType ?? 'hourly_gross';
  const rawSalary = Number(s.salaryAmount);
  const rawHourly = Number(s.hourlyGross);
  const salaryAmt = !isNaN(rawSalary) && rawSalary > 0 ? rawSalary : 0;
  const hourlyAmt = !isNaN(rawHourly) && rawHourly > 0 ? rawHourly : 0;
  const monthlyTargetAmt = salaryAmt > 0 ? salaryAmt : hourlyAmt;

  if (salaryType === 'monthly_gross') {
    return monthlyTargetAmt / 225;
  }

  if (salaryType === 'monthly_net') {
    if (monthlyTargetAmt <= 0) return 0;
    const carried = carriedOverride ?? s.carriedTaxBase ?? 0;
    return solveHourlyGrossForTargetBaseNet(monthlyTargetAmt, year, month, carried, s);
  }

  if (salaryType === 'hourly_net') {
    if (salaryAmt <= 0) return 0;
    const baseHours = getBaseDays(s, year, month) * NORMAL_HOURS;
    const bonusH = getBonusHours(s);
    const carried = carriedOverride ?? s.carriedTaxBase ?? 0;
    return solveHourlyGrossForTargetBaseNet(salaryAmt * (baseHours + bonusH), year, month, carried, s);
  }

  const target = `${year}-${String(month + 1).padStart(2, '0')}`;
  const history = s.hourlyGrossHistory ?? {};
  const effectiveKey = Object.keys(history)
    .filter((key) => key <= target)
    .sort()
    .pop();
  if (effectiveKey) return history[effectiveKey];
  if (hourlyAmt > 0) {
    return hourlyAmt;
  }
  return salaryAmt;
}



export function monthKey(year: number, month: number): string {
  return `${year}-${String(month + 1).padStart(2, '0')}`;
}

export function parseMonthKey(key: string): { year: number; month: number } {
  const [yStr, mStr] = key.split('-');
  const year = Number(yStr) || new Date().getFullYear();
  const month = Math.max(0, Math.min(11, (Number(mStr) || 1) - 1));
  return { year, month };
}

export function nextMonthKey(key: string): string {
  const { year, month } = parseMonthKey(key);
  const d = new Date(year, month + 1, 1);
  return monthKey(d.getFullYear(), d.getMonth());
}

export function enumerateMonthKeys(
  startKey: string,
  endKey: string,
): { key: string; year: number; month: number }[] {
  if (endKey < startKey) return [];
  const start = parseMonthKey(startKey);
  const end = parseMonthKey(endKey);
  const list: { key: string; year: number; month: number }[] = [];
  let y = start.year;
  let m = start.month;
  let guard = 0;
  while ((y < end.year || (y === end.year && m <= end.month)) && guard < 120) {
    list.push({ key: monthKey(y, m), year: y, month: m });
    m += 1;
    if (m > 11) {
      m = 0;
      y += 1;
    }
    guard += 1;
  }
  return list;
}

export function annualLeaveUsed(year: number, entries: Record<string, DayEntry>): number {
  let count = 0;
  for (const key of Object.keys(entries)) {
    if (!key.startsWith(`${year}-`)) continue;
    if (entries[key].status === 'annual') count += 1;
  }
  return count;
}

export interface PayrollLine {
  label: string;
  detail?: string;
  amount: number;
  kind: 'earning' | 'deduction' | 'total' | 'net' | 'info';
}

export interface InKindBreakdown {
  id: string;
  name: string;
  grossAmount: number;
  incomeTax: number;
  stampTax: number;
  totalTax: number;
  netDeducted: number;
}

export interface CashSocialBreakdown {
  id: string;
  name: string;
  grossAmount: number;
  sgkAndUnemployment: number;
  incomeTax: number;
  stampTax: number;
  totalDeductions: number;
  netAdded: number;
}

export interface PayrollResult {
  lines: PayrollLine[];
  netSalary: number;
  totalGross: number;
  totalDeductions: number;
  normalGross: number;
  bonusGross: number;
  overtimeGross: number;
  overtimeHours: number;
  weekdayOvertimeHours: number;
  weekdayOvertimeGross: number;
  holidayOvertimeHours: number;
  holidayOvertimeGross: number;
  nightGross: number;
  nightHours: number;
  childAssist: number;
  childSgkExempt: number;
  fuelAssist: number;
  benefitsGross: number;
  benefitsNet: number;
  cashSocialGross: number;
  inKindGross: number;
  inKindNetDeducted: number;
  inKindBreakdowns: InKindBreakdown[];
  cashSocialBreakdowns: CashSocialBreakdown[];
  tisGross: number;
  tisSgk: number;
  tisUnemp: number;
  tisUnion: number;
  tisTaxBase: number;
  tisBenefitsNet: number;
  extrasGross: number;
  extrasNet: number;
  unpaidDeduction: number;
  unpaidDays: number;
  sickDeduction: number;
  sickDays: number;
  sgk: number;
  unemployment: number;
  unionDeduction: number;
  incomeTax: number;
  stampTax: number;
  taxExemption: number;
  netDeductions: number;
  sgkBase: number;
  taxBase: number;
  carried: number;
}

// Auto-carry: sum the income-tax base of each month of the SAME calendar year
// from January through month-1. Previous years are never carried over; the
// cumulative base restarts at 0 every January (bracket resets to %15).
export function computeCarriedTaxBase(
  year: number,
  month: number,
  s: Settings,
  entries: Record<string, DayEntry>,
): number {
  let running = 0;
  for (let m = 0; m < month; m++) {
    running += computePayroll(year, m, entries, s, running).taxBase;
  }
  return running;
}

export function computePayroll(
  year: number,
  month: number,
  entries: Record<string, DayEntry>,
  s: Settings,
  carriedBaseOverride?: number,
): PayrollResult {
  const dim = daysInMonth(year, month);

  let carried = carriedBaseOverride ?? s.carriedTaxBase;
  if (carriedBaseOverride === undefined && s.autoCarry) {
    // Cumulative base always restarts within the calendar year: January starts from 0.
    carried = month > 0 ? computeCarriedTaxBase(year, month, s, entries) : 0;
  }

  const rate = hourlyGrossForMonth(s, year, month, carried);
  const bonusHours = getBonusHours(s);

  let unpaidDays = 0;
  let sickDays = 0;
  let nonNormalDays = 0;
  let otWeekday = 0;
  let otHoliday = 0;
  let nightHours = 0;
  let extrasGross = 0;
  let extrasNet = 0;

  for (let d = 1; d <= dim; d++) {
    const key = dayKey(year, month, d);
    const e = entries[key];
    if (!e) continue;
    if (e.status === 'unpaid') unpaidDays += 1;
    if (e.status === 'sick') sickDays += 1;
    if (e.status === 'unpaid' || e.status === 'annual' || e.status === 'sick') {
      nonNormalDays += 1;
    }
    if (e.overtime && e.overtime.hours > 0) {
      if (e.overtime.type === 'weekday') otWeekday += e.overtime.hours;
      else otHoliday += e.overtime.hours;
    }
    nightHours += e.nightHours || 0;
    for (const x of e.extras ?? []) {
      if (x.kind === 'gross') extrasGross += x.amount;
      else extrasNet += x.amount;
    }
  }

  const baseDays = getBaseDays(s, year, month);
  const benefitWorkedDays = Math.max(0, baseDays - nonNormalDays);
  const deductSick = s.deductSickLeave !== false;
  const unpaidHours = unpaidDays * NORMAL_HOURS;
  const sickHours = deductSick ? sickDays * NORMAL_HOURS : 0;
  const normalHours = Math.max(0, baseDays * NORMAL_HOURS - unpaidHours - sickHours);
  const normalGross = normalHours * rate;
  const bonusGross = bonusHours * rate;

  const otGrossWd = otWeekday * s.weekdayMultiplier * rate;
  const otGrossHd = otHoliday * s.holidayMultiplier * rate;
  const overtimeGross = otGrossWd + otGrossHd;
  const overtimeHours = otWeekday + otHoliday;

  const nightGross = nightHours * rate * (s.nightRatePct / 100);
  const unpaidDeduction = unpaidHours * rate;
  const sickDeduction = sickHours * rate;

  const social = socialForMonth(s, year, month);
  const benefitsGross = social.benefits
    .filter((b) => b.kind === 'gross')
    .reduce((a, b) => a + benefitAmountForDays(b, benefitWorkedDays), 0);
  const benefitsNet = social.benefits
    .filter((b) => b.kind === 'net')
    .reduce((a, b) => a + benefitAmountForDays(b, benefitWorkedDays), 0);

  const childCount = s.childCount ?? 0;

  const mKey = monthKey(year, month);
  const cashSocialItems = (s.monthlyCashBenefits?.[mKey] ?? []).filter((b) => b.grossAmount > 0);
  const cashSocialGross = cashSocialItems.reduce((sum, b) => sum + b.grossAmount, 0);

  const inKindItems = (s.monthlyInKindBenefits?.[mKey] ?? []).filter((b) => b.grossAmount > 0);
  const inKindGross = inKindItems.reduce((sum, b) => sum + b.grossAmount, 0);

  const tisDiff = s.monthlyTisDiff?.[mKey];
  const tisGross = tisDiff ? Math.max(0, tisDiff.grossDiff) : 0;
  const tisSgk = tisDiff ? Math.max(0, tisDiff.sgkDiff) : 0;
  const tisUnemp = tisDiff ? Math.max(0, tisDiff.unemploymentDiff) : 0;
  const tisUnion = tisDiff ? Math.max(0, tisDiff.unionDiff) : 0;
  const tisTaxBase = tisDiff ? Math.max(0, tisDiff.taxBaseDiff) : 0;
  const tisBenefitsNet = tisDiff ? tisDiff.benefitsNetDiff : 0;

  const regularUnion = s.unionHours * rate;
  const baseRegularGross =
    normalGross +
    bonusGross +
    overtimeGross +
    nightGross +
    benefitsGross +
    cashSocialGross +
    extrasGross;

  const { childAssist, childSgkExempt, fuelAssist } = resolveSocialGross({
    baseRegularGross,
    regularUnion,
    inKindGross,
    tisGross,
    tisSgk,
    tisUnemp,
    tisUnion,
    tisTaxBase,
    carried,
    year,
    month,
    s,
    social,
  });

  // Regular gross (subject to SGK, up to ceiling)
  const regularGrossBeforeCeil = baseRegularGross + childAssist + fuelAssist;

  // Total gross includes in-kind benefits (ayni yardımlar) and any retroactive TİS diff paid this month
  const totalGrossBeforeCeil = regularGrossBeforeCeil + inKindGross + tisGross;

  // SGK base: fuel, extra day payments, cash social benefits and fixed benefits are taxable;
  // child assistance (up to 2 children) and in-kind benefits (ayni yardımlar) are exempt from SGK.
  const sgkBaseTotal = Math.max(0, regularGrossBeforeCeil - childSgkExempt);
  let sgkApplied = sgkBaseTotal;
  let sgkCapped = false;
  if (sgkBaseTotal > s.sgkCeiling) {
    sgkApplied = s.sgkCeiling;
    sgkCapped = true;
  }
  const regularSgk = sgkApplied * SGK_WORKER;
  const regularUnemp = sgkApplied * UNEMPLOYMENT_WORKER;
  const sgk = regularSgk + tisSgk;
  const unemployment = regularUnemp + tisUnemp;

  const unionDeduction = regularUnion + tisUnion;

  // Income-tax base: child assistance is exempt; in-kind benefits and TİS diff tax base are added to income-tax and stamp-tax bases.
  const taxBaseWithoutInKind =
    Math.max(0, regularGrossBeforeCeil - childAssist - regularSgk - regularUnemp - regularUnion) +
    tisTaxBase;
  const taxBase = taxBaseWithoutInKind + inKindGross;

  const { tax: incomeTax, stamp: stampTax, exemption } = computeTax(
    taxBase,
    totalGrossBeforeCeil,
    carried,
    year,
    month,
    s,
  );

  // Per-item breakdown for Cash Social Benefits (marginal legal deductions & net addition)
  const cashSocialBreakdowns: CashSocialBreakdown[] = [];
  if (cashSocialItems.length > 0) {
    let runGross = regularGrossBeforeCeil - cashSocialGross;
    let runSgkApplied = Math.min(Math.max(0, runGross - childSgkExempt), s.sgkCeiling);
    let runSgk = runSgkApplied * (SGK_WORKER + UNEMPLOYMENT_WORKER);
    let runTaxBase = Math.max(0, runGross - childAssist - runSgk - unionDeduction);
    let runTax = computeTax(runTaxBase, runGross, carried, year, month, s);
    for (const item of cashSocialItems) {
      const nextGross = runGross + item.grossAmount;
      const nextSgkApplied = Math.min(Math.max(0, nextGross - childSgkExempt), s.sgkCeiling);
      const nextSgk = nextSgkApplied * (SGK_WORKER + UNEMPLOYMENT_WORKER);
      const nextTaxBase = Math.max(0, nextGross - childAssist - nextSgk - unionDeduction);
      const nextTax = computeTax(nextTaxBase, nextGross, carried, year, month, s);

      const itemSgk = Math.max(0, nextSgk - runSgk);
      const itemIncomeTax = Math.max(0, nextTax.tax - runTax.tax);
      const itemStampTax = item.grossAmount * getStampRate(s);
      const itemExemptionDelta = Math.max(0, nextTax.exemption - runTax.exemption);
      const itemTotalDed = Math.max(0, itemSgk + itemIncomeTax + itemStampTax - itemExemptionDelta);
      const itemNetAdded = Math.max(0, item.grossAmount - itemTotalDed);

      cashSocialBreakdowns.push({
        id: item.id,
        name: item.name,
        grossAmount: item.grossAmount,
        sgkAndUnemployment: itemSgk,
        incomeTax: itemIncomeTax,
        stampTax: itemStampTax,
        totalDeductions: itemTotalDed,
        netAdded: itemNetAdded,
      });

      runGross = nextGross;
      runSgk = nextSgk;
      runTax = nextTax;
    }
  }

  // Per-item breakdown for In-Kind Benefits (SGK-exempt; GV + DV deducted -> remaining net deducted in Özel Kesintiler)
  const inKindBreakdowns: InKindBreakdown[] = [];
  if (inKindItems.length > 0) {
    let runTaxBase = taxBaseWithoutInKind;
    let runStampBase = regularGrossBeforeCeil;
    let runTax = computeTax(runTaxBase, runStampBase, carried, year, month, s);
    for (const item of inKindItems) {
      const nextTaxBase = runTaxBase + item.grossAmount;
      const nextStampBase = runStampBase + item.grossAmount;
      const nextTax = computeTax(nextTaxBase, nextStampBase, carried, year, month, s);

      const itemIncomeTax = Math.max(0, nextTax.tax - runTax.tax);
      const itemStampTax = item.grossAmount * getStampRate(s);
      const itemExemptionDelta = Math.max(0, nextTax.exemption - runTax.exemption);
      const itemTotalTax = Math.max(0, itemIncomeTax + itemStampTax - itemExemptionDelta);
      const itemNetDeducted = Math.max(0, item.grossAmount - itemTotalTax);

      inKindBreakdowns.push({
        id: item.id,
        name: item.name,
        grossAmount: item.grossAmount,
        incomeTax: itemIncomeTax,
        stampTax: itemStampTax,
        totalTax: itemTotalTax,
        netDeducted: itemNetDeducted,
      });

      runTaxBase = nextTaxBase;
      runStampBase = nextStampBase;
      runTax = nextTax;
    }
  }
  const inKindNetDeducted = inKindBreakdowns.reduce((sum, x) => sum + x.netDeducted, 0);

  let netDeductions = 0;
  for (let d = 1; d <= dim; d++) {
    const key = dayKey(year, month, d);
    const e = entries[key];
    if (!e) continue;
    for (const dd of e.deductions ?? []) netDeductions += dd.amount;
  }

  const totalDeductions =
    sgk +
    unemployment +
    unionDeduction +
    incomeTax +
    stampTax -
    exemption +
    netDeductions +
    inKindNetDeducted +
    extrasNet;
  const netSalary = totalGrossBeforeCeil - totalDeductions + benefitsNet + tisBenefitsNet;

  const deductedSickDays = deductSick ? sickDays : 0;
  const deductedLeaveDays = unpaidDays + deductedSickDays;
  const deductedLeaveAmount = unpaidDeduction + sickDeduction;

  const normalDetailNotes: string[] = [];
  if (unpaidDays > 0) normalDetailNotes.push(`${unpaidDays} gün ücretsiz izin`);
  if (deductSick && sickDays > 0) normalDetailNotes.push(`${sickDays} gün rapor`);
  const normalDetailSuffix = normalDetailNotes.length > 0 ? ` (${normalDetailNotes.join(', ')})` : '';

  const lines: PayrollLine[] = [
    { label: 'Normal Çalışma Brütü', detail: `${normalHours.toFixed(1)} saat x ${rate.toFixed(2)} TL${normalDetailSuffix}`, amount: normalGross, kind: 'earning' },
    { label: 'Sabit İkramiye Brütü', detail: `${bonusHours} saat x ${rate.toFixed(2)} TL`, amount: bonusGross, kind: 'earning' },
    { label: 'Fazla Mesai Brüt Toplamı', detail: `${overtimeHours.toFixed(1)} saat`, amount: overtimeGross, kind: 'earning' },
    { label: 'Gece Vardiyası Farkı', detail: `${nightHours.toFixed(1)} saat`, amount: nightGross, kind: 'earning' },
    {
      label: social.childAssistKind === 'net' ? 'Çocuk Yardımı (Net→Brüt)' : 'Çocuk Yardımı',
      detail:
        childCount > 0
          ? social.childAssistKind === 'net' && social.childAssistAmount > 0
            ? `${childCount} çocuk x ${fmtTL(social.childAssistAmount)} TL net (${fmtTL(childAssist / childCount)} TL brüt)`
            : `${childCount} çocuk x ${social.childAssistAmount.toFixed(2)} TL`
          : undefined,
      amount: childAssist,
      kind: 'earning',
    },
    {
      label: social.fuelAssistKind === 'net' ? 'Yakacak Yardımı (Net→Brüt)' : 'Yakacak Yardımı (Brüt)',
      detail:
        social.fuelAssistKind === 'net' && social.fuelAssist > 0
          ? `Net ${fmtTL(social.fuelAssist)} TL brüte tamamlandı`
          : undefined,
      amount: fuelAssist,
      kind: 'earning',
    },
    ...(benefitsGross > 0 ? [{ label: 'Diğer Sabit Yardımlar (Brüt)', amount: benefitsGross, kind: 'earning' as const }] : []),
    ...(cashSocialGross > 0 ? [{ label: 'Nakit Sosyal Yardımlar (Brüt)', detail: cashSocialItems.map((b) => b.name).join(', '), amount: cashSocialGross, kind: 'earning' as const }] : []),
    ...(inKindGross > 0 ? [{ label: 'Ayni Yardımlar (Brüt)', detail: inKindItems.map((b) => b.name).join(', '), amount: inKindGross, kind: 'earning' as const }] : []),
    ...(tisDiff && tisGross > 0 ? [{ label: 'TİS Geriye Dönük Fark (Brüt)', detail: tisDiff.label, amount: tisGross, kind: 'earning' as const }] : []),
    { label: 'Günlük Ek Ödemeler (Brüt)', amount: extrasGross, kind: 'earning' },
    { label: 'TOPLAM BRÜT KAZANÇ', amount: totalGrossBeforeCeil, kind: 'total' },
    { label: 'SGK İşçi Payı (%14)', detail: sgkCapped ? 'Tavan üzerinden' : childSgkExempt > 0 ? `Çocuk yardımı istisnası: ${fmtTL(childSgkExempt)} TL` : undefined, amount: -sgk, kind: 'deduction' },
    { label: 'İşsizlik Sig. İşçi Payı (%1)', amount: -unemployment, kind: 'deduction' },
    { label: 'Sendika Aidatı', detail: tisUnion > 0 ? `${s.unionHours} saat + TİS farkı` : `${s.unionHours} saat x ${rate.toFixed(2)} TL`, amount: -unionDeduction, kind: 'deduction' },
    { label: 'Gelir Vergisi', detail: bracketTransitionLabel(carried + taxBase, carried, s), amount: -incomeTax, kind: 'deduction' },
    { label: `Damga Vergisi (%${formatStampRatePct(s)})`, amount: -stampTax, kind: 'deduction' },
    { label: 'Asgari Ücret Vergi İstisnası', detail: 'Gelir + damga vergisinden iade', amount: exemption, kind: 'earning' },
    { label: 'Ücretsiz İzin / Rapor Kesintisi', detail: `${deductedLeaveDays} gün x 7,5 saat`, amount: -deductedLeaveAmount, kind: 'deduction' },
    { label: 'Günlük Ek Ödemeler (Net)', amount: -extrasNet, kind: 'deduction' },
  ];

  for (const ik of inKindBreakdowns) {
    lines.push({
      label: `Özel Kesinti — ${ik.name} (Ayni)`,
      detail: `Brüt ${fmtTL(ik.grossAmount)} TL − GV/DV ${fmtTL(ik.totalTax)} TL`,
      amount: -ik.netDeducted,
      kind: 'deduction',
    });
  }

  if (netDeductions > 0) {
    for (let d = 1; d <= dim; d++) {
      const key = dayKey(year, month, d);
      const e = entries[key];
      if (!e) continue;
      for (const dd of e.deductions ?? []) {
        lines.push({ label: `Avans / Kesinti (${d})`, detail: dd.desc || '—', amount: -dd.amount, kind: 'deduction' });
      }
    }
  }
  if (benefitsNet > 0) {
    lines.push({ label: 'Sabit Yan Haklar (Net)', amount: benefitsNet, kind: 'earning' });
  }

  return {
    lines,
    netSalary,
    totalGross: totalGrossBeforeCeil,
    totalDeductions,
    normalGross,
    bonusGross,
    overtimeGross,
    overtimeHours,
    weekdayOvertimeHours: otWeekday,
    weekdayOvertimeGross: otGrossWd,
    holidayOvertimeHours: otHoliday,
    holidayOvertimeGross: otGrossHd,
    nightGross,
    nightHours,
    childAssist,
    childSgkExempt,
    fuelAssist,
    benefitsGross,
    benefitsNet,
    cashSocialGross,
    inKindGross,
    inKindNetDeducted,
    inKindBreakdowns,
    cashSocialBreakdowns,
    tisGross,
    tisSgk,
    tisUnemp,
    tisUnion,
    tisTaxBase,
    tisBenefitsNet,
    extrasGross,
    extrasNet,
    unpaidDeduction,
    unpaidDays,
    sickDeduction,
    sickDays,
    sgk,
    unemployment,
    unionDeduction,
    incomeTax,
    stampTax,
    taxExemption: exemption,
    netDeductions,
    sgkBase: sgkBaseTotal,
    taxBase,
    carried,
  };
}

export interface TargetNetResult {
  valid: boolean;
  reason?: 'missing_rate';
  alreadyMet: boolean;
  neededHours: number;
  extraGross: number;
  projectedNet: number;
  projectedGross: number;
  extraSgk: number;
  extraTax: number;
  startRate: number;
  endRate: number;
  sgkCapped: boolean;
}

export function calculateOvertimeForTargetNet(
  year: number,
  month: number,
  base: PayrollResult,
  s: Settings,
  targetNet: number,
  overtimeType: 'weekday' | 'holiday',
): TargetNetResult {
  const rate = hourlyGrossForMonth(s, year, month, base.carried);
  const multiplier = overtimeType === 'weekday' ? s.weekdayMultiplier : s.holidayMultiplier;
  const startRate = marginalRate(base.carried + base.taxBase, s);

  if (rate <= 0 || multiplier <= 0) {
    return {
      valid: false,
      reason: 'missing_rate',
      alreadyMet: false,
      neededHours: 0,
      extraGross: 0,
      projectedNet: base.netSalary,
      projectedGross: base.totalGross,
      extraSgk: 0,
      extraTax: 0,
      startRate,
      endRate: startRate,
      sgkCapped: base.sgkBase > s.sgkCeiling,
    };
  }

  if (targetNet <= base.netSalary) {
    return {
      valid: true,
      alreadyMet: true,
      neededHours: 0,
      extraGross: 0,
      projectedNet: base.netSalary,
      projectedGross: base.totalGross,
      extraSgk: 0,
      extraTax: 0,
      startRate,
      endRate: startRate,
      sgkCapped: base.sgkBase > s.sgkCeiling,
    };
  }

  const evaluate = (extraHours: number) => {
    const deltaGross = extraHours * multiplier * rate;
    const totalGross = base.totalGross + deltaGross;
    const sgkBaseTotal = Math.max(0, totalGross - base.childSgkExempt - base.inKindGross - base.tisGross);
    const sgkCapped = sgkBaseTotal > s.sgkCeiling;
    const sgkApplied = sgkCapped ? s.sgkCeiling : sgkBaseTotal;
    const regularSgk = sgkApplied * SGK_WORKER;
    const regularUnemp = sgkApplied * UNEMPLOYMENT_WORKER;
    const sgk = regularSgk + base.tisSgk;
    const unemployment = regularUnemp + base.tisUnemp;
    const regularUnion = base.unionDeduction - base.tisUnion;
    const taxBase =
      Math.max(0, totalGross - base.tisGross - base.childAssist - regularSgk - regularUnemp - regularUnion) +
      base.tisTaxBase;
    const { tax: incomeTax, stamp: stampTax, exemption } = computeTax(
      taxBase,
      totalGross,
      base.carried,
      year,
      month,
      s,
    );
    const totalDeductions =
      sgk +
      unemployment +
      base.unionDeduction +
      incomeTax +
      stampTax -
      exemption +
      base.netDeductions +
      base.inKindNetDeducted +
      base.extrasNet;
    const netSalary = totalGross - totalDeductions + base.benefitsNet + base.tisBenefitsNet;
    return {
      deltaGross,
      totalGross,
      sgk,
      unemployment,
      taxBase,
      incomeTax,
      stampTax,
      exemption,
      netSalary,
      sgkCapped,
    };
  };

  let lo = 0;
  let hi = 10;
  while (evaluate(hi).netSalary < targetNet && hi < 100000) {
    hi *= 2;
  }

  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (evaluate(mid).netSalary >= targetNet) hi = mid;
    else lo = mid;
  }

  const finalEval = evaluate(hi);
  const baseTaxNet = base.incomeTax + base.stampTax - base.taxExemption;
  const newTaxNet = finalEval.incomeTax + finalEval.stampTax - finalEval.exemption;

  return {
    valid: true,
    alreadyMet: false,
    neededHours: hi,
    extraGross: finalEval.deltaGross,
    projectedNet: finalEval.netSalary,
    projectedGross: finalEval.totalGross,
    extraSgk: finalEval.sgk + finalEval.unemployment - (base.sgk + base.unemployment),
    extraTax: newTaxNet - baseTaxNet,
    startRate,
    endRate: marginalRate(base.carried + finalEval.taxBase, s),
    sgkCapped: finalEval.sgkCapped,
  };
}

export interface NextBracketWarning {
  remainingHours: number | null;
  totalMonthHours: number | null;
  nextRate: number | null;
  crossedByCurrentEntries: boolean;
  currentRate: number;
}

export function getNextBracketWarning(
  year: number,
  month: number,
  base: PayrollResult,
  s: Settings,
): NextBracketWarning {
  const rate = hourlyGrossForMonth(s, year, month, base.carried);
  const progress = taxProgress(base.carried + base.taxBase, s);

  const grossWithoutOtAndExtras = Math.max(0, base.totalGross - base.overtimeGross - base.extrasGross);
  const sgkBase0 = Math.max(0, grossWithoutOtAndExtras - base.childSgkExempt - base.inKindGross - base.tisGross);
  const sgkApplied0 = Math.min(sgkBase0, s.sgkCeiling);
  const sgk0 = sgkApplied0 * (SGK_WORKER + UNEMPLOYMENT_WORKER);
  const regularUnion = base.unionDeduction - base.tisUnion;
  const taxBase0 =
    Math.max(0, grossWithoutOtAndExtras - base.tisGross - base.childAssist - sgk0 - regularUnion) +
    base.tisTaxBase;
  const rateWithoutOtAndExtras = marginalRate(base.carried + taxBase0, s);
  const crossedByCurrentEntries = progress.rate > rateWithoutOtAndExtras;

  if (
    progress.nextThreshold === null ||
    progress.nextRate === null ||
    rate <= 0 ||
    s.weekdayMultiplier <= 0
  ) {
    return {
      remainingHours: null,
      totalMonthHours: null,
      nextRate: null,
      crossedByCurrentEntries,
      currentRate: progress.rate,
    };
  }

  const evalCumTaxBase = (extraHours: number) => {
    const deltaGross = extraHours * s.weekdayMultiplier * rate;
    const totalGross = base.totalGross + deltaGross;
    const sgkBaseTotal = Math.max(0, totalGross - base.childSgkExempt - base.inKindGross - base.tisGross);
    const sgkApplied = Math.min(sgkBaseTotal, s.sgkCeiling);
    const sgk = sgkApplied * SGK_WORKER;
    const unemployment = sgkApplied * UNEMPLOYMENT_WORKER;
    const taxBase =
      Math.max(0, totalGross - base.tisGross - base.childAssist - sgk - unemployment - regularUnion) +
      base.tisTaxBase;
    return base.carried + taxBase;
  };

  let lo = 0;
  let hi = 10;
  while (evalCumTaxBase(hi) <= progress.nextThreshold && hi < 100000) {
    hi *= 2;
  }

  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (evalCumTaxBase(mid) > progress.nextThreshold) hi = mid;
    else lo = mid;
  }

  return {
    remainingHours: hi,
    totalMonthHours: base.overtimeHours + hi,
    nextRate: progress.nextRate,
    crossedByCurrentEntries,
    currentRate: progress.rate,
  };
}

export interface SeveranceTenure {
  years: number;
  months: number;
  days: number;
}

export interface SeveranceResult {
  rate: number;
  monthlyBaseGross: number;
  monthlyBonusGross: number;
  childAndFuelAssist: number;
  benefitsGross: number;
  dressedGross: number;
  ceiling: number;
  effectiveAnnualBase: number;
  isCeilingApplied: boolean;
  tenure: SeveranceTenure | null;
  invalidDateOrder: boolean;
  grossSeverance: number;
  stampTax: number;
  netSeverance: number;
}

export function computeTenure(startDateStr: string, endDate: Date = new Date()): { tenure: SeveranceTenure | null; invalidDateOrder: boolean } {
  if (!startDateStr) return { tenure: null, invalidDateOrder: false };
  const parts = startDateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => isNaN(n))) {
    return { tenure: null, invalidDateOrder: false };
  }
  const [y, m, d] = parts;
  const start = new Date(y, m - 1, d);
  const end = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate());
  if (isNaN(start.getTime())) return { tenure: null, invalidDateOrder: false };
  if (start > end) return { tenure: null, invalidDateOrder: true };

  let years = end.getFullYear() - start.getFullYear();
  let months = end.getMonth() - start.getMonth();
  let days = end.getDate() - start.getDate();

  if (days < 0) {
    months -= 1;
    const prevMonthDays = new Date(end.getFullYear(), end.getMonth(), 0).getDate();
    days += prevMonthDays;
    if (days < 0) {
      months -= 1;
      const prevPrevDays = new Date(end.getFullYear(), end.getMonth() - 1, 0).getDate();
      days += prevPrevDays;
    }
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  return { tenure: { years, months, days }, invalidDateOrder: false };
}

export function computeSeverance(
  s: Settings,
  startDateStr: string,
  refYear: number,
  refMonth: number,
  endDate: Date = new Date(),
): SeveranceResult {
  const rate = hourlyGrossForMonth(s, refYear, refMonth);
  const social = socialForMonth(s, refYear, refMonth);
  const monthlyBaseGross = 225 * rate;
  const monthlyBonusGross = getBonusHours(s) * rate;
  const benefitsGross = social.benefits
    .filter((b) => b.kind === 'gross')
    .reduce((a, b) => a + benefitAmountForDays(b, 30), 0);
  const { childAssist, fuelAssist } = resolveSocialGross({
    baseRegularGross: monthlyBaseGross + monthlyBonusGross + benefitsGross,
    regularUnion: s.unionHours * rate,
    inKindGross: 0,
    tisGross: 0,
    tisSgk: 0,
    tisUnemp: 0,
    tisUnion: 0,
    tisTaxBase: 0,
    carried: s.autoCarry
      ? refMonth > 0
        ? computeCarriedTaxBase(refYear, refMonth, s, {})
        : 0
      : s.carriedTaxBase,
    year: refYear,
    month: refMonth,
    s,
    social,
  });
  const childAndFuelAssist = childAssist + fuelAssist;

  const dressedGross = monthlyBaseGross + monthlyBonusGross + childAndFuelAssist + benefitsGross;
  const ceiling = s.severanceCeiling > 0 ? s.severanceCeiling : 0;
  const isCeilingApplied = ceiling > 0 && dressedGross > ceiling;
  const effectiveAnnualBase = ceiling > 0 ? Math.min(dressedGross, ceiling) : dressedGross;

  const { tenure, invalidDateOrder } = computeTenure(startDateStr, endDate);

  let grossSeverance = 0;
  if (tenure) {
    grossSeverance =
      effectiveAnnualBase * tenure.years +
      (effectiveAnnualBase / 12) * tenure.months +
      (effectiveAnnualBase / 365) * tenure.days;
  }
  const stampTax = grossSeverance * getStampRate(s);
  const netSeverance = grossSeverance - stampTax;

  return {
    rate,
    monthlyBaseGross,
    monthlyBonusGross,
    childAndFuelAssist,
    benefitsGross,
    dressedGross,
    ceiling,
    effectiveAnnualBase,
    isCeilingApplied,
    tenure,
    invalidDateOrder,
    grossSeverance,
    stampTax,
    netSeverance,
  };
}

export interface NoticeResult {
  weeks: number;
  days: number;
  dailyGross: number;
  grossNotice: number;
  taxRate: number;
  incomeTax: number;
  stampTax: number;
  netNotice: number;
}

export function getNoticePeriod(tenure: SeveranceTenure): { weeks: number; days: number } {
  const totalMonths = tenure.years * 12 + tenure.months;
  if (totalMonths < 6) {
    return { weeks: 2, days: 14 };
  }
  if (totalMonths < 18 || (totalMonths === 18 && tenure.days === 0)) {
    return { weeks: 4, days: 28 };
  }
  if (totalMonths < 36 || (totalMonths === 36 && tenure.days === 0)) {
    return { weeks: 6, days: 42 };
  }
  return { weeks: 8, days: 56 };
}

export function computeNoticePay(
  dressedGross: number,
  tenure: SeveranceTenure | null,
  currentTaxRate: number,
  s?: Settings,
): NoticeResult | null {
  if (!tenure) return null;
  const { weeks, days } = getNoticePeriod(tenure);
  const dailyGross = dressedGross / 30;
  const grossNotice = dailyGross * days;
  const incomeTax = grossNotice * currentTaxRate;
  const stampTax = grossNotice * getStampRate(s);
  const netNotice = grossNotice - incomeTax - stampTax;

  return {
    weeks,
    days,
    dailyGross,
    grossNotice,
    taxRate: currentTaxRate,
    incomeTax,
    stampTax,
    netNotice,
  };
}

export interface OneHourOvertimeNet {
  rate: number;
  taxRate: number;
  weekdayMultiplier: number;
  holidayMultiplier: number;
  weekdayNet: number;
  holidayNet: number;
}

export function computeOneHourOvertimeNet(
  year: number,
  month: number,
  base: PayrollResult,
  s: Settings,
): OneHourOvertimeNet {
  const rate = hourlyGrossForMonth(s, year, month, base.carried);
  const taxRate = taxProgress(base.carried + base.taxBase, s).rate;

  const evalExtraGross = (deltaGross: number) => {
    if (deltaGross <= 0) return 0;
    const totalGross = base.totalGross + deltaGross;
    const sgkBaseTotal = Math.max(0, totalGross - base.childSgkExempt - base.inKindGross - base.tisGross);
    const sgkApplied = Math.min(sgkBaseTotal, s.sgkCeiling);
    const regularSgk = sgkApplied * SGK_WORKER;
    const regularUnemp = sgkApplied * UNEMPLOYMENT_WORKER;
    const sgk = regularSgk + base.tisSgk;
    const unemployment = regularUnemp + base.tisUnemp;
    const regularUnion = base.unionDeduction - base.tisUnion;
    const taxBase =
      Math.max(0, totalGross - base.tisGross - base.childAssist - regularSgk - regularUnemp - regularUnion) +
      base.tisTaxBase;
    const { tax: incomeTax, stamp: stampTax, exemption } = computeTax(
      taxBase,
      totalGross,
      base.carried,
      year,
      month,
      s,
    );
    const totalDeductions =
      sgk +
      unemployment +
      base.unionDeduction +
      incomeTax +
      stampTax -
      exemption +
      base.netDeductions +
      base.inKindNetDeducted +
      base.extrasNet;
    const nextNet = totalGross - totalDeductions + base.benefitsNet + base.tisBenefitsNet;
    return Math.max(0, nextNet - base.netSalary);
  };

  return {
    rate,
    taxRate,
    weekdayMultiplier: s.weekdayMultiplier,
    holidayMultiplier: s.holidayMultiplier,
    weekdayNet: evalExtraGross(s.weekdayMultiplier * rate),
    holidayNet: evalExtraGross(s.holidayMultiplier * rate),
  };
}

export type TisOrder = 'flat_then_pct' | 'pct_then_flat';

export function computeTisNewHourlyRate(
  baseRate: number,
  flatIncrease: number,
  pctIncrease: number,
  order: TisOrder,
): number {
  const b = Math.max(0, baseRate);
  const f = Math.max(0, flatIncrease);
  const p = Math.max(0, pctIncrease);
  if (order === 'flat_then_pct') {
    return (b + f) * (1 + p / 100);
  }
  return b * (1 + p / 100) + f;
}

export interface TisMonthDiff {
  key: string;
  year: number;
  month: number;
  oldGross: number;
  newGross: number;
  grossDiff: number;
  taxBaseDiff: number;
  sgkAndUnionDiff: number;
  netDiff: number;
}

export interface TisDiffResult {
  newHourlyRate: number;
  months: TisMonthDiff[];
  totalOldGross: number;
  totalNewGross: number;
  totalGrossDiff: number;
  totalDiffTaxBase: number;
  totalSgkAndUnempDiff: number;
  totalUnionDiff: number;
  diffIncomeTax: number;
  diffStampTax: number;
  diffExemptionDelta: number;
  totalDeductionsDiff: number;
  totalNetDiff: number;
  normalGrossDiff: number;
  bonusGrossDiff: number;
  overtimeGrossDiff: number;
  nightGrossDiff: number;
  socialGrossDiff: number;
  paymentKey: string;
  paymentStartRate: number;
  paymentEndRate: number;
  paymentBracketLabel: string;
  paymentCumulativeBefore: number;
  paymentCumulativeAfter: number;
  retroGrossForPayment: number;
  retroSgkDiffForPayment: number;
  retroUnempDiffForPayment: number;
  retroUnionDiffForPayment: number;
  retroTaxBaseForPayment: number;
  retroBenefitsNetForPayment: number;
}

export interface TisDiffParams {
  startKey: string;
  endKey: string;
  paymentKey: string;
  baseRate: number;
  flatIncrease: number;
  pctIncrease: number;
  order: TisOrder;
  newChildAssistAmount?: number;
  newFuelAssist?: number;
  benefitsPctIncrease: number;
  settings: Settings;
  entries: Record<string, DayEntry>;
}

function buildRateAndSocialSettings(
  params: TisDiffParams,
  hourlyRateForRange: number,
  useNewSocial: boolean,
): Settings {
  const s = params.settings;
  const nextHourlyHistory = { ...(s.hourlyGrossHistory ?? {}) };
  const nextSocialHistory = { ...(s.monthlySocialHistory ?? {}) };
  const nextCashBenefits =
    useNewSocial && s.monthlyCashBenefits ? { ...s.monthlyCashBenefits } : s.monthlyCashBenefits;

  const start = parseMonthKey(params.startKey);
  // Preserve pre-TİS months in start.year before start.month
  for (let m = 0; m < start.month; m++) {
    const k = monthKey(start.year, m);
    if (nextHourlyHistory[k] === undefined) {
      nextHourlyHistory[k] = hourlyGrossForMonth(s, start.year, m);
    }
    if (useNewSocial && nextSocialHistory[k] === undefined) {
      nextSocialHistory[k] = socialForMonth(s, start.year, m);
    }
  }

  const pctFactor = Math.max(0, params.benefitsPctIncrease) / 100;
  const maxEndKey = params.paymentKey > params.endKey ? params.paymentKey : params.endKey;
  const span = enumerateMonthKeys(params.startKey, maxEndKey);
  for (const item of span) {
    nextHourlyHistory[item.key] = hourlyRateForRange;
    if (useNewSocial) {
      const oldSocial = socialForMonth(s, item.year, item.month);
      const updatedBenefits: Benefit[] = [];
      for (const b of oldSocial.benefits) {
        if (b.kind === 'net') {
          // Keep baseline net amount unchanged and apply TİS raise as gross social diff so it enters SGK, GV and DV
          updatedBenefits.push({ ...b });
          if (b.amount > 0 && pctFactor > 0) {
            updatedBenefits.push({
              id: `${b.id}-tis-raise`,
              name: `${b.name || 'Yan Hak'} (TİS Artışı)`,
              amount: b.amount * pctFactor,
              kind: 'gross',
            });
          }
        } else {
          updatedBenefits.push({
            ...b,
            amount: b.amount * (1 + pctFactor),
          });
        }
      }
      const resolvedChildAssistAmount =
        params.newChildAssistAmount !== undefined
          ? params.newChildAssistAmount
          : oldSocial.childAssistAmount * (1 + pctFactor);
      const resolvedFuelAssist =
        params.newFuelAssist !== undefined
          ? params.newFuelAssist
          : oldSocial.fuelAssist * (1 + pctFactor);
      nextSocialHistory[item.key] = {
        childAssistAmount: resolvedChildAssistAmount,
        childAssistKind: oldSocial.childAssistKind,
        fuelAssist: resolvedFuelAssist,
        fuelAssistKind: oldSocial.fuelAssistKind,
        benefits: updatedBenefits,
      };
      if (nextCashBenefits && nextCashBenefits[item.key]?.length && pctFactor > 0) {
        nextCashBenefits[item.key] = nextCashBenefits[item.key].map((cb) => ({
          ...cb,
          grossAmount: cb.grossAmount * (1 + pctFactor),
        }));
      }
    }
  }

  // Strip any existing monthlyTisDiff for simulation purity and evaluate under hourly_gross history
  return {
    ...s,
    salaryType: 'hourly_gross',
    salaryAmount: hourlyRateForRange,
    hourlyGross: hourlyRateForRange,
    hourlyGrossHistory: nextHourlyHistory,
    monthlySocialHistory: nextSocialHistory,
    monthlyCashBenefits: nextCashBenefits,
    monthlyTisDiff: undefined,
  };
}

export function computeTisRetroactiveDiff(params: TisDiffParams): TisDiffResult {
  const newHourlyRate = computeTisNewHourlyRate(
    params.baseRate,
    params.flatIncrease,
    params.pctIncrease,
    params.order,
  );

  const baselineSettings = buildRateAndSocialSettings(params, params.baseRate, false);
  const proposedSettings = buildRateAndSocialSettings(params, newHourlyRate, true);

  const periodMonths = enumerateMonthKeys(params.startKey, params.endKey);

  let totalOldGross = 0;
  let totalNewGross = 0;
  let normalGrossDiff = 0;
  let bonusGrossDiff = 0;
  let overtimeGrossDiff = 0;
  let nightGrossDiff = 0;
  let socialGrossDiff = 0;
  let totalSgkAndUnempDiff = 0;
  let totalUnionDiff = 0;
  let totalDiffTaxBase = 0;
  let totalBenefitsNetDiff = 0;

  let retroGrossForPayment = 0;
  let retroSgkDiffForPayment = 0;
  let retroUnempDiffForPayment = 0;
  let retroUnionDiffForPayment = 0;
  let retroTaxBaseForPayment = 0;
  let retroBenefitsNetForPayment = 0;

  const rawMonths: {
    key: string;
    year: number;
    month: number;
    oldGross: number;
    newGross: number;
    grossDiff: number;
    taxBaseDiff: number;
    sgkAndUnionDiff: number;
    benefitsNetDiff: number;
  }[] = [];

  for (const pm of periodMonths) {
    const oldR = computePayroll(pm.year, pm.month, params.entries, baselineSettings);
    const newR = computePayroll(pm.year, pm.month, params.entries, proposedSettings);

    const grossDiff = newR.totalGross - oldR.totalGross;
    const sgkDiff = newR.sgk - oldR.sgk;
    const unempDiff = newR.unemployment - oldR.unemployment;
    const unionDiff = newR.unionDeduction - oldR.unionDeduction;
    const taxBaseDiff = newR.taxBase - oldR.taxBase;
    const benefitsNetDiff = newR.benefitsNet - oldR.benefitsNet;

    rawMonths.push({
      key: pm.key,
      year: pm.year,
      month: pm.month,
      oldGross: oldR.totalGross,
      newGross: newR.totalGross,
      grossDiff,
      taxBaseDiff,
      sgkAndUnionDiff: sgkDiff + unempDiff + unionDiff,
      benefitsNetDiff,
    });

    totalOldGross += oldR.totalGross;
    totalNewGross += newR.totalGross;
    normalGrossDiff += newR.normalGross - oldR.normalGross;
    bonusGrossDiff += newR.bonusGross - oldR.bonusGross;
    overtimeGrossDiff += newR.overtimeGross - oldR.overtimeGross;
    nightGrossDiff += newR.nightGross - oldR.nightGross;
    socialGrossDiff +=
      newR.childAssist +
      newR.fuelAssist +
      newR.benefitsGross +
      newR.cashSocialGross -
      (oldR.childAssist + oldR.fuelAssist + oldR.benefitsGross + oldR.cashSocialGross);
    totalSgkAndUnempDiff += sgkDiff + unempDiff;
    totalUnionDiff += unionDiff;
    totalDiffTaxBase += taxBaseDiff;
    totalBenefitsNetDiff += benefitsNetDiff;

    if (pm.key !== params.paymentKey) {
      retroGrossForPayment += grossDiff;
      retroSgkDiffForPayment += sgkDiff;
      retroUnempDiffForPayment += unempDiff;
      retroUnionDiffForPayment += unionDiff;
      retroTaxBaseForPayment += taxBaseDiff;
      retroBenefitsNetForPayment += benefitsNetDiff;
    }
  }

  // Evaluate income tax & stamp tax in the payment (İmza) month's cumulative tax base!
  const { year: payYear, month: payMonth } = parseMonthKey(params.paymentKey);
  const paymentIsInPeriod = periodMonths.some((pm) => pm.key === params.paymentKey);
  const payBaseline = computePayroll(
    payYear,
    payMonth,
    params.entries,
    paymentIsInPeriod ? baselineSettings : proposedSettings,
  );

  // If paymentKey is in January, payBaseline.carried is automatically 0 (year reset).
  const payCarried = payBaseline.carried;
  const payBaseTaxable = payBaseline.taxBase;
  const payBaseGross = payBaseline.totalGross;
  const totalGrossDiff = totalNewGross - totalOldGross;

  const taxBeforeDiff = computeTax(
    payBaseTaxable,
    payBaseGross,
    payCarried,
    payYear,
    payMonth,
    params.settings,
  );
  const taxAfterDiff = computeTax(
    payBaseTaxable + totalDiffTaxBase,
    payBaseGross + totalGrossDiff,
    payCarried,
    payYear,
    payMonth,
    params.settings,
  );

  const diffIncomeTax = Math.max(0, taxAfterDiff.tax - taxBeforeDiff.tax);
  const diffStampTax = Math.max(0, totalGrossDiff * getStampRate(params.settings));
  const diffExemptionDelta = Math.max(0, taxAfterDiff.exemption - taxBeforeDiff.exemption);

  const totalDeductionsDiff =
    totalSgkAndUnempDiff + totalUnionDiff + diffIncomeTax + diffStampTax - diffExemptionDelta;
  const totalNetDiff = totalGrossDiff - totalDeductionsDiff + totalBenefitsNetDiff;

  const paymentCumulativeBefore = payCarried + payBaseTaxable;
  const paymentCumulativeAfter = paymentCumulativeBefore + totalDiffTaxBase;
  const paymentStartRate = marginalRate(paymentCumulativeBefore > 0 ? paymentCumulativeBefore : 1, params.settings);
  const paymentEndRate = marginalRate(paymentCumulativeAfter > 0 ? paymentCumulativeAfter : 1, params.settings);
  const paymentBracketLabel = bracketTransitionLabel(
    paymentCumulativeAfter,
    paymentCumulativeBefore,
    params.settings,
  );

  // Allocate payment-month tax & stamp proportionally to monthly rows so rows sum to totalNetDiff
  const totalTaxNet = diffIncomeTax + diffStampTax - diffExemptionDelta;
  const months: TisMonthDiff[] = rawMonths.map((rm) => {
    const share =
      totalDiffTaxBase > 0
        ? rm.taxBaseDiff / totalDiffTaxBase
        : totalGrossDiff > 0
          ? rm.grossDiff / totalGrossDiff
          : 0;
    const allocatedTax = totalTaxNet * share;
    return {
      key: rm.key,
      year: rm.year,
      month: rm.month,
      oldGross: rm.oldGross,
      newGross: rm.newGross,
      grossDiff: rm.grossDiff,
      taxBaseDiff: rm.taxBaseDiff,
      sgkAndUnionDiff: rm.sgkAndUnionDiff,
      netDiff: rm.grossDiff - rm.sgkAndUnionDiff - allocatedTax + rm.benefitsNetDiff,
    };
  });

  return {
    newHourlyRate,
    months,
    totalOldGross,
    totalNewGross,
    totalGrossDiff,
    totalDiffTaxBase,
    totalSgkAndUnempDiff,
    totalUnionDiff,
    diffIncomeTax,
    diffStampTax,
    diffExemptionDelta,
    totalDeductionsDiff,
    totalNetDiff,
    normalGrossDiff,
    bonusGrossDiff,
    overtimeGrossDiff,
    nightGrossDiff,
    socialGrossDiff,
    paymentKey: params.paymentKey,
    paymentStartRate,
    paymentEndRate,
    paymentBracketLabel,
    paymentCumulativeBefore,
    paymentCumulativeAfter,
    retroGrossForPayment,
    retroSgkDiffForPayment,
    retroUnempDiffForPayment,
    retroUnionDiffForPayment,
    retroTaxBaseForPayment,
    retroBenefitsNetForPayment,
  };
}

export function buildTisUpdatedSettings(params: TisDiffParams, diff: TisDiffResult): Settings {
  const s = params.settings;
  const nextHourlyHistory = { ...(s.hourlyGrossHistory ?? {}) };
  const nextSocialHistory = { ...(s.monthlySocialHistory ?? {}) };
  const nextTisDiff = { ...(s.monthlyTisDiff ?? {}) };

  const start = parseMonthKey(params.startKey);
  // Preserve pre-TİS months in start.year before start.month
  for (let m = 0; m < start.month; m++) {
    const k = monthKey(start.year, m);
    if (nextHourlyHistory[k] === undefined) {
      nextHourlyHistory[k] = hourlyGrossForMonth(s, start.year, m);
    }
    if (nextSocialHistory[k] === undefined) {
      nextSocialHistory[k] = socialForMonth(s, start.year, m);
    }
  }

  const maxEndKey = params.paymentKey > params.endKey ? params.paymentKey : params.endKey;
  const span = enumerateMonthKeys(params.startKey, maxEndKey);
  const roundedRate = Number(diff.newHourlyRate.toFixed(4));

  const nextCashBenefits = s.monthlyCashBenefits ? { ...s.monthlyCashBenefits } : undefined;
  const pctFactor = Math.max(0, params.benefitsPctIncrease) / 100;

  for (const item of span) {
    const oldSocial = socialForMonth(s, item.year, item.month);
    const updatedBenefits = oldSocial.benefits.map((b) => ({
      ...b,
      amount: b.amount * (1 + pctFactor),
    }));
    const resolvedChildAssistAmount =
      params.newChildAssistAmount !== undefined
        ? params.newChildAssistAmount
        : oldSocial.childAssistAmount * (1 + pctFactor);
    const resolvedFuelAssist =
      params.newFuelAssist !== undefined
        ? params.newFuelAssist
        : oldSocial.fuelAssist * (1 + pctFactor);
    nextHourlyHistory[item.key] = roundedRate;
    nextSocialHistory[item.key] = {
      childAssistAmount: resolvedChildAssistAmount,
      childAssistKind: oldSocial.childAssistKind,
      fuelAssist: resolvedFuelAssist,
      fuelAssistKind: oldSocial.fuelAssistKind,
      benefits: updatedBenefits,
    };
    if (nextCashBenefits && nextCashBenefits[item.key]?.length && pctFactor > 0) {
      nextCashBenefits[item.key] = nextCashBenefits[item.key].map((cb) => ({
        ...cb,
        grossAmount: cb.grossAmount * (1 + pctFactor),
      }));
    }
  }

  // Record retroactive TİS diff onto the selected payment (İmza) month for cumulative tax & bordro
  if (diff.retroGrossForPayment > 0 || diff.retroTaxBaseForPayment > 0) {
    const sParsed = parseMonthKey(params.startKey);
    const eParsed = parseMonthKey(params.endKey);
    const periodLabel =
      params.startKey === params.endKey
        ? `${String(sParsed.month + 1).padStart(2, '0')}/${sParsed.year}`
        : `${String(sParsed.month + 1).padStart(2, '0')}/${sParsed.year} – ${String(eParsed.month + 1).padStart(2, '0')}/${eParsed.year}`;
    nextTisDiff[params.paymentKey] = {
      label: `Dönem: ${periodLabel}`,
      periodStart: params.startKey,
      periodEnd: params.endKey,
      grossDiff: diff.retroGrossForPayment,
      sgkDiff: diff.retroSgkDiffForPayment,
      unemploymentDiff: diff.retroUnempDiffForPayment,
      unionDiff: diff.retroUnionDiffForPayment,
      taxBaseDiff: diff.retroTaxBaseForPayment,
      benefitsNetDiff: diff.retroBenefitsNetForPayment,
    };
  }

  return {
    ...s,
    ...(s.salaryType === 'monthly_gross'
      ? { salaryAmount: Number((roundedRate * 225).toFixed(2)) }
      : (s.salaryType ?? 'hourly_gross') === 'hourly_gross'
        ? { salaryAmount: roundedRate, hourlyGross: roundedRate }
        : {}),
    hourlyGrossHistory: nextHourlyHistory,
    monthlySocialHistory: nextSocialHistory,
    ...(nextCashBenefits ? { monthlyCashBenefits: nextCashBenefits } : {}),
    monthlyTisDiff: nextTisDiff,
  };
}
