/**
 * Deterministic integer-paise money utilities.
 * Never use binary floating point for money totals (1 INR = 100 paise).
 */

export const PAISE_PER_RUPEE = 100;

export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * PAISE_PER_RUPEE);
}

export function paiseToRupees(paise: number): number {
  return paise / PAISE_PER_RUPEE;
}

export function roundPercent(value: number, decimals = 1): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

/**
 * Exact ratio computation using BigInt scaling to avoid floating-point drift
 * on large paise balances, rounded to 1 decimal place for display.
 */
export function computeUtilizationPct(
  balancePaise: number,
  limitPaise: number | null | undefined,
  decimals = 1
): number | null {
  if (limitPaise === null || limitPaise === undefined || limitPaise <= 0) {
    return null;
  }
  const scale = 10 ** decimals;
  // percentage * scale = (balance * 100 * scale) / limit
  const numerator = BigInt(balancePaise) * BigInt(100 * scale);
  const denominator = BigInt(limitPaise);
  const quotient = numerator / denominator;
  const remainder = numerator % denominator;
  // Round half up
  const rounded = remainder * 2n >= denominator ? quotient + 1n : quotient;
  return Number(rounded) / scale;
}

export function sumPaise(values: ReadonlyArray<number | null | undefined>): number {
  let total = 0n;
  for (const v of values) {
    if (typeof v === "number" && Number.isFinite(v)) {
      total += BigInt(Math.round(v));
    }
  }
  return Number(total);
}

/**
 * Simplified illustrative monthly interest reduction estimate:
 * allocatedPrincipalPaise * (aprPercent / 100) / 12
 * Returns integer paise rounded to nearest paisa.
 */
export function estimateMonthlyInterestReductionPaise(
  allocatedPaise: number,
  aprPercent: number | null | undefined
): number | null {
  if (aprPercent === null || aprPercent === undefined || !Number.isFinite(aprPercent)) {
    return null;
  }
  if (allocatedPaise <= 0 || aprPercent <= 0) {
    return 0;
  }
  // Use integer basis points (apr * 1000) for stable math
  const aprMilliPct = BigInt(Math.round(aprPercent * 1000));
  const numerator = BigInt(allocatedPaise) * aprMilliPct;
  const denominator = 1000n * 100n * 12n; // 1_200_000
  const quotient = numerator / denominator;
  const remainder = numerator % denominator;
  const rounded = remainder * 2n >= denominator ? quotient + 1n : quotient;
  return Number(rounded);
}

export function formatINRFromPaise(paise: number): string {
  const isNegative = paise < 0;
  const abs = Math.abs(paise);
  const rupees = abs / PAISE_PER_RUPEE;
  const formatted = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: abs % 100 === 0 ? 0 : 2,
  }).format(rupees);
  return isNegative ? `-${formatted}` : formatted;
}

export function monthsBetweenDates(startIso: string, endIso: string): number {
  const start = new Date(startIso);
  const end = new Date(endIso);
  const diffMs = end.getTime() - start.getTime();
  if (diffMs <= 0 || Number.isNaN(diffMs)) return 0;
  const avgDaysPerMonth = 30.4375;
  return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24 * avgDaysPerMonth)));
}

export function calendarDaysBetween(startIso: string, endIso: string): number {
  const start = new Date(startIso);
  const end = new Date(endIso);
  const startUtc = Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate());
  const endUtc = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate());
  return Math.floor((endUtc - startUtc) / (1000 * 60 * 60 * 24));
}
