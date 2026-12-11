import type { AppLanguage } from './types';

const BN_MONTHS = [
  'জানুয়ারি',
  'ফেব্রুয়ারি',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টেম্বর',
  'অক্টোবর',
  'নভেম্বর',
  'ডিসেম্বর',
];

const EN_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/**
 * Formats integer poisha as Western-digit BDT with ৳ prefix.
 * Example: 1250000 -> "৳12,500"
 */
export function formatTaka(paisa: number): string {
  const safe = Math.trunc(paisa);
  const sign = safe < 0 ? '-' : '';
  const absPaisa = Math.abs(safe);
  const wholeTaka = Math.floor(absPaisa / 100);
  const remPaisa = absPaisa % 100;

  const formattedWhole = new Intl.NumberFormat('en-US').format(wholeTaka);
  if (remPaisa === 0) {
    return `${sign}৳${formattedWhole}`;
  }
  return `${sign}৳${formattedWhole}.${String(remPaisa).padStart(2, '0')}`;
}

/**
 * Parses a Taka string (e.g. "8500" or "8,500") into integer poisha.
 * Never uses floating-point math for final storage.
 */
export function parseTakaInputToPaisa(raw: string): number | null {
  const cleaned = raw.replace(/[,৳\s]/g, '').trim();
  if (!cleaned || !/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    return null;
  }
  const [wholeStr, fracStr = ''] = cleaned.split('.');
  const whole = Number.parseInt(wholeStr, 10);
  const fracPaisa = Number.parseInt(fracStr.padEnd(2, '0'), 10);
  if (!Number.isSafeInteger(whole) || !Number.isSafeInteger(fracPaisa)) {
    return null;
  }
  return whole * 100 + fracPaisa;
}

/**
 * Formats YYYY-MM-DD into "15 ডিসেম্বর 2026" (Western digits).
 */
export function formatDateBn(isoDate: string, lang: AppLanguage = 'bn'): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return isoDate;
  }
  const [yStr, mStr, dStr] = isoDate.split('-');
  const monthIdx = Number.parseInt(mStr, 10) - 1;
  const dayNum = Number.parseInt(dStr, 10);
  const months = lang === 'bn' ? BN_MONTHS : EN_MONTHS;
  const monthName = months[monthIdx] ?? mStr;
  return `${dayNum} ${monthName} ${yStr}`;
}

/**
 * Formats YYYY-MM or YYYY-MM-DD into "নভেম্বর 2026".
 */
export function formatMonthPeriod(period: string, lang: AppLanguage = 'bn'): string {
  const parts = period.split('-');
  if (parts.length < 2) return period;
  const monthIdx = Number.parseInt(parts[1], 10) - 1;
  const months = lang === 'bn' ? BN_MONTHS : EN_MONTHS;
  return `${months[monthIdx] ?? parts[1]} ${parts[0]}`;
}

/**
 * Formats due day: "প্রতি মাসের 5 তারিখ"
 */
export function formatDueDay(day: number, lang: AppLanguage = 'bn'): string {
  if (lang === 'en') {
    return `Day ${day} of every month`;
  }
  return `প্রতি মাসের ${day} তারিখ`;
}

/**
 * Returns today's YYYY-MM-DD in Asia/Dhaka.
 */
export function todayIsoDhaka(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function currentYearMonthDhaka(now: Date = new Date()): string {
  return todayIsoDhaka(now).slice(0, 7);
}
