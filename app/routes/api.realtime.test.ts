import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FinanceChange } from "~/lib/realtime";

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  resolveAccountId: vi.fn(),
  subscribeFinanceChanges: vi.fn(),
}));

vi.mock("~/lib/api-helpers.server", () => ({ requireAuth: mocks.requireAuth }));
vi.mock("~/services/finance-repo.server", () => ({
  resolveAccountId: mocks.resolveAccountId,
  scopeFromInput: (scopeType: string | null, accountId: string | null) =>
    scopeType === "ACCOUNT" ? { scopeType: "ACCOUNT", accountId: accountId ?? undefined } : { scopeType: "PERSONAL" },
}));
vi.mock("~/services/realtime.server", () => ({ subscribeFinanceChanges: mocks.subscribeFinanceChanges }));

import { loader } from "./api.realtime";

describe("GET /api/realtime", () => {
  let listener: ((change: FinanceChange) => void) | undefined;
  let unsubscribe: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    listener = undefined;
    unsubscribe = vi.fn();
    mocks.requireAuth.mockResolvedValue({ uid: "uid-1", email: "a@b.com", displayName: "A", role: null });
    mocks.resolveAccountId.mockResolvedValue("acc-1");
    mocks.subscribeFinanceChanges.mockImplementation((fn: (change: FinanceChange) => void) => {
      listener = fn;
      return unsubscribe;
    });
  });

  it("streams only changes from the authorized active account and cleans up", async () => {
    const response = await loader({
      request: new Request("https://app.test/api/realtime?scopeType=PERSONAL"),
      params: {},
      context: {} as never,
    } as never);

    expect(response.headers.get("Content-Type")).toContain("text/event-stream");
    expect(response.headers.get("X-Accel-Buffering")).toBe("no");
    expect(mocks.resolveAccountId).toHaveBeenCalledWith("uid-1", { scopeType: "PERSONAL" });

    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    const ready = await reader.read();
    expect(decoder.decode(ready.value)).toContain('event: ready');

    listener?.({ accountId: "acc-other", table: "transactions", op: "UPDATE" });
    listener?.({ accountId: "acc-1", table: "transactions", op: "UPDATE" });
    const change = await reader.read();
    expect(decoder.decode(change.value)).toBe(
      'event: change\ndata: {"accountId":"acc-1","table":"transactions","op":"UPDATE"}\n\n',
    );

    await reader.cancel();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("rejects non-GET methods", async () => {
    const response = await loader({
      request: new Request("https://app.test/api/realtime", { method: "POST" }),
      params: {},
      context: {} as never,
    } as never);
    expect(response.status).toBe(405);
    expect(mocks.requireAuth).not.toHaveBeenCalled();
  });
});
