import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  resolveAccountId: vi.fn(),
  listResource: vi.fn(),
  createResource: vi.fn(),
  updateResource: vi.fn(),
  deleteResource: vi.fn(),
  closeMonth: vi.fn(),
  reopenMonth: vi.fn(),
  moveTransaction: vi.fn(),
}));

vi.mock("./finance-repo.server", () => mocks);
vi.mock("~/db/index.server", () => ({ db: {} }));

import { executeFinanceProposal } from "./finance-agent.server";

const personal = {
  uid: "uid-1",
  scope: { type: "PERSONAL" as const, userId: "uid-1" },
  context: "PERSONAL" as const,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.resolveAccountId.mockResolvedValue("acc-1");
  mocks.listResource.mockResolvedValue([]);
  let sequence = 0;
  mocks.createResource.mockImplementation(async (resource: string, _accountId: string, _userId: string, input: Record<string, unknown>) => {
    sequence += 1;
    return { id: `${resource}-${sequence}`, ...input };
  });
});

describe("finance agent proposal execution", () => {
  it("creates a category with the default section when the model omits section", async () => {
    await executeFinanceProposal({ action: "create_category", arguments: { name: "Alimentação" } }, personal);

    expect(mocks.createResource).toHaveBeenCalledTimes(1);
    expect(mocks.createResource).toHaveBeenCalledWith(
      "categories",
      "acc-1",
      "uid-1",
      expect.objectContaining({ name: "Alimentação", section: "DESPESAS" }),
    );
  });

  it("creates a missing category and links it to the new transaction", async () => {
    await executeFinanceProposal(
      {
        action: "create_transaction",
        arguments: {
          title: "Alimentação",
          amount: 35,
          date: "2026-12-01",
          type: "EXPENSE",
          status: "PENDING",
          category: "Alimentação",
        },
      },
      personal,
    );

    expect(mocks.createResource).toHaveBeenNthCalledWith(
      1,
      "categories",
      "acc-1",
      "uid-1",
      expect.objectContaining({ name: "Alimentação", section: "DESPESAS" }),
    );
    expect(mocks.createResource).toHaveBeenNthCalledWith(
      2,
      "transactions",
      "acc-1",
      "uid-1",
      expect.objectContaining({
        title: "Alimentação",
        amount: 35,
        date: "2026-12-01",
        type: "EXPENSE",
        status: "PENDING",
        categoryId: "categories-1",
      }),
    );
  });

  it("reuses an existing category ignoring case and accents", async () => {
    mocks.listResource.mockResolvedValue([{ id: "cat-existing", name: "alimentacao", order: 2 }]);

    await executeFinanceProposal(
      {
        action: "create_transaction",
        arguments: {
          title: "Almoço",
          amount: 20,
          date: "2026-12-01",
          type: "EXPENSE",
          status: "PENDING",
          categoryName: "Alimentação",
        },
      },
      personal,
    );

    expect(mocks.createResource).toHaveBeenCalledTimes(1);
    expect(mocks.createResource).toHaveBeenCalledWith(
      "transactions",
      "acc-1",
      "uid-1",
      expect.objectContaining({ categoryId: "cat-existing" }),
    );
  });

  it("rejects an invalid category section with a user-facing error", async () => {
    await expect(
      executeFinanceProposal({ action: "create_category", arguments: { name: "Alimentação", section: "INVALIDA" } }, personal),
    ).rejects.toThrow(/Seção inválida/);
  });
});
