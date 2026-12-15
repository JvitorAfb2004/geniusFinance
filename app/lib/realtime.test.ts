import { describe, expect, it } from "vitest";
import { formatSseMessage, parseFinanceChange } from "./realtime";

describe("finance realtime payloads", () => {
  it("parses a valid finance change notification", () => {
    expect(parseFinanceChange('{"accountId":"acc-1","table":"transactions","op":"UPDATE"}'))
      .toEqual({ accountId: "acc-1", table: "transactions", op: "UPDATE" });
  });

  it("rejects malformed or incomplete notifications", () => {
    expect(parseFinanceChange("not-json")).toBeNull();
    expect(parseFinanceChange('{"accountId":"acc-1","table":"transactions"}')).toBeNull();
    expect(parseFinanceChange('{"accountId":"acc-1","table":"transactions","op":"DROP"}')).toBeNull();
    expect(parseFinanceChange('{"accountId":"","table":"transactions","op":"INSERT"}')).toBeNull();
  });

  it("formats a Server-Sent Event frame", () => {
    expect(formatSseMessage("change", { accountId: "acc-1", table: "transactions", op: "INSERT" }))
      .toBe('event: change\ndata: {"accountId":"acc-1","table":"transactions","op":"INSERT"}\n\n');
  });
});
