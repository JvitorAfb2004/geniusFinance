import { addDays, addMonths, format, parseISO } from "date-fns";

/** Dates for an installment purchase: one occurrence per month starting at `baseYmd`. */
export function installmentDates(baseYmd: string, count: number): string[] {
  const base = parseISO(baseYmd);
  return Array.from({ length: Math.max(count, 1) }, (_, index) =>
    format(addMonths(base, index), "yyyy-MM-dd"),
  );
}

/** Dates for a fixed monthly expense; defaults to 24 months and respects `endDate`. */
export function fixedDates(baseYmd: string, endDate?: string | null): string[] {
  const base = parseISO(baseYmd);
  const endTime = endDate ? new Date(endDate).getTime() : NaN;
  const months = endDate && !Number.isNaN(endTime)
    ? Math.min(Math.max(1, Math.ceil((endTime - base.getTime()) / (1000 * 60 * 60 * 24 * 30.4375)) + 1), 120)
    : 24;

  const dates: string[] = [];
  for (let index = 0; index < months; index++) {
    const date = addMonths(base, index);
    if (endDate && date > new Date(endDate)) break;
    dates.push(format(date, "yyyy-MM-dd"));
  }
  return dates;
}

/** Only the first occurrence keeps the informed status; future ones are always pending. */
export function statusForOccurrence<T extends string>(index: number, status: T): T | "PENDING" {
  return index === 0 ? status : "PENDING";
}

/** Shifts a YYYY-MM-DD date by a number of days, used when "apply to future" changes the date. */
export function shiftDate(ymd: string, deltaDays: number): string {
  return format(addDays(parseISO(ymd), deltaDays), "yyyy-MM-dd");
}

export function daysBetween(fromYmd: string, toYmd: string): number {
  return Math.round((parseISO(toYmd).getTime() - parseISO(fromYmd).getTime()) / 86_400_000);
}
