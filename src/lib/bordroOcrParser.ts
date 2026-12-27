import { createWorker } from 'tesseract.js';
import { computePayroll, getBonusHours } from './payroll';
import { MONTH_NAMES, daysInMonth } from './storage';
import {
  emptyDayEntry,
  type Benefit,
  type DayEntry,
  type MonthBasis,
  type SalaryType,
  type Settings,
} from './types';

export type HourlyRateSource =
  | 'stage1_direct'
  | 'stage2_normal_div'
  | 'stage3_weekend'
  | 'stage3_ot100'
  | 'stage3_ot50'
  | 'stage3_bonus'
  | null;

export interface ParsedPayslip {
  rawText: string;
  periodMonth: number | null; // 0-11
  periodYear: number | null;
  hourlyGross: number | null;
  hourlyRateSource: HourlyRateSource;
  normalGross: number | null;
  totalGross: number | null;
  workDays: number | null;
  normalHours: number | null;
  cumulativeTaxBase: number | null;
  cumulativeIsCarried: boolean;
  fuelAssist: number | null;
  childAssistTotal: number | null;
  childCount: number | null;
  mealAssist: number | null;
  transportAssist: number | null;
  bonusAmount: number | null;
  holidayAllowance: number | null;
  premiumBonus: number | null;
  weekendPayGross: number | null;
  overtime50Gross: number | null;
  overtime50Hours: number | null;
  overtime100Gross: number | null;
  overtime100Hours: number | null;
  overtimeGeneralGross: number | null;
  overtimeGeneralHours: number | null;
  overtimeGross: number | null; // Combined total overtime
  nightPayGross: number | null;
  nightHours: number | null;
  unionDeduction: number | null;
  netPaid: number | null;
  netPaidSource: 'avans_dahil' | 'net_odenen' | null;
}

export type OcrExtraPaymentMode = 'monthly_fixed' | 'daily_worked' | 'one_time';

export type OcrExtraCategory =
  | 'fuel'
  | 'child'
  | 'meal'
  | 'transport'
  | 'bonus'
  | 'holiday_aid'
  | 'premium'
  | 'overtime'
  | 'night'
  | 'other';

export interface OcrDetectedExtraItem {
  id: string;
  category: OcrExtraCategory;
  name: string;
  amount: number;
  dailyAmount: number;
  mode: OcrExtraPaymentMode;
}

export interface ScenarioSimulation {
  salaryType: Extract<SalaryType, 'hourly_gross' | 'monthly_gross'>;
  monthBasis: MonthBasis;
  label: string;
  hourlyGross: number;
  salaryAmount: number;
  simulatedNets: number[];
  netErrors: number[];
  avgError: number;
  maxError: number;
  score: number;
}

export interface OcrEditableDraft {
  salaryType: SalaryType;
  salaryAmount: number;
  monthBasis: MonthBasis;
  workHours: number;
  payslipWorkDays: number;
  bonusHours: number;
  unionHours: number;
  carriedTaxBase: number;
  autoCarry: boolean;
  childCount: number;
  extraItems: OcrDetectedExtraItem[];
  periodMonth: number | null;
  periodYear: number | null;
}

export interface OcrAnalysisResult {
  payslips: ParsedPayslip[];
  scenarios: ScenarioSimulation[];
  bestScenario: ScenarioSimulation | null;
  draft: OcrEditableDraft;
  basisCertainty: 'confirmed' | 'ambiguous_30day';
  showThirtyDayWarning: boolean;
  detectedSummary: string[];
  comparisonNote: string | null;
}

export const THIRTY_DAY_WARNING_TEXT =
  "ℹ️ Bu bordro 30 çeken bir aya ait olduğu için her iki sistemde de 225 saat hesaplandı ve Sabit 30 Gün mü yoksa Fiili Gün mü olduğu tek bordrodan net ayırt edilemedi. Varsayılan olarak Sabit 30 Gün seçildi; daha kesin tespit için 31 çeken bir ayın veya Şubat ayının bordrosunu 2. bordro olarak ekleyin.";

const TR_WORD_START = '(?<![a-zçğıöşü])';
const TR_WORD_END = '(?![a-zçğıöşü])';

function toTrLower(text: string): string {
  return text.toLocaleLowerCase('tr-TR').replace(/\u0307/g, '');
}

const MONTH_PATTERNS: { month: number; regex: RegExp }[] = [
  { month: 0, regex: new RegExp(`${TR_WORD_START}ocak${TR_WORD_END}`) },
  { month: 1, regex: new RegExp(`${TR_WORD_START}[sş]ubat${TR_WORD_END}`) },
  { month: 2, regex: new RegExp(`${TR_WORD_START}mart${TR_WORD_END}`) },
  { month: 3, regex: new RegExp(`${TR_WORD_START}nisan${TR_WORD_END}`) },
  { month: 4, regex: new RegExp(`${TR_WORD_START}may[ıi]s${TR_WORD_END}`) },
  { month: 5, regex: new RegExp(`${TR_WORD_START}haziran${TR_WORD_END}`) },
  { month: 6, regex: new RegExp(`${TR_WORD_START}temmuz${TR_WORD_END}`) },
  { month: 7, regex: new RegExp(`${TR_WORD_START}a[gğ]ustos${TR_WORD_END}`) },
  { month: 8, regex: new RegExp(`${TR_WORD_START}eyl[uü]l${TR_WORD_END}`) },
  { month: 9, regex: new RegExp(`${TR_WORD_START}ekim${TR_WORD_END}`) },
  { month: 10, regex: new RegExp(`${TR_WORD_START}kas[ıi]m${TR_WORD_END}`) },
  { month: 11, regex: new RegExp(`${TR_WORD_START}aral[ıi]k${TR_WORD_END}`) },
];

const THIRTY_DAY_MONTHS = new Set([3, 5, 8, 10]); // Nisan, Haziran, Eylül, Kasım

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Görsel yüklenemedi.'));
    img.src = src;
  });
}

/**
 * Enhances mobile payslip photos on an offscreen HTML5 <canvas>:
 * - Upscales small phone images to at least 2000px width so small digits (e.g. 396,31) stay legible
 * - Converts to perceptual luminance grayscale
 * - Applies adaptive local-mean high-contrast black-and-white conversion using a summed-area table
 *   to eliminate uneven lighting/shadows and produce razor-sharp black text on a pure white background.
 */
export async function preprocessPayslipImage(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      throw new Error('Geçersiz görsel boyutları.');
    }

    const minTargetW = 2000;
    const maxDim = 4096;
    let scale = srcW < minTargetW ? minTargetW / srcW : 1;
    if (srcW * scale > maxDim) {
      scale = maxDim / srcW;
    }
    if (srcH * scale > maxDim) {
      scale = Math.min(scale, maxDim / srcH);
    }

    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('Canvas bağlamı oluşturulamadı.');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const imgData = ctx.getImageData(0, 0, targetW, targetH);
    const data = imgData.data;
    const totalPixels = targetW * targetH;
    const lums = new Uint8Array(totalPixels);
    const hist = new Uint32Array(256);

    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      const lum = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
      lums[p] = lum;
      hist[lum] += 1;
    }

    // Global percentile stretch first so washed-out photos regain dynamic range
    const lowTarget = Math.floor(totalPixels * 0.015);
    const highTarget = Math.floor(totalPixels * 0.985);
    let acc = 0;
    let pLow = 0;
    let pHigh = 255;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (acc >= lowTarget) {
        pLow = v;
        break;
      }
    }
    acc = 0;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (acc >= highTarget) {
        pHigh = v;
        break;
      }
    }
    const span = Math.max(24, pHigh - pLow);
    const stretched = new Uint8Array(totalPixels);
    for (let p = 0; p < totalPixels; p++) {
      const s = ((lums[p] - pLow) / span) * 255;
      stretched[p] = s < 0 ? 0 : s > 255 ? 255 : Math.round(s);
    }

    // Build integral image (summed-area table) for fast local adaptive B&W conversion
    const stride = targetW + 1;
    const integral = new Float64Array(stride * (targetH + 1));
    for (let y = 0; y < targetH; y++) {
      let rowSum = 0;
      const rowOffset = y * targetW;
      const intRow = (y + 1) * stride;
      const prevIntRow = y * stride;
      for (let x = 0; x < targetW; x++) {
        rowSum += stretched[rowOffset + x];
        integral[intRow + x + 1] = integral[prevIntRow + x + 1] + rowSum;
      }
    }

    const radius = Math.max(18, Math.round(targetW / 55));
    for (let y = 0; y < targetH; y++) {
      const y1 = Math.max(0, y - radius);
      const y2 = Math.min(targetH - 1, y + radius);
      const intY1 = y1 * stride;
      const intY2 = (y2 + 1) * stride;
      const rowBase = y * targetW;

      for (let x = 0; x < targetW; x++) {
        const x1 = Math.max(0, x - radius);
        const x2 = Math.min(targetW - 1, x + radius);
        const count = (x2 - x1 + 1) * (y2 - y1 + 1);
        const sum =
          integral[intY2 + x2 + 1] -
          integral[intY1 + x2 + 1] -
          integral[intY2 + x1] +
          integral[intY1 + x1];
        const localMean = sum / count;
        const pix = stretched[rowBase + x];

        // Crisp high-contrast black-and-white ramp preserving anti-aliased digit edges
        const ratio = (pix + 8) / (localMean + 8);
        let bw: number;
        if (ratio <= 0.87) {
          bw = 0;
        } else if (ratio >= 0.96) {
          bw = 255;
        } else {
          bw = Math.round(((ratio - 0.87) / 0.09) * 255);
        }

        const di = (rowBase + x) * 4;
        data[di] = bw;
        data[di + 1] = bw;
        data[di + 2] = bw;
        data[di + 3] = 255;
      }
    }

    ctx.putImageData(imgData, 0, 0);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function recognizePayslipImage(
  file: File,
  onProgress?: (pct: number, stage: string) => void,
): Promise<{ text: string; previewDataUrl: string }> {
  onProgress?.(8, 'Görsel iyileştiriliyor (gri ton & kontrast)...');
  const previewDataUrl = await preprocessPayslipImage(file);

  onProgress?.(18, 'Türkçe OCR motoru başlatılıyor...');
  const worker = await createWorker('tur', 1, {
    logger: (m) => {
      if (m.status === 'loading tesseract core' || m.status === 'initializing tesseract') {
        onProgress?.(22 + Math.round((m.progress || 0) * 14), 'OCR motoru yükleniyor...');
      } else if (m.status === 'loading language traineddata') {
        onProgress?.(36 + Math.round((m.progress || 0) * 24), 'Türkçe dil paketi yükleniyor...');
      } else if (m.status === 'recognizing text') {
        onProgress?.(60 + Math.round((m.progress || 0) * 35), 'Bordro metni okunuyor...');
      }
    },
  });

  try {
    await worker.setParameters({
      preserve_interword_spaces: '1',
    });
    const result = await worker.recognize(previewDataUrl);
    onProgress?.(98, 'Metin ayrıştırılıyor...');
    return {
      text: result.data.text || '',
      previewDataUrl,
    };
  } finally {
    await worker.terminate();
  }
}

/**
 * Parses Turkish & mixed OCR number formats:
 * - "1.234,56" -> 1234.56
 * - "1234,56"  -> 1234.56
 * - "1234.56"  -> 1234.56
 * - "1,234.56" -> 1234.56
 * - "33.030"   -> 33030
 * - "232,5"    -> 232.5
 */
export function parseTrNumber(raw: string): number | null {
  const cleaned = raw.trim().replace(/[^\d.,-]/g, '');
  if (!cleaned || !/\d/.test(cleaned)) return null;

  if ((cleaned.match(/-/g)?.length ?? 0) > 1) return null;

  const lastDot = cleaned.lastIndexOf('.');
  const lastComma = cleaned.lastIndexOf(',');

  let normalized = cleaned;
  if (lastDot !== -1 && lastComma !== -1) {
    if (lastComma > lastDot) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (lastComma !== -1) {
    const parts = cleaned.split(',');
    if (parts.length === 2) {
      const frac = parts[1];
      if (frac.length === 3 && Number(parts[0]) >= 10 && Number(parts[0]) <= 999) {
        normalized = parts.join('');
      } else {
        normalized = `${parts[0]}.${frac}`;
      }
    } else {
      const last = parts[parts.length - 1];
      if (last.length <= 2) {
        normalized = `${parts.slice(0, -1).join('')}.${last}`;
      } else {
        normalized = parts.join('');
      }
    }
  } else if (lastDot !== -1) {
    const parts = cleaned.split('.');
    if (parts.length === 2) {
      const frac = parts[1];
      if (frac.length === 3 && Number(parts[0]) >= 1 && Number(parts[0]) <= 9999) {
        normalized = parts.join('');
      } else {
        normalized = cleaned;
      }
    } else {
      const last = parts[parts.length - 1];
      if (last.length <= 2) {
        normalized = `${parts.slice(0, -1).join('')}.${last}`;
      } else {
        normalized = parts.join('');
      }
    }
  }

  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

function stripPercentages(segment: string): string {
  // Remove percentage expressions such as "%100", "% 50", "100%", "150%", "200%" so they are never treated as work hours or amounts
  return segment
    .replace(/%\s*\d+(?:[.,]\d+)?/g, ' ')
    .replace(/\d+(?:[.,]\d+)?\s*%/g, ' ');
}

function extractNumbers(segment: string): number[] {
  // Collapse OCR spaces around decimal separators e.g. "396, 31" -> "396,31"
  const compact = segment.replace(/(\d)\s*([.,])\s*(\d{1,2})(?!\d)/g, '$1$2$3');
  const regex = /(?<!\d)\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,4})?|(?<!\d)\d+(?:[.,]\d{1,4})?/g;
  const matches = compact.match(regex) ?? [];
  const results: number[] = [];
  for (const token of matches) {
    const val = parseTrNumber(token);
    if (val !== null && val >= 0) {
      results.push(val);
    }
  }
  return results;
}

function extractPeriod(text: string): { periodMonth: number | null; periodYear: number | null } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => toTrLower(l).trim())
    .filter(Boolean);

  const priorityLines = lines.filter((l) =>
    /(?<![a-zçğıöşü])(d[oö]nem|bordro|tarih|ay|y[ıi]l)(?![a-zçğıöşü])/.test(l),
  );
  const searchOrder = [...priorityLines, ...lines];

  for (const line of searchOrder) {
    for (const mp of MONTH_PATTERNS) {
      if (mp.regex.test(line)) {
        const yrMatch = line.match(/\b(202[0-9]|203[0-9])\b/);
        return {
          periodMonth: mp.month,
          periodYear: yrMatch ? Number(yrMatch[1]) : null,
        };
      }
    }
  }

  for (const line of searchOrder) {
    const m1 = line.match(/\b(0?[1-9]|1[0-2])\s*[./-]\s*(202[0-9]|203[0-9])\b/);
    if (m1) {
      return {
        periodMonth: Number(m1[1]) - 1,
        periodYear: Number(m1[2]),
      };
    }
    const m2 = line.match(/\b(202[0-9]|203[0-9])\s*[./-]\s*(0?[1-9]|1[0-2])\b/);
    if (m2) {
      return {
        periodMonth: Number(m2[2]) - 1,
        periodYear: Number(m2[1]),
      };
    }
  }

  const fallbackYearMatch = text.match(/\b(202[0-9]|203[0-9])\b/);
  return {
    periodMonth: null,
    periodYear: fallbackYearMatch ? Number(fallbackYearMatch[1]) : null,
  };
}

function findValueByPatterns(
  lines: string[],
  patterns: RegExp[],
  filter: (n: number) => boolean,
  options?: {
    preferLargest?: boolean;
    preferLast?: boolean;
    skipYears?: boolean;
    excludeLineRegex?: RegExp;
    stripPercentages?: boolean;
    leftColumnOnly?: boolean;
  },
): { value: number | null; matchedLine: string | null } {
  const prep = (s: string) => {
    const trimmed = options?.leftColumnOnly ? sliceLeftColumnTail(s) : s;
    return options?.stripPercentages ? stripPercentages(trimmed) : trimmed;
  };

  for (const rx of patterns) {
    for (let i = 0; i < lines.length; i++) {
      const line = toTrLower(lines[i]);
      if (options?.excludeLineRegex && options.excludeLineRegex.test(line)) {
        continue;
      }
      const match = line.match(rx);
      if (!match) continue;

      const idx = match.index ?? 0;
      const tail = line.slice(idx + match[0].length);
      const nextLine = i + 1 < lines.length ? toTrLower(lines[i + 1]) : '';

      let nums = extractNumbers(prep(tail));
      if (nums.length === 0 && nextLine) {
        nums = extractNumbers(prep(nextLine));
      }
      if (nums.length === 0) {
        nums = extractNumbers(options?.stripPercentages ? stripPercentages(line) : line);
      }

      const filtered = nums.filter((n) => {
        if (options?.skipYears && n >= 2020 && n <= 2035 && Number.isInteger(n)) {
          return false;
        }
        return filter(n);
      });

      if (filtered.length > 0) {
        const picked = options?.preferLargest
          ? Math.max(...filtered)
          : options?.preferLast
            ? filtered[filtered.length - 1]
            : filtered[0];
        return { value: picked, matchedLine: line };
      }
    }
  }
  return { value: null, matchedLine: null };
}

function extractRowHoursAndAmount(
  lines: string[],
  patterns: RegExp[],
  options?: {
    excludeLineRegex?: RegExp;
    minAmount?: number;
    maxHours?: number;
    preferHoursAboveDays?: boolean;
  },
): { hours: number | null; amount: number | null; matchedLine: string | null } {
  const minAmount = options?.minAmount ?? 100;
  const maxHours = options?.maxHours ?? 260;

  for (const rx of patterns) {
    for (let i = 0; i < lines.length; i++) {
      const line = toTrLower(lines[i]);
      if (options?.excludeLineRegex && options.excludeLineRegex.test(line)) {
        continue;
      }
      const match = line.match(rx);
      if (!match) continue;

      const idx = match.index ?? 0;
      const tail = stripPercentages(line.slice(idx + match[0].length));

      const nextLine = i + 1 < lines.length ? toTrLower(lines[i + 1]) : '';
      let nums = extractNumbers(tail).filter(
        (n) => !(n >= 2020 && n <= 2035 && Number.isInteger(n)),
      );
      if (nums.length < 2 && nextLine && !/[a-zçğıöşü]{4,}/.test(nextLine.split(/\d/)[0] ?? '')) {
        const nextNums = extractNumbers(stripPercentages(nextLine)).filter(
          (n) => !(n >= 2020 && n <= 2035 && Number.isInteger(n)),
        );
        if (nextNums.length > 0) {
          nums = [...nums, ...nextNums];
        }
      }

      if (nums.length < 2) continue;

      // Identify [hours, amount], [days, hours, amount], or [hours, unitRate, amount] without right-column spillover
      let hoursIdx = 0;
      if (
        nums.length >= 3 &&
        nums[0] <= 31 &&
        nums[1] <= maxHours &&
        Math.abs(nums[1] - nums[0] * 7.5) <= 0.6
      ) {
        hoursIdx = 1;
      } else if (options?.preferHoursAboveDays && nums.length >= 3 && nums[0] <= 31 && nums[1] > 31 && nums[1] <= maxHours) {
        hoursIdx = 1;
      }

      const hours = nums[hoursIdx];
      if (!(hours > 0 && hours <= maxHours)) continue;

      let amountIdx = -1;
      for (let k = hoursIdx + 1; k < nums.length; k++) {
        if (nums[k] >= minAmount && nums[k] < 2_500_000) {
          amountIdx = k;
          break;
        }
      }
      if (amountIdx === -1) continue;

      // Handle [hours, unitRate, totalAmount] column layout
      if (
        amountIdx + 1 < nums.length &&
        nums[amountIdx] >= 25 &&
        nums[amountIdx] <= 3000 &&
        nums[amountIdx + 1] > nums[amountIdx]
      ) {
        const expected1x = hours * nums[amountIdx];
        const nextAmt = nums[amountIdx + 1];
        if (expected1x > 0 && nextAmt >= expected1x * 0.92 && nextAmt <= expected1x * 2.15) {
          amountIdx = amountIdx + 1;
        }
      }

      const amount = nums[amountIdx];
      if (hours > 0 && amount >= minAmount) {
        return { hours, amount, matchedLine: line };
      }
    }
  }
  return { hours: null, amount: null, matchedLine: null };
}

function extractVariableEarningsRows(
  lines: string[],
  patterns: RegExp[],
  options?: {
    excludeLineRegex?: RegExp;
    usedLineIndices?: Set<number>;
    minAmount?: number;
    maxHours?: number;
    singleHoursThreshold?: number;
  },
): {
  totalAmount: number | null;
  totalHoursOnly: number | null;
  firstPairHours: number | null;
  firstPairAmount: number | null;
} {
  const minAmount = options?.minAmount ?? 50;
  const maxHours = options?.maxHours ?? 260;
  const singleHoursThreshold = options?.singleHoursThreshold ?? 50;
  const seenHere = new Set<number>();

  let totalAmount = 0;
  let totalHoursOnly = 0;
  let firstPairHours: number | null = null;
  let firstPairAmount: number | null = null;

  for (let i = 0; i < lines.length; i++) {
    if (seenHere.has(i) || options?.usedLineIndices?.has(i)) continue;
    const line = toTrLower(lines[i]);
    if (options?.excludeLineRegex && options.excludeLineRegex.test(line)) continue;

    let bestMatch: RegExpMatchArray | null = null;
    for (const rx of patterns) {
      const m = line.match(rx);
      if (m) {
        bestMatch = m;
        break;
      }
    }
    if (!bestMatch) continue;

    const idx = bestMatch.index ?? 0;
    const rawTail = line.slice(idx + bestMatch[0].length);
    const cleanedTail = stripPercentages(rawTail);
    const nextLine = i + 1 < lines.length ? toTrLower(lines[i + 1]) : '';

    let nums = extractNumbers(cleanedTail).filter(
      (n) => !(n >= 2020 && n <= 2035 && Number.isInteger(n)),
    );
    if (nums.length === 0 && nextLine && !/[a-zçğıöşü]{4,}/.test(nextLine.split(/\d/)[0] ?? '')) {
      nums = extractNumbers(stripPercentages(nextLine)).filter(
        (n) => !(n >= 2020 && n <= 2035 && Number.isInteger(n)),
      );
    }
    if (nums.length === 0) continue;

    seenHere.add(i);
    options?.usedLineIndices?.add(i);

    if (nums.length >= 2 && nums[0] > 0 && nums[0] <= maxHours) {
      // Pair or [hours, rate, amount]
      let amountIdx = -1;
      for (let k = 1; k < nums.length; k++) {
        if (nums[k] >= minAmount && nums[k] < 500_000) {
          amountIdx = k;
          break;
        }
      }
      if (amountIdx !== -1) {
        if (
          amountIdx + 1 < nums.length &&
          nums[amountIdx] >= 25 &&
          nums[amountIdx] <= 3000 &&
          nums[amountIdx + 1] > nums[amountIdx]
        ) {
          const expected = nums[0] * nums[amountIdx];
          if (expected > 0 && nums[amountIdx + 1] >= expected * 0.92 && nums[amountIdx + 1] <= expected * 2.2) {
            amountIdx += 1;
          }
        }
        const amt = nums[amountIdx];
        totalAmount += amt;
        if (firstPairHours === null) {
          firstPairHours = nums[0];
          firstPairAmount = amt;
        }
        continue;
      }
    }

    // Single value on the row: distinguish hours vs TL amount
    const first = nums[0];
    const hasHoursHint = /(?<![a-zçğıöşü])(saat|sa\.?)(?![a-zçğıöşü])/.test(cleanedTail);
    const hasCurrencyHint = /(?<![a-zçğıöşü])(tl|tutar|br[uü]t)(?![a-zçğıöşü])/.test(cleanedTail);

    if (
      first > 0 &&
      first <= maxHours &&
      (hasHoursHint || (!hasCurrencyHint && first <= singleHoursThreshold))
    ) {
      totalHoursOnly += first;
    } else if (first >= minAmount && first < 500_000) {
      totalAmount += first;
    }
  }

  return {
    totalAmount: totalAmount > 0 ? Number(totalAmount.toFixed(2)) : null,
    totalHoursOnly: totalHoursOnly > 0 ? Number(totalHoursOnly.toFixed(2)) : null,
    firstPairHours,
    firstPairAmount,
  };
}

interface NormalComponentRow {
  hours: number | null;
  amount: number | null;
  hadDayUnit: boolean;
}

interface NormalComponentSummary {
  matchedRows: number;
  missingHoursRows: number;
  sumHours: number;
  sumAmounts: number;
  normalWorkHours: number | null;
  normalWorkAmount: number | null;
  weekendHours: number | null;
  weekendAmount: number | null;
  rows: NormalComponentRow[];
}

function sliceLeftColumnTail(rawTail: string): string {
  // Stop before a second table column (deductions/totals on the same OCR line after left-column digits)
  const UNIT_WORDS = /^(saat|sa|g[uü]n|gn|tl|try|br[uü]t|br|tutar|tutar[ıi]|adet|[uü]cret|[uü]cret[iı]|[uü]cr|miktar)$/;
  const digitIdx = rawTail.search(/\d/);
  if (digitIdx === -1) return rawTail;

  const afterDigit = rawTail.slice(digitIdx);
  const wordRegex = /\b([a-zçğıöşü]{3,})\b/g;
  let m: RegExpExecArray | null;
  while ((m = wordRegex.exec(afterDigit)) !== null) {
    if (!UNIT_WORDS.test(m[1])) {
      return rawTail.slice(0, digitIdx + m.index);
    }
  }
  return rawTail;
}

function collectNormalEarningsComponents(lines: string[]): NormalComponentSummary {
  const normalWorkRx =
    /(?<![a-zçğıöşü])normal\s*(?:[cç]al[ıi][sş]ma|kazan[cç]|[uü]cret[iı]?|mesai)(?:\s*(?:g[uü]n[uü]?|saat[iı]?|[uü]cret[iı]?|kazan[cç][ıi]?|br[uü]t[uü]?))?(?![a-zçğıöşü])/;
  const weekendRx =
    /(?<![a-zçğıöşü])(?:hafta|haftal[ıi]k|h\.?)\s*tatil[iı]?(?:\s*(?:[uü]cret[iı]?|kazan[cç][ıi]?|br[uü]t[uü]?|g[uü]n[uü]?|saat[iı]?))?(?![a-zçğıöşü])/;

  const otherComponentPatterns: RegExp[] = [
    /(?<![a-zçğıöşü])(?:y[ıi]ll[ıi]k|senelik|y\.?)\s*(?:[uü]cretli\s*)?iz(?:in|n[iı])(?:\s*(?:[uü]cret[iı]?|kazan[cç][ıi]?|br[uü]t[uü]?|g[uü]n[uü]?|saat[iı]?))?(?![a-zçğıöşü])/,
    /(?<![a-zçğıöşü])(?:resmi|genel|bayram|ulusal\s*bayram|r\.?|g\.?)\s*tatil[iı]?(?:\s*(?:[uü]cret[iı]?|kazan[cç][ıi]?|br[uü]t[uü]?|g[uü]n[uü]?|saat[iı]?))?(?![a-zçğıöşü])/,
    /(?<![a-zçğıöşü])u\.?b\.?g\.?t\.?(?:\s*(?:[uü]cret[iı]?|kazan[cç][ıi]?|br[uü]t[uü]?|g[uü]n[uü]?|saat[iı]?))?(?![a-zçğıöşü])/,
    /(?<![a-zçğıöşü])(?:[uü]cretli|mazeret|evlilik|[oö]l[uü]m|do[gğ]um|babal[ıi]k|s[uü]t)\s*iz(?:in|n[iı])(?:\s*(?:[uü]cret[iı]?|kazan[cç][ıi]?|br[uü]t[uü]?|g[uü]n[uü]?|saat[iı]?))?(?![a-zçğıöşü])/,
    /(?<![a-zçğıöşü])[iı]dari\s*iz(?:in|n[iı])(?:\s*(?:[uü]cret[iı]?|kazan[cç][ıi]?|br[uü]t[uü]?|g[uü]n[uü]?|saat[iı]?))?(?![a-zçğıöşü])/,
  ];

  // Exclude overtime, bonuses, allowances, or summary totals ONLY in the label zone (not right-hand deduction columns)
  const excludeNonMesaiRx =
    /(?<![a-zçğıöşü])(fazla|f\.?\s*m\.?|ek\s*[cç]al[ıi][sş]ma|ikramiye|prim(?:i)?|har[cç]l[ıi]k|yard[ıi]m(?:[ıi])?|toplam(?:[ıi])?|tahakkuk|kesinti(?:si)?|matrah(?:[ıi])?|devreden|avans|net\s*[oö]denen|saat\s*[uü]cret|birim\s*[uü]cret)(?![a-zçğıöşü])/;
  const excludeMesaiWordRx = /(?<![a-zçğıöşü])mesai(?:si)?(?![a-zçğıöşü])/;

  const seenLines = new Set<number>();
  let matchedRows = 0;
  let missingHoursRows = 0;
  let sumHours = 0;
  let sumAmounts = 0;
  let normalWorkHours: number | null = null;
  let normalWorkAmount: number | null = null;
  let weekendHours: number | null = null;
  let weekendAmount: number | null = null;
  const rows: NormalComponentRow[] = [];
  const collectedItems: {
    kind: 'normal' | 'weekend' | 'other';
    hours: number | null;
    amount: number | null;
    hadDayUnit: boolean;
  }[] = [];

  for (let i = 0; i < lines.length; i++) {
    if (seenLines.has(i)) continue;
    const line = toTrLower(lines[i]);

    let kind: 'normal' | 'weekend' | 'other' | null = null;
    let match: RegExpMatchArray | null = null;

    const mNormal = line.match(normalWorkRx);
    if (mNormal) {
      kind = 'normal';
      match = mNormal;
    } else {
      const mWeekend = line.match(weekendRx);
      if (mWeekend) {
        kind = 'weekend';
        match = mWeekend;
      } else {
        for (const rx of otherComponentPatterns) {
          const mOther = line.match(rx);
          if (mOther) {
            kind = 'other';
            match = mOther;
            break;
          }
        }
      }
    }

    if (!kind || !match) continue;

    const idx = match.index ?? 0;
    const rawTail = line.slice(idx + match[0].length);
    const localBefore = line.slice(Math.max(0, idx - 18), idx);
    const labelAfter = rawTail.split(/\d/)[0] ?? '';
    const localLabelZone = `${localBefore} ${match[0]} ${labelAfter}`;

    if (excludeNonMesaiRx.test(localLabelZone)) continue;
    if (kind !== 'normal' && excludeMesaiWordRx.test(localLabelZone)) continue;
    if (kind === 'weekend' && /(?<![a-zçğıöşü])[cç]al[ıi][sş]ma(?:s[ıi])?(?![a-zçğıöşü])/.test(localLabelZone)) {
      continue;
    }

    const leftTail = sliceLeftColumnTail(rawTail);
    const cleanedTail = stripPercentages(leftTail);
    const nextLine = i + 1 < lines.length ? toTrLower(lines[i + 1]) : '';

    let nums = extractNumbers(cleanedTail).filter(
      (n) => !(n >= 2020 && n <= 2035 && Number.isInteger(n)),
    );
    if (nums.length === 0 && nextLine && !/[a-zçğıöşü]{4,}/.test(nextLine.split(/\d/)[0] ?? '')) {
      nums = extractNumbers(stripPercentages(sliceLeftColumnTail(nextLine))).filter(
        (n) => !(n >= 2020 && n <= 2035 && Number.isInteger(n)),
      );
    }
    if (nums.length === 0) continue;

    seenLines.add(i);
    matchedRows += 1;

    let rowHours: number | null = null;
    let rowAmount: number | null = null;
    let hadDayUnit = false;

    if (nums.length >= 2) {
      let hoursIdx = 0;
      if (
        nums.length >= 3 &&
        nums[0] <= 31 &&
        nums[1] <= 260 &&
        Math.abs(nums[1] - nums[0] * 7.5) <= 0.6
      ) {
        hoursIdx = 1;
      } else if (kind === 'normal' && nums.length >= 3 && nums[0] <= 31 && nums[1] > 31 && nums[1] <= 260) {
        hoursIdx = 1;
      }

      if (nums[hoursIdx] > 0 && nums[hoursIdx] <= 260) {
        rowHours = nums[hoursIdx];
        if (hoursIdx === 0 && rowHours <= 31 && /^\s*[^a-zçğıöşü\d]*\d+(?:[.,]\d+)?\s*g[uü]n(?![a-zçğıöşü])/.test(cleanedTail)) {
          hadDayUnit = true;
        }
      }

      let amountIdx = -1;
      for (let k = hoursIdx + 1; k < nums.length; k++) {
        if (nums[k] >= 100 && nums[k] < 2_500_000) {
          amountIdx = k;
          break;
        }
      }
      if (
        amountIdx !== -1 &&
        amountIdx + 1 < nums.length &&
        nums[amountIdx] >= 25 &&
        nums[amountIdx] <= 3000 &&
        nums[amountIdx + 1] > nums[amountIdx]
      ) {
        const expected = (rowHours ?? 0) * nums[amountIdx];
        if (expected > 0 && nums[amountIdx + 1] >= expected * 0.92 && nums[amountIdx + 1] <= expected * 2.15) {
          amountIdx += 1;
        }
      }
      if (amountIdx !== -1) {
        rowAmount = nums[amountIdx];
      }
    } else {
      // Single number on the component line
      const single = nums[0];
      const hasHoursHint = /(?<![a-zçğıöşü])(saat[iı]?|sa\.?)(?![a-zçğıöşü])/.test(
        `${match[0]} ${cleanedTail}`,
      );
      const hasDayHint = /(?<![a-zçğıöşü])(g[uü]n[uü]?)(?![a-zçğıöşü])/.test(
        `${match[0]} ${cleanedTail}`,
      );
      if (hasDayHint && single > 0 && single <= 31) {
        rowHours = single;
        hadDayUnit = true;
      } else if (single > 0 && single <= 240 && (hasHoursHint || single < 100)) {
        rowHours = single;
      } else if (single >= 100 && single < 2_500_000) {
        rowAmount = single;
      }
    }

    collectedItems.push({ kind, hours: rowHours, amount: rowAmount, hadDayUnit });
  }

  const hasNormalWithAmount = collectedItems.some(
    (it) => it.kind === 'normal' && it.amount !== null,
  );
  const filteredItems = hasNormalWithAmount
    ? collectedItems.filter((it) => !(it.kind === 'normal' && it.amount === null))
    : collectedItems;

  for (const item of filteredItems) {
    matchedRows += 1;
    rows.push({ hours: item.hours, amount: item.amount, hadDayUnit: item.hadDayUnit });

    if (item.hours !== null) {
      if (item.hadDayUnit) {
        sumHours += item.hours * 7.5;
      } else {
        const looksLikeDaysOnly =
          item.amount !== null &&
          item.hours <= 31 &&
          Number.isInteger(item.hours) &&
          item.amount / item.hours > 2500;
        if (looksLikeDaysOnly) {
          missingHoursRows += 1;
        } else {
          sumHours += item.hours;
        }
      }
    } else if (item.amount !== null) {
      missingHoursRows += 1;
    }

    if (item.amount !== null) {
      sumAmounts += item.amount;
    }

    if (item.kind === 'normal') {
      normalWorkHours = item.hadDayUnit && item.hours !== null ? item.hours * 7.5 : item.hours;
      normalWorkAmount = item.amount;
    } else if (item.kind === 'weekend') {
      weekendHours = item.hadDayUnit && item.hours !== null ? item.hours * 7.5 : item.hours;
      weekendAmount = item.amount;
    }
  }

  return {
    matchedRows,
    missingHoursRows,
    sumHours: Number(sumHours.toFixed(2)),
    sumAmounts: Number(sumAmounts.toFixed(2)),
    normalWorkHours,
    normalWorkAmount,
    weekendHours,
    weekendAmount,
    rows,
  };
}

export function parsePayslipText(rawText: string): ParsedPayslip {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const { periodMonth, periodYear } = extractPeriod(rawText);

  // =========================================================================
  // STAGE 1: Direct Hourly Rate Labels
  // (Ücretiniz, Saat Ücreti, Saatlik, Kök Ücret, Birim Ücret)
  // =========================================================================
  const ucretinizHourlyRes = findValueByPatterns(
    lines,
    [/(?<![a-zçğıöşü])[uü]cretiniz(?![a-zçğıöşü])/],
    (n) => n >= 25 && n <= 5000,
    { skipYears: true },
  );

  const directHourlyFallbackRes =
    ucretinizHourlyRes.value !== null
      ? ucretinizHourlyRes
      : findValueByPatterns(
          lines,
          [
            /(?<![a-zçğıöşü])saat(?:lik)?\s*(?:br[uü]t)?\s*[uü]cret[iı]?(?![a-zçğıöşü])/,
            /(?<![a-zçğıöşü])k[oö]k\s*[uü]cret(?![a-zçğıöşü])/,
            /(?<![a-zçğıöşü])birim\s*[uü]cret[iı]?(?![a-zçğıöşü])/,
            /(?<![a-zçğıöşü])saatlik\s*br[uü]t(?![a-zçğıöşü])/,
            /(?<![a-zçğıöşü])saat\s*[uü]cr\.?/,
            /(?<![a-zçğıöşü])normal\s*saat\s*[uü]cr/,
            /(?<![a-zçğıöşü])saatlik(?![a-zçğıöşü])/,
          ],
          (n) => n >= 25 && n <= 5000,
          { skipYears: true },
        );

  const normalGrossRes = findValueByPatterns(
    lines,
    [
      /(?<![a-zçğıöşü])normal\s*(?:[cç]al[ıi][sş]ma\s*)?(?:kazan[cç]|[uü]cret|br[uü]t[uü]?)(?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])normal\s*[cç]al[ıi][sş]ma(?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])ayl[ıi]k\s*br[uü]t(?:\s*[uü]cret)?(?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])br[uü]t\s*[uü]cret(?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])ayl[ıi]k\s*[uü]cret(?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])[cç]al[ıi][sş]ma\s*[uü]cret[iı]?(?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])[uü]cretiniz(?![a-zçğıöşü])/,
    ],
    (n) => n > 2000 && n < 2_000_000,
    { preferLargest: true, skipYears: true },
  );

  const totalGrossRes = findValueByPatterns(
    lines,
    [
      /(?<![a-zçğıöşü])tahakkuk\s*toplam[ıi]?(?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])toplam\s*tahakkuk(?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])br[uü]t\s*(?:kazan[cç]\s*)?toplam[ıi]?(?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])toplam\s*br[uü]t(?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])kazan[cç]\s*toplam[ıi]?(?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])toplam\s*kazan[cç](?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])gelir\s*toplam[ıi]?(?![a-zçğıöşü])/,
    ],
    (n) => n > 2500 && n < 2_500_000,
    { preferLargest: true, skipYears: true },
  );

  const workDaysRes = findValueByPatterns(
    lines,
    [
      /(?<![a-zçğıöşü])normal\s*g[uü]n(?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])ss[gk]\s*g[uü]n[uü]?(?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])[cç]al[ıi][sş][ıi]lan\s*g[uü]n(?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])[cç]al[ıi][sş]ma\s*g[uü]n[uü]?(?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])prim\s*g[uü]n[uü]?(?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])[uü]cret\s*g[uü]n[uü]?(?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])g[uü]n\s*say[ıi]s[ıi]?(?![a-zçğıöşü])/,
    ],
    (n) => n >= 1 && n <= 31,
  );

  const normalComponents = collectNormalEarningsComponents(lines);

  const normalRowPair =
    normalComponents.normalWorkAmount !== null
      ? {
          hours: normalComponents.normalWorkHours,
          amount: normalComponents.normalWorkAmount,
          matchedLine: null,
        }
      : extractRowHoursAndAmount(
          lines,
          [
            /(?<![a-zçğıöşü])normal\s*[cç]al[ıi][sş]ma(?:\s*(?:kazan[cç]|[uü]cret[iı]?|br[uü]t[uü]?))?(?![a-zçğıöşü])/,
            /(?<![a-zçğıöşü])normal\s*kazan[cç](?![a-zçğıöşü])/,
          ],
          { minAmount: 2000, maxHours: 260, preferHoursAboveDays: true },
        );

  const normalHoursRes = findValueByPatterns(
    lines,
    [
      /(?<![a-zçğıöşü])toplam\s*(?:normal\s*)?(?:[cç]al[ıi][sş]ma\s*)?saat[iı]?(?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])normal\s*(?:[cç]al[ıi][sş]ma\s*)?saat[iı]?(?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])[cç]al[ıi][sş]ma\s*saat[iı]?(?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])normal\s*s[uü]re(?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])top\.?\s*saat(?![a-zçğıöşü])/,
    ],
    (n) => n >= 150 && n <= 240,
    {
      stripPercentages: true,
      skipYears: true,
      excludeLineRegex: /(?<![a-zçğıöşü])(fazla\s*(?:[cç]al[ıi][sş]ma|mesai)|mesai|gece|ek\s*mesai|tatil\s*mesai)/,
    },
  );

  let normalHours = normalHoursRes.value;
  if (normalHours === null) {
    for (const rawLine of lines) {
      const line = stripPercentages(toTrLower(rawLine));
      if (/(?<![a-zçğıöşü])(fazla|mesai|ek|gece)(?![a-zçğıöşü])/.test(line) && !/normal/.test(line)) continue;
      if (/\b232[.,]50?\b/.test(line)) {
        normalHours = 232.5;
        break;
      }
      if (/\b217[.,]50?\b/.test(line)) {
        normalHours = 217.5;
        break;
      }
      if (/\b210(?:[.,]00?)?\b/.test(line) && /(saat|normal|[cç]al[ıi][sş]ma|s[uü]re)/.test(line)) {
        normalHours = 210;
        break;
      }
      if (/\b225(?:[.,]00?)?\b/.test(line) && /(saat|normal|[cç]al[ıi][sş]ma|s[uü]re)/.test(line)) {
        normalHours = 225;
        break;
      }
    }
  }

  const cumTaxRes = findValueByPatterns(
    lines,
    [
      /(?<![a-zçğıöşü])k[uü]m[uü]latif(?:\s*gelir)?(?:\s*vergi)?\s*matrah[ıi]?(?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])k[uü]m\.?\s*(?:gv|vergi)?\s*matrah[ıi]?(?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])devreden\s*(?:vergi\s*)?matrah[ıi]?(?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])k[uü]m[uü]latif\s*mat\.?/,
      /(?<![a-zçğıöşü])k[uü]m\.?\s*mat\.?/,
      /(?<![a-zçğıöşü])k[uü]m[uü]latif(?![a-zçğıöşü])/,
    ],
    (n) => n >= 0 && n < 20_000_000,
    { preferLargest: true, skipYears: true },
  );

  const cumulativeIsCarried = Boolean(
    cumTaxRes.matchedLine && /(devreden|[oö]nceki)/.test(cumTaxRes.matchedLine),
  );

  const fuelRes = findValueByPatterns(
    lines,
    [/(?<![a-zçğıöşü])yakacak(?:\s*yard[ıi]m[ıi]?)?(?![a-zçğıöşü])/, /(?<![a-zçğıöşü])[ıi]s[ıi]nma\s*yard/],
    (n) => n > 0 && n < 50000,
  );

  const childAssistRes = findValueByPatterns(
    lines,
    [/(?<![a-zçğıöşü])[cç]ocuk\s*(?:yard[ıi]m[ıi]?|zamm[ıi]?|paras[ıi]?)(?![a-zçğıöşü])/],
    (n) => n > 0 && n < 50000,
  );

  const childCountRes = findValueByPatterns(
    lines,
    [/(?<![a-zçğıöşü])[cç]ocuk\s*say[ıi]s[ıi]?(?![a-zçğıöşü])/],
    (n) => Number.isInteger(n) && n >= 0 && n <= 10,
  );

  const mealRes = findValueByPatterns(
    lines,
    [/(?<![a-zçğıöşü])yemek(?:\s*(?:yard[ıi]m[ıi]?|[uü]cret[iı]?|bedeli|paras[ıi]?))?(?![a-zçğıöşü])/],
    (n) => n > 0 && n < 50000,
  );

  const transportRes = findValueByPatterns(
    lines,
    [/(?<![a-zçğıöşü])yol(?:\s*(?:yard[ıi]m[ıi]?|paras[ıi]?|[uü]cret[iı]?))?(?![a-zçğıöşü])/, /(?<![a-zçğıöşü])ula[sş][ıi]m(?![a-zçğıöşü])/, /(?<![a-zçğıöşü])servis\s*yard/],
    (n) => n > 0 && n < 50000,
  );

  const holidayRes = findValueByPatterns(
    lines,
    [
      /(?<![a-zçğıöşü])bayram\s*(?:har[cç]l[ıi][gğ][ıi]?|yard[ıi]m[ıi]?|ikramiye(?:si)?)(?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])(?:ramazan|kurban)\s*bayram[ıi]?(?![a-zçğıöşü])/,
    ],
    (n) => n > 100 && n < 500_000,
    { preferLargest: true },
  );

  const bonusRes = findValueByPatterns(
    lines,
    [
      /(?<![a-zçğıöşü])akd[iı]\s*[iı]kramiye(?:\s*(?:br\.?|br[uü]t[uü]?|tutar[ıi]?))?(?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])[iı]lave\s*tediye(?:\s*(?:br\.?|br[uü]t[uü]?|tutar[ıi]?))?(?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])(?:sabit\s*)?[iı]kramiye\s*(?:br\.?|br[uü]t[uü]?|tutar[ıi]?)(?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])(?:sabit\s*)?[iı]kramiye(?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])tediye(?![a-zçğıöşü])/,
    ],
    (n) => n > 200 && n < 1_000_000,
    {
      excludeLineRegex: /(?<![a-zçğıöşü])bayram\s*[iı]kramiye/,
      leftColumnOnly: true,
      preferLargest: true,
      skipYears: true,
    },
  );

  const premiumRes = findValueByPatterns(
    lines,
    [
      /(?<![a-zçğıöşü])(?:performans|[uü]retim|te[sş]vik|devam|ba[sş]ar[ıi]|sat[ıi][sş])?\s*prim(?:i|leri)?(?![a-zçğıöşü])/,
    ],
    (n) => n > 50 && n < 500_000,
    {
      preferLargest: true,
      excludeLineRegex: /(prim\s*g[uü]n|ss[gk]\s*prim|sigorta\s*prim|i[sş]sizlik\s*prim|i[sş]veren\s*prim|prim\s*matrah|prim\s*taban)/,
    },
  );

  const weekendPatterns = [
    /(?<![a-zçğıöşü])hafta\s*tatil[iı]?(?:\s*(?:kazan[cç]|[uü]cret[iı]?|br[uü]t[uü]?))?(?![a-zçğıöşü])/,
  ];
  const weekendRow = extractRowHoursAndAmount(lines, weekendPatterns, {
    minAmount: 100,
    maxHours: 120,
    excludeLineRegex: /(?<![a-zçğıöşü])(mesai(?:si)?|[cç]al[ıi][sş]ma(?:s[ıi])?)(?![a-zçğıöşü])/,
  });
  const weekendRes = findValueByPatterns(
    lines,
    weekendPatterns,
    (n) => n > 100 && n < 500_000,
    {
      preferLargest: true,
      excludeLineRegex: /(?<![a-zçğıöşü])(mesai(?:si)?|[cç]al[ıi][sş]ma(?:s[ıi])?)(?![a-zçğıöşü])/,
    },
  );

  // Overtime & Night Work: track used line indices to avoid double-counting across overlapping labels
  const usedVariableLines = new Set<number>();

  const ot100Patterns = [
    /(?<![a-zçğıöşü])f\.?\s*m\.?\s*%?\s*100(?!\d)/,
    /(?<![a-zçğıöşü])mesai\s*%?\s*100(?!\d)/,
    /(?<![a-zçğıöşü])%\s*100\s*(?:fazla\s*)?(?:mesai|[cç]al[ıi][sş]ma)/,
    /(?<![a-zçğıöşü])fazla\s*(?:mesai|[cç]al[ıi][sş]ma)\s*\(?\s*%?\s*100/,
    /(?<![a-zçğıöşü])(?:bayram|pazar|resmi\s*tatil|tatil|hafta\s*tatil[iı]?)\s*(?:mesai(?:si)?|[cç]al[ıi][sş]ma(?:s[ıi])?)(?![a-zçğıöşü])/,
  ];
  const ot100Parsed = extractVariableEarningsRows(lines, ot100Patterns, {
    usedLineIndices: usedVariableLines,
    minAmount: 50,
    maxHours: 200,
    singleHoursThreshold: 50,
  });

  const ot50Patterns = [
    /(?<![a-zçğıöşü])f\.?\s*m\.?\s*%?\s*50(?!\d)/,
    /(?<![a-zçğıöşü])mesai\s*%?\s*50(?!\d)/,
    /(?<![a-zçğıöşü])%\s*50\s*(?:fazla\s*)?(?:mesai|[cç]al[ıi][sş]ma)/,
    /(?<![a-zçğıöşü])fazla\s*(?:mesai|[cç]al[ıi][sş]ma)\s*\(?\s*%?\s*50/,
    /(?<![a-zçğıöşü])hafta\s*i[cç]i\s*(?:fazla\s*)?(?:mesai|[cç]al[ıi][sş]ma)(?![a-zçğıöşü])/,
  ];
  const ot50Parsed = extractVariableEarningsRows(lines, ot50Patterns, {
    usedLineIndices: usedVariableLines,
    minAmount: 50,
    maxHours: 200,
    singleHoursThreshold: 50,
  });

  const hasSpecificOtRows =
    ot100Parsed.totalAmount !== null ||
    ot100Parsed.totalHoursOnly !== null ||
    ot50Parsed.totalAmount !== null ||
    ot50Parsed.totalHoursOnly !== null;

  const otGeneralPatterns = [
    /(?<![a-zçğıöşü])fazla\s*mesai(?:\s*toplam[ıi]?|\s*[uü]cret[iı]?|\s*kazan[cç][ıi]?)?(?![a-zçğıöşü])/,
    /(?<![a-zçğıöşü])fazla\s*[cç]al[ıi][sş]ma(?:\s*toplam[ıi]?|\s*[uü]cret[iı]?|\s*kazan[cç][ıi]?)?(?![a-zçğıöşü])/,
    /(?<![a-zçğıöşü])mesai\s*(?:[uü]cret[iı]?|kazan[cç][ıi]?)(?![a-zçğıöşü])/,
  ];
  const otGenParsed = extractVariableEarningsRows(lines, otGeneralPatterns, {
    usedLineIndices: usedVariableLines,
    excludeLineRegex: hasSpecificOtRows
      ? /(?<![a-zçğıöşü])(toplam|genel\s*toplam|normal)(?![a-zçğıöşü])/
      : /(?<![a-zçğıöşü])normal(?![a-zçğıöşü])/,
    minAmount: 50,
    maxHours: 200,
    singleHoursThreshold: 50,
  });

  const effectiveOt50 = ot50Parsed.totalAmount;
  const effectiveOt100 = ot100Parsed.totalAmount;
  const effectiveOtGeneral = otGenParsed.totalAmount;
  const overtimeGrossTotal =
    (effectiveOt50 ?? 0) + (effectiveOt100 ?? 0) + (effectiveOtGeneral ?? 0);

  const nightPatterns = [
    /(?<![a-zçğıöşü])gece\s*(?:zamm[ıi]?|[cç]al[ıi][sş]ma(?:s[ıi]|zamm[ıi]?)?|vardiya(?:s[ıi])?|fark[ıi]?|mesai(?:si)?|prim[iı]?)(?![a-zçğıöşü])/,
  ];
  const nightParsed = extractVariableEarningsRows(lines, nightPatterns, {
    usedLineIndices: usedVariableLines,
    minAmount: 20,
    maxHours: 260,
    singleHoursThreshold: 40,
  });

  const unionRes = findValueByPatterns(
    lines,
    [
      /(?<![a-zçğıöşü])sendika\s*(?:aidat[ıi]?\s*kesinti(?:si)?|aidat[ıi]?|kesinti(?:si)?)(?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])sendika(?![a-zçğıöşü])/,
    ],
    (n) => n > 50 && n < 100_000,
  );

  // Target Net Paid: prioritize "AVANS DAHİL NET ÖDENEN" over "NET ÖDENEN"
  const avansNetRes = findValueByPatterns(
    lines,
    [
      /(?<![a-zçğıöşü])avans\s*dahil\s*(?:[oö]denecek\s*)?net(?:\s*[oö]denen)?(?![a-zçğıöşü])/,
    ],
    (n) => n > 2000 && n < 2_000_000,
    { preferLargest: true, skipYears: true },
  );

  const standardNetRes = findValueByPatterns(
    lines,
    [
      /(?<![a-zçğıöşü])net\s*[oö]denen(?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])[oö]denecek\s*net(?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])ele\s*ge[cç]en(?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])[oö]denecek\s*tutar(?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])net\s*[uü]cret(?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])net\s*maa[sş](?![a-zçğıöşü])/,
      /(?<![a-zçğıöşü])bankaya\s*yatan(?![a-zçğıöşü])/,
    ],
    (n) => n > 2000 && n < 2_000_000,
    { preferLargest: true, skipYears: true },
  );

  const netPaid = avansNetRes.value ?? standardNetRes.value;
  const netPaidSource = avansNetRes.value !== null
    ? 'avans_dahil'
    : standardNetRes.value !== null
      ? 'net_odenen'
      : null;

  // =========================================================================
  // 4-STAGE ROOT HOURLY RATE RESOLUTION
  // =========================================================================
  const isPlausibleHourly = (r: number | null): r is number =>
    r !== null && Number.isFinite(r) && r >= 25 && r <= 5000;

  let resolvedHourly: number | null = null;
  let hourlyRateSource: HourlyRateSource = null;

  // Stage 1: Direct label (Ücretiniz / Saat Ücreti / Saatlik / Kök Ücret / Birim Ücret)
  if (isPlausibleHourly(directHourlyFallbackRes.value)) {
    resolvedHourly = Number(directHourlyFallbackRes.value.toFixed(2));
    hourlyRateSource = 'stage1_direct';
  }

  // Stage 2: Normal Çalışma / Normal Kazanç ÷ Çalışma Saati (e.g. 74308.13 / 187.50 = 396.31)
  if (resolvedHourly === null) {
    if (normalRowPair.hours !== null && normalRowPair.amount !== null) {
      const divHours =
        normalRowPair.hours <= 31 && Number.isInteger(normalRowPair.hours) && normalRowPair.amount / normalRowPair.hours > 5000
          ? normalRowPair.hours * 7.5
          : normalRowPair.hours;
      const candidate = Number((normalRowPair.amount / divHours).toFixed(2));
      if (isPlausibleHourly(candidate)) {
        resolvedHourly = candidate;
        hourlyRateSource = 'stage2_normal_div';
      }
    }
    if (resolvedHourly === null && normalGrossRes.value !== null) {
      const hrs =
        normalHours ??
        (workDaysRes.value !== null ? workDaysRes.value * 7.5 : null);
      if (hrs !== null && hrs > 0) {
        const candidate = Number((normalGrossRes.value / hrs).toFixed(2));
        if (isPlausibleHourly(candidate)) {
          resolvedHourly = candidate;
          hourlyRateSource = 'stage2_normal_div';
        }
      }
    }
  }

  // Stage 3: Reverse-calculate from Hafta Tatili (Tutar/Saat), FM %100 (Tutar/(Saat*2)),
  // FM %50 (Tutar/(Saat*1.5)), or İkramiye Br. (Tutar/75)
  if (resolvedHourly === null) {
    if (weekendRow.hours !== null && weekendRow.amount !== null) {
      let cand = Number((weekendRow.amount / weekendRow.hours).toFixed(2));
      if (!isPlausibleHourly(cand) && weekendRow.hours <= 7 && Number.isInteger(weekendRow.hours)) {
        cand = Number((weekendRow.amount / (weekendRow.hours * 7.5)).toFixed(2));
      }
      if (isPlausibleHourly(cand)) {
        resolvedHourly = cand;
        hourlyRateSource = 'stage3_weekend';
      }
    }
    if (resolvedHourly === null && ot100Parsed.firstPairHours !== null && ot100Parsed.firstPairAmount !== null) {
      const cand = Number((ot100Parsed.firstPairAmount / (ot100Parsed.firstPairHours * 2)).toFixed(2));
      if (isPlausibleHourly(cand)) {
        resolvedHourly = cand;
        hourlyRateSource = 'stage3_ot100';
      }
    }
    if (resolvedHourly === null && ot50Parsed.firstPairHours !== null && ot50Parsed.firstPairAmount !== null) {
      const cand = Number((ot50Parsed.firstPairAmount / (ot50Parsed.firstPairHours * 1.5)).toFixed(2));
      if (isPlausibleHourly(cand)) {
        resolvedHourly = cand;
        hourlyRateSource = 'stage3_ot50';
      }
    }
    if (resolvedHourly === null && bonusRes.value !== null && bonusRes.value > 0) {
      const cand = Number((bonusRes.value / 75).toFixed(2));
      if (isPlausibleHourly(cand)) {
        resolvedHourly = cand;
        hourlyRateSource = 'stage3_bonus';
      }
    }
  }

  const effectiveWeekendGross = normalComponents.weekendAmount ?? weekendRow.amount ?? weekendRes.value;
  const effectiveNormalGross =
    normalComponents.sumAmounts > 0 && normalComponents.sumAmounts >= (normalGrossRes.value ?? 0)
      ? normalComponents.sumAmounts
      : (normalGrossRes.value ?? normalRowPair.amount ?? null);

  // Total normal workHours resolution (150..240) covering all regular pay rows + math fallback:
  // 1) Collect hours from Normal Çalışma + Hafta Tatili + Yıllık İzin + Resmi/Genel Tatil + Ücretli İzin + İdari İzin
  // 2) Mathematical backup: if any component row is missing hours (or math total adds missing components),
  //    compute (Toplam Normal Kazanç Tutarı / Saatlik Ücret).
  const snapHours = (raw: number): number => {
    const nearestHalf = Math.round(raw * 2) / 2;
    return Math.abs(raw - nearestHalf) <= 0.25 ? nearestHalf : Number(raw.toFixed(1));
  };

  // Re-evaluate rows using resolvedHourly so even minimum-wage day-only rows (e.g. "1 gün 1.101 TL") convert cleanly to hours
  let refinedSumHours = 0;
  let refinedMissingRows = 0;
  for (const r of normalComponents.rows) {
    if (r.hours !== null) {
      if (r.hadDayUnit) {
        refinedSumHours += r.hours * 7.5;
      } else if (
        r.amount !== null &&
        r.hours <= 31 &&
        Number.isInteger(r.hours) &&
        resolvedHourly !== null &&
        resolvedHourly > 0 &&
        Math.abs(r.amount - r.hours * 7.5 * resolvedHourly) <= r.amount * 0.12 &&
        Math.abs(r.amount - r.hours * resolvedHourly) > r.amount * 0.2
      ) {
        refinedSumHours += r.hours * 7.5;
      } else if (
        r.amount !== null &&
        r.hours <= 31 &&
        Number.isInteger(r.hours) &&
        r.amount / r.hours > 2500
      ) {
        refinedMissingRows += 1;
      } else {
        refinedSumHours += r.hours;
      }
    } else if (r.amount !== null) {
      refinedMissingRows += 1;
    }
  }

  const effectiveSumHours = normalComponents.rows.length > 0 ? refinedSumHours : normalComponents.sumHours;
  const effectiveMissingRows = normalComponents.rows.length > 0 ? refinedMissingRows : normalComponents.missingHoursRows;

  const sumRowHours =
    effectiveSumHours >= 150 && effectiveSumHours <= 240
      ? Number(effectiveSumHours.toFixed(1))
      : null;

  let mathNormalHours: number | null = null;
  if (resolvedHourly !== null && resolvedHourly > 0) {
    const grossPool =
      normalComponents.sumAmounts > 0
        ? normalComponents.sumAmounts
        : effectiveNormalGross !== null
          ? effectiveNormalGross + (effectiveWeekendGross ?? 0)
          : null;
    if (grossPool !== null && grossPool > 0) {
      const snappedPool = snapHours(grossPool / resolvedHourly);
      if (snappedPool >= 150 && snappedPool <= 240) {
        mathNormalHours = snappedPool;
      } else if (effectiveNormalGross !== null && effectiveNormalGross > 0) {
        const snappedBase = snapHours(effectiveNormalGross / resolvedHourly);
        if (snappedBase >= 150 && snappedBase <= 240) {
          mathNormalHours = snappedBase;
        }
      }
    }
  }

  const isActualProofVal = (h: number | null): boolean =>
    h !== null &&
    (Math.abs(h - 210) <= 1.5 ||
      Math.abs(h - 217.5) <= 1.5 ||
      Math.abs(h - 232.5) <= 1.5);

  const componentTotalHours: number | null =
    effectiveMissingRows === 0 && sumRowHours !== null
      ? mathNormalHours !== null && mathNormalHours > sumRowHours + 1
        ? mathNormalHours
        : sumRowHours
      : (mathNormalHours ?? sumRowHours);

  // Summed regular pay rows (Normal Çalışma + Hafta Tatili + Yıllık İzin + Resmi Tatil...) ALWAYS override
  // single-line "Normal Çalışma Saati" when they yield a valid monthly total (>= normalHours or proving 210/217.5/232.5).
  if (normalComponents.matchedRows >= 2 && componentTotalHours !== null) {
    const normalHoursFromToplamLine = Boolean(
      normalHoursRes.matchedLine && /toplam|top\.?/.test(normalHoursRes.matchedLine),
    );
    if (
      normalHours === null ||
      componentTotalHours > normalHours ||
      isActualProofVal(componentTotalHours) ||
      !normalHoursFromToplamLine
    ) {
      normalHours = componentTotalHours;
    }
  } else if (normalHours === null && componentTotalHours !== null) {
    normalHours = componentTotalHours;
  }

  // Final workHours fallback from workDays * 7.5 only if within [150, 240]
  if (normalHours === null && workDaysRes.value !== null && workDaysRes.value > 0) {
    const fromDays = Number((workDaysRes.value * 7.5).toFixed(1));
    if (fromDays >= 150 && fromDays <= 240) {
      normalHours = fromDays;
    }
  }

  return {
    rawText,
    periodMonth,
    periodYear,
    hourlyGross: resolvedHourly,
    hourlyRateSource,
    normalGross: effectiveNormalGross,
    totalGross: totalGrossRes.value,
    workDays: workDaysRes.value,
    normalHours,
    cumulativeTaxBase: cumTaxRes.value,
    cumulativeIsCarried,
    fuelAssist: fuelRes.value,
    childAssistTotal: childAssistRes.value,
    childCount: childCountRes.value,
    mealAssist: mealRes.value,
    transportAssist: transportRes.value,
    bonusAmount: bonusRes.value,
    holidayAllowance: holidayRes.value,
    premiumBonus: premiumRes.value,
    weekendPayGross: effectiveWeekendGross,
    overtime50Gross: effectiveOt50,
    overtime50Hours: ot50Parsed.totalHoursOnly,
    overtime100Gross: effectiveOt100,
    overtime100Hours: ot100Parsed.totalHoursOnly,
    overtimeGeneralGross: effectiveOtGeneral,
    overtimeGeneralHours: otGenParsed.totalHoursOnly,
    overtimeGross: overtimeGrossTotal > 0 ? overtimeGrossTotal : null,
    nightPayGross: nightParsed.totalAmount,
    nightHours: nightParsed.totalHoursOnly,
    unionDeduction: unionRes.value,
    netPaid,
    netPaidSource,
  };
}

function getTemporaryEarningsGross(
  slip: ParsedPayslip,
  includeBonusAsTemp: boolean,
  hourlyRate = 0,
  settings?: Settings,
): number {
  const wdMult = settings?.weekdayMultiplier ?? 1.5;
  const hdMult = settings?.holidayMultiplier ?? 2;
  const nightPct = (settings?.nightRatePct ?? 10) / 100;

  const ot50FromHours =
    slip.overtime50Gross === null && slip.overtime50Hours && hourlyRate > 0
      ? slip.overtime50Hours * hourlyRate * wdMult
      : 0;
  const ot100FromHours =
    slip.overtime100Gross === null && slip.overtime100Hours && hourlyRate > 0
      ? slip.overtime100Hours * hourlyRate * hdMult
      : 0;
  const otGenFromHours =
    slip.overtimeGeneralGross === null && slip.overtimeGeneralHours && hourlyRate > 0
      ? slip.overtimeGeneralHours * hourlyRate * wdMult
      : 0;
  const nightFromHours =
    slip.nightPayGross === null && slip.nightHours && hourlyRate > 0
      ? slip.nightHours * hourlyRate * nightPct
      : 0;

  return (
    (slip.overtime50Gross ?? 0) +
    ot50FromHours +
    (slip.overtime100Gross ?? 0) +
    ot100FromHours +
    (slip.overtimeGeneralGross ?? 0) +
    otGenFromHours +
    (slip.nightPayGross ?? 0) +
    nightFromHours +
    (slip.holidayAllowance ?? 0) +
    (slip.premiumBonus ?? 0) +
    (includeBonusAsTemp ? (slip.bonusAmount ?? 0) : 0)
  );
}

function buildSimEntriesForSlip(
  year: number,
  month: number,
  tempGross: number,
): Record<string, DayEntry> {
  if (tempGross <= 0) return {};
  const key = `${year}-${String(month + 1).padStart(2, '0')}-01`;
  const entry = emptyDayEntry();
  entry.extras = [
    { id: 'ocr-temp', amount: tempGross, kind: 'gross', desc: 'OCR Ek Kazançlar' },
  ];
  return { [key]: entry };
}

function solveSalaryForNet(
  targetNet: number,
  year: number,
  month: number,
  simSettings: Settings,
  carried: number,
  simEntries: Record<string, DayEntry>,
): number {
  if (targetNet <= 0) return 0;
  const isMonthly = simSettings.salaryType === 'monthly_gross';
  let lo = 0;
  let hi = isMonthly ? Math.max(20000, targetNet * 2.5) : Math.max(100, (targetNet / 225) * 2.5);

  const evalNet = (amt: number) => {
    const next: Settings = {
      ...simSettings,
      salaryAmount: amt,
      hourlyGross: isMonthly ? amt / 225 : amt,
      hourlyGrossHistory: {},
    };
    return computePayroll(year, month, simEntries, next, carried).netSalary;
  };

  while (evalNet(hi) < targetNet && hi < 5_000_000) {
    hi *= 2;
  }
  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) / 2;
    if (evalNet(mid) >= targetNet) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}

const ACTUAL_31_MONTHS = new Set([0, 2, 4, 6, 7, 9, 11]); // Ocak, Mart, Mayıs, Temmuz, Ağustos, Ekim, Aralık

function resolveBasisFromPayslipFacts(p: ParsedPayslip): MonthBasis | null {
  const yr = p.periodYear ?? new Date().getFullYear();
  const dim = p.periodMonth !== null ? daysInMonth(yr, p.periodMonth) : null;

  // Priority 1: Computed or extracted total normal work hours (150..240)
  if (p.normalHours !== null) {
    // Even if SGK Günü = 30 in February, 210h (28*7.5) or 217.5h (29*7.5) or 232.5h (31*7.5) proves Fiili Gün!
    if (
      Math.abs(p.normalHours - 232.5) <= 1.5 ||
      Math.abs(p.normalHours - 210) <= 1.5 ||
      Math.abs(p.normalHours - 217.5) <= 1.5
    ) {
      return 'actual';
    }
    if (Math.abs(p.normalHours - 225) <= 1.5) {
      // 225h in February or a 31-day month proves Sabit 30 Gün; in a 30-day month both systems give 225h.
      if (p.periodMonth === 1 || (p.periodMonth !== null && ACTUAL_31_MONTHS.has(p.periodMonth))) {
        return 'fixed30';
      }
    }
  }

  // Priority 2: Mathematical ratio (Total Normal Earnings / Hourly Rate)
  if (p.hourlyGross && p.normalGross) {
    const directRatio = p.normalGross / p.hourlyGross;
    const combinedRatio = (p.normalGross + (p.weekendPayGross ?? 0)) / p.hourlyGross;
    const ratioHours =
      combinedRatio >= 150 && combinedRatio <= 240 ? combinedRatio : directRatio;

    if (
      Math.abs(ratioHours - 232.5) <= 2 ||
      Math.abs(ratioHours - 210) <= 2 ||
      Math.abs(ratioHours - 217.5) <= 2
    ) {
      return 'actual';
    }
    if (Math.abs(ratioHours - 225) <= 2) {
      if (p.periodMonth === 1 || (p.periodMonth !== null && ACTUAL_31_MONTHS.has(p.periodMonth))) {
        return 'fixed30';
      }
    }
  }

  // Priority 3: Work days fallback (February SGK Günü = 30 is statutory and ignored unless 225h confirmed above)
  if (p.workDays !== null) {
    if (p.workDays === 31 || p.workDays === 28 || p.workDays === 29) {
      return 'actual';
    }
    if (p.workDays === 30 && dim !== null && dim === 31) {
      return 'fixed30';
    }
  }

  return null;
}

export function analyzePayslipCandidates(
  payslips: ParsedPayslip[],
  baseSettings: Settings,
): OcrAnalysisResult {
  const validSlips = payslips.filter((p) => p.rawText.trim().length > 0);
  const now = new Date();

  const primary = validSlips[0] ?? parsePayslipText('');
  const latest = validSlips[validSlips.length - 1] ?? primary;
  const defaultYear = primary.periodYear ?? baseSettings.legislationYear ?? now.getFullYear();
  const defaultMonth = primary.periodMonth ?? now.getMonth();

  const pickLast = <T,>(fn: (p: ParsedPayslip) => T | null): T | null => {
    for (let i = validSlips.length - 1; i >= 0; i--) {
      const v = fn(validSlips[i]);
      if (v !== null) return v;
    }
    return null;
  };

  const explicitHourly = pickLast((p) => p.hourlyGross);
  const hourlySource = pickLast((p) => p.hourlyRateSource);
  const explicitNormalGross = pickLast((p) => p.normalGross);
  const explicitTotalGross = pickLast((p) => p.totalGross);
  const fuelAssist = pickLast((p) => p.fuelAssist);
  const childAssistTotal = pickLast((p) => p.childAssistTotal);
  const detectedChildCount = pickLast((p) => p.childCount);
  const mealAssist = pickLast((p) => p.mealAssist);
  const transportAssist = pickLast((p) => p.transportAssist);
  const bonusAmount = pickLast((p) => p.bonusAmount);
  const holidayAllowance = pickLast((p) => p.holidayAllowance);
  const premiumBonus = pickLast((p) => p.premiumBonus);
  const ot50 = pickLast((p) => p.overtime50Gross);
  const ot100 = pickLast((p) => p.overtime100Gross);
  const otGen = pickLast((p) => p.overtimeGeneralGross);
  const nightPayGross = pickLast((p) => p.nightPayGross);
  const unionDeduction = pickLast((p) => p.unionDeduction);

  // Stage 4a fallback normal gross: if hourly rate wasn't found and only totalGross was printed
  const inferredMonthlyGross =
    explicitNormalGross ??
    (explicitHourly === null && explicitTotalGross !== null
      ? (() => {
          const subtractiveExtras =
            (fuelAssist ?? 0) +
            (childAssistTotal ?? 0) +
            (mealAssist ?? 0) +
            (transportAssist ?? 0) +
            (bonusAmount ?? 0) +
            (holidayAllowance ?? 0) +
            (premiumBonus ?? 0) +
            (ot50 ?? 0) +
            (ot100 ?? 0) +
            (otGen ?? 0) +
            (nightPayGross ?? 0);
          const candidate = explicitTotalGross - subtractiveExtras;
          return candidate > 2000 ? Number(candidate.toFixed(2)) : explicitTotalGross;
        })()
      : null);

  // Child count & per-child gross resolution
  let childCount = detectedChildCount ?? baseSettings.childCount ?? 0;
  let childAssistAmount = 0;
  if (childAssistTotal !== null && childAssistTotal > 0) {
    if (childCount > 0) {
      childAssistAmount = Number((childAssistTotal / childCount).toFixed(2));
    } else if (baseSettings.childAssistAmount > 0) {
      const guessedCount = Math.max(1, Math.min(5, Math.round(childAssistTotal / baseSettings.childAssistAmount)));
      childCount = guessedCount;
      childAssistAmount = Number((childAssistTotal / guessedCount).toFixed(2));
    } else {
      childCount = 1;
      childAssistAmount = childAssistTotal;
    }
  }

  // Month basis detection across 1 or 2 payslips
  const isActualProofHours = (h: number | null): boolean =>
    h !== null &&
    (Math.abs(h - 210) <= 1.5 ||
      Math.abs(h - 217.5) <= 1.5 ||
      Math.abs(h - 232.5) <= 1.5);
  const hasActualHoursProof = validSlips.some((p) => isActualProofHours(p.normalHours));

  const slipFactBases = validSlips
    .map((p) => resolveBasisFromPayslipFacts(p))
    .filter((b): b is MonthBasis => b !== null);

  let factConfirmedBasis: MonthBasis | null = null;
  let comparisonNote: string | null = null;

  if (hasActualHoursProof) {
    factConfirmedBasis = 'actual';
  } else if (slipFactBases.length > 0) {
    const actualVotes = slipFactBases.filter((b) => b === 'actual').length;
    const fixedVotes = slipFactBases.filter((b) => b === 'fixed30').length;
    if (actualVotes > fixedVotes) factConfirmedBasis = 'actual';
    else if (fixedVotes > actualVotes) factConfirmedBasis = 'fixed30';
  }

  if (validSlips.length >= 2) {
    const s1 = validSlips[0];
    const s2 = validSlips[1];
    const m1 = s1.periodMonth;
    const m2 = s2.periodMonth;
    const y1 = s1.periodYear ?? defaultYear;
    const y2 = s2.periodYear ?? defaultYear;
    const d1 = m1 !== null ? daysInMonth(y1, m1) : null;
    const d2 = m2 !== null ? daysInMonth(y2, m2) : null;

    if (hasActualHoursProof) {
      factConfirmedBasis = 'actual';
      comparisonNote =
        'Bordro saat toplamı (210 / 217,5 / 232,5 saat) doğrultusunda Fiili Gün esası kesinleştirildi.';
    } else if (d1 !== null && d2 !== null && d1 !== d2 && s1.normalGross && s2.normalGross) {
      const grossDiffPct = Math.abs(s1.normalGross - s2.normalGross) / Math.max(s1.normalGross, s2.normalGross);
      if (grossDiffPct < 0.01) {
        factConfirmedBasis = 'fixed30';
        comparisonNote = `2 farklı ay (${MONTH_NAMES[m1!]} & ${MONTH_NAMES[m2!]}) karşılaştırıldı: normal kazanç aynı kaldığı için Sabit 30 Gün (225 saat) doğrulandı.`;
      } else {
        factConfirmedBasis = 'actual';
        comparisonNote = `2 farklı ay (${MONTH_NAMES[m1!]} & ${MONTH_NAMES[m2!]}) karşılaştırıldı: gün sayısına göre kazanç değiştiği için Fiili Gün doğrulandı.`;
      }
    } else if (factConfirmedBasis) {
      comparisonNote =
        factConfirmedBasis === 'actual'
          ? '2 bordro incelendi ve Fiili Gün (28/30/31 gün × 7,5 saat) esası doğrulandı.'
          : '2 bordro incelendi ve Sabit 30 Gün (her ay 225 saat) esası doğrulandı.';
    }
  }

  const singleIsThirtyOrUnknown =
    validSlips.length <= 1 &&
    factConfirmedBasis === null &&
    (primary.periodMonth === null || THIRTY_DAY_MONTHS.has(primary.periodMonth));

  const cleanHoursRatio = (amount: number, rate: number): number => {
    const raw = amount / rate;
    const nearestHalf = Math.round(raw * 2) / 2;
    if (Math.abs(raw - nearestHalf) <= 0.08) return nearestHalf;
    return Number(raw.toFixed(2));
  };

  const approxHourly =
    explicitHourly ??
    (inferredMonthlyGross ? inferredMonthlyGross / 225 : null);

  // Determine bonus hours and whether detected bonus is recurring monthly fixed
  let bonusIsMonthlyFixed = false;
  let estimatedBonusHours = getBonusHours(baseSettings);
  if (bonusAmount !== null && bonusAmount > 0 && approxHourly && approxHourly > 0) {
    const ratio = cleanHoursRatio(bonusAmount, approxHourly);
    if (ratio >= 5 && ratio <= 200) {
      estimatedBonusHours = ratio;
      // Treat typical monthly bonus ranges (up to ~120h) as monthly fixed by default
      if (ratio <= 120) {
        bonusIsMonthlyFixed = true;
      }
    }
  }

  let estimatedUnionHours = baseSettings.unionHours;
  if (unionDeduction !== null && unionDeduction > 0 && approxHourly && approxHourly > 0) {
    const ratio = cleanHoursRatio(unionDeduction, approxHourly);
    if (ratio >= 0.5 && ratio <= 40) {
      estimatedUnionHours = ratio;
    }
  }

  const simBaseBenefits: Benefit[] = [];
  if (mealAssist && mealAssist > 0) {
    simBaseBenefits.push({ id: 'sim-meal', name: 'Yemek Yardımı', amount: mealAssist, kind: 'gross', basis: 'monthly' });
  }
  if (transportAssist && transportAssist > 0) {
    simBaseBenefits.push({ id: 'sim-road', name: 'Yol Yardımı', amount: transportAssist, kind: 'gross', basis: 'monthly' });
  }

  const buildTempSettings = (
    salaryType: Extract<SalaryType, 'hourly_gross' | 'monthly_gross'>,
    monthBasis: MonthBasis,
    salaryAmount: number,
    overrideBonusHours: number,
    overrideUnionHours: number,
  ): Settings => ({
    ...baseSettings,
    salaryType,
    monthBasis,
    salaryAmount,
    hourlyGross: salaryType === 'hourly_gross' ? salaryAmount : salaryAmount / 225,
    hourlyGrossHistory: {},
    bonusHours: overrideBonusHours,
    unionHours: overrideUnionHours,
    autoCarry: false,
    carriedTaxBase: 0,
    childCount,
    childAssistAmount,
    childAssistKind: 'gross',
    fuelAssist: fuelAssist ?? 0,
    fuelAssistKind: 'gross',
    benefits: simBaseBenefits,
    monthlySocialHistory: {},
    monthlyCashBenefits: {},
    monthlyInKindBenefits: {},
    monthlyTisDiff: {},
  });

  const scenarioDefs: {
    salaryType: Extract<SalaryType, 'hourly_gross' | 'monthly_gross'>;
    monthBasis: MonthBasis;
    label: string;
  }[] = [
    { salaryType: 'hourly_gross', monthBasis: 'fixed30', label: 'Saatlik Brüt + Sabit 30 Gün (225 sa)' },
    { salaryType: 'hourly_gross', monthBasis: 'actual', label: 'Saatlik Brüt + Fiili Gün (28/30/31)' },
    { salaryType: 'monthly_gross', monthBasis: 'fixed30', label: 'Aylık Sabit Brüt + Sabit 30 Gün' },
    { salaryType: 'monthly_gross', monthBasis: 'actual', label: 'Aylık Sabit Brüt + Fiili Gün' },
  ];

  // Candidate bonus/union hypotheses for simulation accuracy:
  // If payslip explicitly printed bonusAmount -> inject exact bonusAmount (via bonusHours=0 + tempGross or bonusHours)
  // If payslip didn't print bonusAmount -> compare 0 bonus vs default bonusHours
  const unionCandidates =
    unionDeduction !== null ? [estimatedUnionHours] : [0, baseSettings.unionHours];
  const bonusModeCandidates =
    bonusAmount !== null
      ? [{ bHours: 0, includeBonusAsTemp: true }]
      : [{ bHours: 0, includeBonusAsTemp: false }, { bHours: getBonusHours(baseSettings), includeBonusAsTemp: false }];

  let bestObservedBonusHours = bonusIsMonthlyFixed ? estimatedBonusHours : bonusAmount === null ? 0 : 0;
  let bestObservedUnionHours = unionDeduction !== null ? estimatedUnionHours : baseSettings.unionHours;

  const scenarios: ScenarioSimulation[] = scenarioDefs.map((def) => {
    const refSlip = latest;
    const refYear = refSlip.periodYear ?? defaultYear;
    const refMonth = refSlip.periodMonth ?? defaultMonth;
    const refDim = def.monthBasis === 'fixed30' ? 30 : daysInMonth(refYear, refMonth);
    const refHours = refDim * 7.5;

    let candidateHourly = 0;
    let candidateSalaryAmount = 0;

    if (explicitHourly && explicitHourly > 0) {
      candidateHourly = explicitHourly;
      candidateSalaryAmount =
        def.salaryType === 'hourly_gross'
          ? candidateHourly
          : Number((candidateHourly * 225).toFixed(2));
    } else if (inferredMonthlyGross && inferredMonthlyGross > 0) {
      if (def.salaryType === 'monthly_gross') {
        candidateSalaryAmount = inferredMonthlyGross;
        candidateHourly = candidateSalaryAmount / 225;
      } else {
        candidateHourly = inferredMonthlyGross / refHours;
        candidateSalaryAmount = Number(candidateHourly.toFixed(4));
      }
    } else if (refSlip.netPaid && refSlip.netPaid > 0) {
      const tempForSolve = buildTempSettings(def.salaryType, def.monthBasis, 0, bonusAmount ? 0 : estimatedBonusHours, estimatedUnionHours);
      const tempEarnings = getTemporaryEarningsGross(refSlip, bonusAmount !== null, 0, baseSettings);
      const simEntries = buildSimEntriesForSlip(refYear, refMonth, tempEarnings);
      const carriedGuess =
        refSlip.cumulativeTaxBase !== null
          ? refSlip.cumulativeIsCarried
            ? refSlip.cumulativeTaxBase
            : Math.max(0, refSlip.cumulativeTaxBase - refSlip.netPaid * 0.85)
          : 0;
      const solved = solveSalaryForNet(
        refSlip.netPaid,
        refYear,
        refMonth,
        tempForSolve,
        carriedGuess,
        simEntries,
      );
      candidateSalaryAmount = Number(solved.toFixed(2));
      candidateHourly = def.salaryType === 'hourly_gross' ? candidateSalaryAmount : candidateSalaryAmount / 225;
    }

    let bestConfigSimulatedNets: number[] = [];
    let bestConfigErrors: number[] = [];
    let bestConfigAvgError = Infinity;

    for (const bCand of bonusModeCandidates) {
      for (const uCand of unionCandidates) {
        const tempSettings = buildTempSettings(
          def.salaryType,
          def.monthBasis,
          candidateSalaryAmount,
          bCand.bHours,
          uCand,
        );
        const simulatedNets: number[] = [];
        const netErrors: number[] = [];

        for (const slip of validSlips) {
          const sy = slip.periodYear ?? defaultYear;
          const sm = slip.periodMonth ?? defaultMonth;
          const tempEarnings = getTemporaryEarningsGross(
            slip,
            bCand.includeBonusAsTemp,
            candidateHourly,
            baseSettings,
          );
          const simEntries = buildSimEntriesForSlip(sy, sm, tempEarnings);

          let bestSimNet = 0;
          let bestSlipErr = Infinity;

          const carriedCandidates: number[] = [0];
          if (slip.cumulativeTaxBase !== null) {
            if (slip.cumulativeIsCarried) {
              carriedCandidates.unshift(slip.cumulativeTaxBase);
            } else {
              const roughTaxBase =
                (slip.normalGross ?? candidateHourly * (def.monthBasis === 'fixed30' ? 225 : daysInMonth(sy, sm) * 7.5)) *
                0.85;
              carriedCandidates.push(Math.max(0, slip.cumulativeTaxBase - roughTaxBase));
              carriedCandidates.push(slip.cumulativeTaxBase);
            }
          }

          for (const cBase of carriedCandidates) {
            const res = computePayroll(sy, sm, simEntries, tempSettings, cBase);
            if (slip.netPaid && slip.netPaid > 0) {
              const err = Math.abs(res.netSalary - slip.netPaid);
              if (err < bestSlipErr) {
                bestSlipErr = err;
                bestSimNet = res.netSalary;
              }
            } else {
              bestSimNet = res.netSalary;
              bestSlipErr = 0;
              break;
            }
          }

          simulatedNets.push(bestSimNet);
          netErrors.push(bestSlipErr === Infinity ? 0 : bestSlipErr);
        }

        const avgErr =
          netErrors.length > 0
            ? netErrors.reduce((a, b) => a + b, 0) / netErrors.length
            : 0;
        if (avgErr < bestConfigAvgError) {
          bestConfigAvgError = avgErr;
          bestConfigSimulatedNets = simulatedNets;
          bestConfigErrors = netErrors;
          if (def.monthBasis === (factConfirmedBasis ?? def.monthBasis)) {
            if (bonusAmount === null && bCand.bHours === 0 && avgErr < 500) {
              bestObservedBonusHours = 0;
            }
            if (unionDeduction === null && uCand === 0 && avgErr < 500) {
              bestObservedUnionHours = 0;
            }
          }
        }
      }
    }

    const hasNetTargets = validSlips.some((s) => (s.netPaid ?? 0) > 0);
    const avgError = bestConfigAvgError === Infinity ? 0 : bestConfigAvgError;
    const maxError = bestConfigErrors.length > 0 ? Math.max(...bestConfigErrors) : 0;

    let penalty = hasNetTargets ? avgError : 50;
    if (factConfirmedBasis && def.monthBasis !== factConfirmedBasis) {
      // Hour-verified or fact-verified month basis must never be overridden by net simulation differences
      penalty += 1_000_000;
    } else if (singleIsThirtyOrUnknown && def.monthBasis !== 'fixed30') {
      penalty += 250;
    }
    if (explicitHourly && def.salaryType === 'hourly_gross') {
      penalty -= 15;
    } else if (!explicitHourly && inferredMonthlyGross && def.salaryType === 'monthly_gross') {
      penalty -= 10;
    }

    return {
      salaryType: def.salaryType,
      monthBasis: def.monthBasis,
      label: def.label,
      hourlyGross: candidateHourly,
      salaryAmount: candidateSalaryAmount,
      simulatedNets: bestConfigSimulatedNets,
      netErrors: bestConfigErrors,
      avgError,
      maxError,
      score: penalty,
    };
  });

  const sorted = [...scenarios].sort((a, b) => {
    if (factConfirmedBasis) {
      const aMatch = a.monthBasis === factConfirmedBasis ? 0 : 1;
      const bMatch = b.monthBasis === factConfirmedBasis ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
    }
    return a.score - b.score;
  });
  const best = sorted[0] ?? null;

  const chosenBasis: MonthBasis = hasActualHoursProof
    ? 'actual'
    : factConfirmedBasis ??
      (singleIsThirtyOrUnknown ? 'fixed30' : best?.monthBasis ?? 'fixed30');

  // Stage 4: If Stages 1-3 did NOT resolve an hourly rate:
  // - Stage 4a: Aylık Brüt / Brüt Ücret found -> monthly_gross
  // - Stage 4b: Only Net Ödenen found -> monthly_net
  let chosenSalaryType: SalaryType =
    best?.salaryType ?? (explicitHourly ? 'hourly_gross' : 'monthly_gross');
  let chosenSalaryAmount = best ? Number(best.salaryAmount.toFixed(2)) : 0;

  if (!explicitHourly && !inferredMonthlyGross && latest.netPaid && latest.netPaid > 0) {
    chosenSalaryType = 'monthly_net';
    const tempEarnings = getTemporaryEarningsGross(latest, bonusAmount !== null);
    if (tempEarnings <= 0) {
      chosenSalaryAmount = Number(latest.netPaid.toFixed(2));
    } else if (best && best.salaryAmount > 0) {
      const refY = latest.periodYear ?? defaultYear;
      const refM = latest.periodMonth ?? defaultMonth;
      const baseOnlySettings = buildTempSettings(
        best.salaryType,
        best.monthBasis,
        best.salaryAmount,
        bonusIsMonthlyFixed ? estimatedBonusHours : 0,
        unionDeduction !== null ? estimatedUnionHours : bestObservedUnionHours,
      );
      const baseRes = computePayroll(refY, refM, {}, baseOnlySettings, latest.cumulativeTaxBase ?? 0);
      chosenSalaryAmount = Number(baseRes.netSalary.toFixed(2));
    } else {
      chosenSalaryAmount = Number(latest.netPaid.toFixed(2));
    }
  }

  const chosenHourlyRate =
    explicitHourly ?? best?.hourlyGross ?? approxHourly ?? 0;

  if (bonusAmount !== null && bonusAmount > 0 && chosenHourlyRate > 0) {
    const ratio = cleanHoursRatio(bonusAmount, chosenHourlyRate);
    if (ratio >= 5 && ratio <= 200) {
      estimatedBonusHours = ratio;
      if (ratio <= 120) {
        bonusIsMonthlyFixed = true;
      }
    }
  }
  if (unionDeduction !== null && unionDeduction > 0 && chosenHourlyRate > 0) {
    const ratio = cleanHoursRatio(unionDeduction, chosenHourlyRate);
    if (ratio >= 0.5 && ratio <= 40) {
      estimatedUnionHours = ratio;
    }
  }

  // Determine payslip work days & work hours
  const refPeriodYear = latest.periodYear ?? defaultYear;
  const refPeriodMonth = latest.periodMonth ?? defaultMonth;
  const refDim = daysInMonth(refPeriodYear, refPeriodMonth);
  const resolvedWorkHours =
    latest.normalHours ??
    (chosenBasis === 'fixed30' ? 225 : Number((refDim * 7.5).toFixed(1)));
  const sgk30ActualHoursOverride =
    chosenBasis === 'actual' &&
    latest.workDays === 30 &&
    latest.normalHours !== null &&
    isActualProofHours(latest.normalHours);
  const detectedWorkDays = sgk30ActualHoursOverride
    ? Math.round(latest.normalHours! / 7.5)
    : latest.workDays ??
      (latest.normalHours !== null ? Math.round(latest.normalHours / 7.5) : null) ??
      (chosenBasis === 'fixed30' ? 30 : refDim);
  const safeWorkDays = Math.max(1, Math.min(31, detectedWorkDays));

  // Build editable extra items list with exact defaults per payment mode
  const extraItems: OcrDetectedExtraItem[] = [];
  const pushExtra = (
    id: string,
    category: OcrExtraCategory,
    name: string,
    amount: number | null,
    mode: OcrExtraPaymentMode,
  ) => {
    if (amount === null || amount <= 0) return;
    extraItems.push({
      id,
      category,
      name,
      amount: Number(amount.toFixed(2)),
      dailyAmount: Number((amount / safeWorkDays).toFixed(4)),
      mode,
    });
  };

  pushExtra('ocr-fuel', 'fuel', 'Yakacak Yardımı', fuelAssist, 'monthly_fixed');
  pushExtra('ocr-child', 'child', 'Çocuk Yardımı', childAssistTotal, 'monthly_fixed');
  pushExtra('ocr-meal', 'meal', 'Yemek Yardımı', mealAssist, 'daily_worked');
  pushExtra('ocr-transport', 'transport', 'Yol Yardımı', transportAssist, 'daily_worked');

  // Double-bonus guard: when monthly fixed bonus is already filled in İkramiye (Saat) above,
  // omit it from extraItems so applying settings never duplicates bonus as both hours & yan hak.
  const bonusCapturedInHours = bonusIsMonthlyFixed && estimatedBonusHours > 0 && chosenHourlyRate > 0;
  if (!bonusCapturedInHours && bonusAmount !== null && bonusAmount > 0) {
    pushExtra('ocr-bonus', 'bonus', 'İkramiye', bonusAmount, 'one_time');
  }

  pushExtra('ocr-holiday', 'holiday_aid', 'Bayram Harçlığı', holidayAllowance, 'one_time');
  pushExtra('ocr-premium', 'premium', 'Prim', premiumBonus, 'one_time');

  const ot50DisplayAmt =
    ot50 ??
    (latest.overtime50Hours && chosenHourlyRate > 0
      ? Number((latest.overtime50Hours * chosenHourlyRate * (baseSettings.weekdayMultiplier || 1.5)).toFixed(2))
      : null);
  const ot100DisplayAmt =
    ot100 ??
    (latest.overtime100Hours && chosenHourlyRate > 0
      ? Number((latest.overtime100Hours * chosenHourlyRate * (baseSettings.holidayMultiplier || 2)).toFixed(2))
      : null);
  const otGenDisplayAmt =
    otGen ??
    (latest.overtimeGeneralHours && chosenHourlyRate > 0
      ? Number((latest.overtimeGeneralHours * chosenHourlyRate * (baseSettings.weekdayMultiplier || 1.5)).toFixed(2))
      : null);
  const nightDisplayAmt =
    nightPayGross ??
    (latest.nightHours && chosenHourlyRate > 0
      ? Number((latest.nightHours * chosenHourlyRate * ((baseSettings.nightRatePct || 10) / 100)).toFixed(2))
      : null);

  pushExtra('ocr-ot50', 'overtime', 'Fazla Mesai (%50)', ot50DisplayAmt, 'one_time');
  pushExtra('ocr-ot100', 'overtime', 'Fazla Mesai (%100)', ot100DisplayAmt, 'one_time');
  pushExtra('ocr-otgen', 'overtime', 'Fazla Mesai / Çalışma', otGenDisplayAmt, 'one_time');
  pushExtra('ocr-night', 'night', 'Gece Zammı / Çalışması', nightDisplayAmt, 'one_time');

  let carriedTaxBase = baseSettings.carriedTaxBase;
  const latestCum = pickLast((p) => p.cumulativeTaxBase);
  if (latestCum !== null) {
    carriedTaxBase = Number(latestCum.toFixed(2));
  }

  const detectedSummary: string[] = [];
  if (primary.periodMonth !== null) {
    detectedSummary.push(`Dönem: ${MONTH_NAMES[primary.periodMonth]} ${primary.periodYear ?? defaultYear}`);
  }
  if (explicitHourly) {
    const sourceSuffix =
      hourlySource === 'stage2_normal_div'
        ? ' (Normal/Saat)'
        : hourlySource === 'stage3_weekend'
          ? ' (Hafta Tatili)'
          : hourlySource === 'stage3_ot100'
            ? ' (FM %100)'
            : hourlySource === 'stage3_ot50'
              ? ' (FM %50)'
              : hourlySource === 'stage3_bonus'
                ? ' (İkramiye/75)'
                : '';
    detectedSummary.push(`Saat Ücreti: ${explicitHourly.toFixed(2)} TL${sourceSuffix}`);
  }
  if (inferredMonthlyGross) {
    detectedSummary.push(
      `Normal Brüt: ${inferredMonthlyGross.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL`,
    );
  }
  if (latest.netPaid) {
    const netLabel =
      latest.netPaidSource === 'avans_dahil' ? 'Avans Dahil Net Ödenen' : 'Net Ödenen';
    detectedSummary.push(
      `${netLabel}: ${latest.netPaid.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL`,
    );
  }
  if (latest.normalHours) detectedSummary.push(`Çalışma Saati: ${latest.normalHours} saat`);
  if (latest.workDays) detectedSummary.push(`Çalışma Günü: ${latest.workDays}`);

  return {
    payslips: validSlips,
    scenarios: sorted,
    bestScenario: best,
    draft: {
      salaryType: chosenSalaryType,
      salaryAmount: chosenSalaryAmount,
      monthBasis: chosenBasis,
      workHours: resolvedWorkHours,
      payslipWorkDays: safeWorkDays,
      bonusHours: bonusIsMonthlyFixed ? estimatedBonusHours : bestObservedBonusHours,
      unionHours: bestObservedUnionHours,
      carriedTaxBase,
      autoCarry: latestCum === null ? baseSettings.autoCarry : false,
      childCount,
      extraItems,
      periodMonth: latest.periodMonth,
      periodYear: latest.periodYear,
    },
    basisCertainty: factConfirmedBasis ? 'confirmed' : 'ambiguous_30day',
    showThirtyDayWarning: singleIsThirtyOrUnknown,
    detectedSummary,
    comparisonNote,
  };
}
