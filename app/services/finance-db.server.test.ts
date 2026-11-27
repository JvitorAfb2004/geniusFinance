import { describe, expect, it, vi } from "vitest";
import {
  getUserAndAccounts,
  getTransactions,
  getCategories,
  getDashboardSummary,
  createTransactionDb,
  updateTransactionDb,
  deleteTransactionDb,
} from "./finance-db.server";
import { db } from "../db/index.server";

vi.mock("../db/index.server", () => ({
  db: {
    select: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
}));

describe("finance-db.server", () => {
  it("getUserAndAccounts returns null if user does not exist", async () => {
    const limitMock = vi.fn().mockResolvedValue([]);
    const whereMock = vi.fn().mockReturnValue({ limit: limitMock });
    const fromMock = vi.fn().mockReturnValue({ where: whereMock });
    vi.mocked(db.select).mockReturnValue({ from: fromMock } as unknown as ReturnType<typeof db.select>);

    const res = await getUserAndAccounts("user-1");
    expect(res).toEqual({ user: null, accounts: [] });
  });

  it("createTransactionDb inserts and returns new record", async () => {
    const mockTx = {
      id: "tx-1",
      accountId: "acc-1",
      userId: "user-1",
      title: "Salary",
      amount: "5000",
      date: "2026-03-01",
      type: "INCOME" as const,
      status: "PAID" as const,
      context: "PERSONAL",
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const returningMock = vi.fn().mockResolvedValue([mockTx]);
    const valuesMock = vi.fn().mockReturnValue({ returning: returningMock });
    vi.mocked(db.insert).mockReturnValue({ values: valuesMock } as unknown as ReturnType<typeof db.insert>);

    const res = await createTransactionDb({
      accountId: "acc-1",
      userId: "user-1",
      title: "Salary",
      amount: "5000",
      date: "2026-03-01",
      type: "INCOME",
      status: "PAID",
      context: "PERSONAL",
    });

    expect(res).toEqual(mockTx);
  });
});
