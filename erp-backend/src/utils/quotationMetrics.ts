export const LOST_QUOTATION_REASONS = [
  'Rate High',
  'Design Not Available',
  'Customer Postponed',
  'Bought Elsewhere',
  'Other',
] as const;

export type LostQuotationReason = (typeof LOST_QUOTATION_REASONS)[number];

const round1 = (n: number) => Math.round((Number(n) || 0) * 10) / 10;
const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

export function gcd(a: number, b: number): number {
  let x = Math.abs(Math.trunc(a));
  let y = Math.abs(Math.trunc(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

/**
 * Computes mathematically simplified ratio string (e.g. 20, 50 => "2:5").
 */
export function simplifyRatio(convertedCount: number, totalCount: number): string {
  const c = Math.max(0, Math.trunc(convertedCount));
  const t = Math.max(0, Math.trunc(totalCount));
  if (t === 0) return '0:0';
  if (c === 0) return `0:${t}`;
  const divisor = gcd(c, t);
  return `${c / divisor}:${t / divisor}`;
}

export function isConvertedStatus(status?: string): boolean {
  return status === 'Converted' || status === 'Invoiced';
}

export function isLostStatus(status?: string): boolean {
  return status === 'Rejected' || status === 'Cancelled' || status === 'Lost';
}

export interface QuotationStatItem {
  status?: string;
  grandTotal?: number;
  quotationDate?: Date | string;
  convertedAt?: Date | string;
  updatedAt?: Date | string;
}

export function computeConversionMetrics(items: QuotationStatItem[]) {
  let totalCount = 0;
  let totalValue = 0;
  let convertedCount = 0;
  let convertedValue = 0;
  let pendingCount = 0;
  let pendingValue = 0;
  let lostCount = 0;
  let lostValue = 0;
  let closingDaysSum = 0;
  let closingDaysCount = 0;

  for (const q of items) {
    const val = Number(q.grandTotal || 0);
    totalCount++;
    totalValue += val;

    if (isConvertedStatus(q.status)) {
      convertedCount++;
      convertedValue += val;
      if (q.quotationDate && (q.convertedAt || q.updatedAt)) {
        const start = new Date(q.quotationDate).getTime();
        const end = new Date(q.convertedAt || q.updatedAt!).getTime();
        if (!isNaN(start) && !isNaN(end) && end >= start) {
          closingDaysSum += (end - start) / 86_400_000;
          closingDaysCount++;
        }
      }
    } else if (isLostStatus(q.status)) {
      lostCount++;
      lostValue += val;
    } else {
      pendingCount++;
      pendingValue += val;
    }
  }

  return {
    totalCount,
    totalValue: round2(totalValue),
    convertedCount,
    convertedValue: round2(convertedValue),
    pendingCount,
    pendingValue: round2(pendingValue),
    lostCount,
    lostValue: round2(lostValue),
    ratio: simplifyRatio(convertedCount, totalCount),
    countConversionPct: totalCount > 0 ? round2((convertedCount / totalCount) * 100) : 0,
    valueConversionPct: totalValue > 0 ? round2((convertedValue / totalValue) * 100) : 0,
    avgClosingDays: closingDaysCount > 0 ? round1(closingDaysSum / closingDaysCount) : 0,
  };
}
