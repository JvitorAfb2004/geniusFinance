import { describe, expect, it } from "vitest";
import { daysBetween, fixedDates, installmentDates, shiftDate, statusForOccurrence } from "./recurrenceSchedule";

describe("recurrenceSchedule", () => {
  it("spaces installments one month apart", () => {
    expect(installmentDates("2026-01-15", 3)).toEqual(["2026-01-15", "2026-02-15", "2026-03-15"]);
  });

  it("stops fixed occurrences after endDate", () => {
    expect(fixedDates("2026-01-10", "2026-03-31")).toEqual(["2026-01-10", "2026-02-10", "2026-03-10"]);
  });

  it("defaults fixed expenses to 24 months", () => {
    expect(fixedDates("2026-05-01")).toHaveLength(24);
  });

  it("marks only the first occurrence with the informed status", () => {
    expect(statusForOccurrence(0, "PAID")).toBe("PAID");
    expect(statusForOccurrence(1, "PAID")).toBe("PENDING");
  });

  it("shifts recurrence dates by the edited delta", () => {
    expect(daysBetween("2026-01-10", "2026-01-15")).toBe(5);
    expect(shiftDate("2026-02-10", 5)).toBe("2026-02-15");
    expect(shiftDate("2026-03-10", -2)).toBe("2026-03-08");
  });
});
