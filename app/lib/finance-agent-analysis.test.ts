import { describe, expect, it } from "vitest";
import {
  groupByCategory,
  periodBounds,
  summarizeTransactions,
  txEffectiveStatus,
  txPaidAmount,
} from "./finance-agent-analysis";

describe("finance agent analysis helpers", () => {
  it("derives effective status and paid amount from partial payments", () => {
    const partial = { amount: 100, status: "PENDING", payments: [{ amount: 40, date: "2026-12-10" }] };
    expect(txPaidAmount(partial)).toBe(40);
    expect(txEffectiveStatus(partial)).toBe("PARTIAL");
    expect(txEffectiveStatus({ amount: 100, status: "PENDING", payments: [{ amount: 100 }] })).toBe("PAID");
    expect(txEffectiveStatus({ amount: 100, status: "PAID" })).toBe("PAID");
    expect(txEffectiveStatus({ amount: 100, status: "PENDING" })).toBe("PENDING");
  });

  it("summarizes paid, received and outstanding amounts separately", () => {
    const summary = summarizeTransactions([
      { type: "INCOME", amount: 1000, status: "PENDING", payments: [{ amount: 400 }] },
      { type: "EXPENSE", amount: 300, status: "PAID" },
      { type: "EXPENSE", amount: 100, status: "PENDING", payments: [{ amount: 25 }] },
      { type: "EXPENSE", amount: 50, status: "PENDING" },
    ]);
    expect(summary).toMatchObject({
      income: 1000,
      expense: 450,
      balance: 550,
      received: 400,
      paid: 325,
      outstandingIncome: 600,
      outstandingExpense: 125,
      pendingCount: 3,
    });
  });

  it("groups expenses by category with share", () => {
    const groups = groupByCategory([
      { type: "EXPENSE", amount: 300, categoryName: "Mercado" },
      { type: "EXPENSE", amount: 100, categoryName: "Lazer" },
      { type: "INCOME", amount: 900, categoryName: "Salário" },
    ], "EXPENSE");
    expect(groups).toEqual([
      { category: "Mercado", total: 300, count: 1, share: 75 },
      { category: "Lazer", total: 100, count: 1, share: 25 },
    ]);
  });

  it("computes the previous period with the same length", () => {
    expect(periodBounds("2026-12-01", "2026-12-31")).toEqual({
      previousStartDate: "2026-11-01",
      previousEndDate: "2026-11-30",
    });
  });
});
