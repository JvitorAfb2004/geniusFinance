export type FinanceChangeOp = "INSERT" | "UPDATE" | "DELETE";

export interface FinanceChange {
  accountId: string;
  table: string;
  op: FinanceChangeOp;
}

export const FINANCE_REALTIME_EVENT = "finance:realtime";

const VALID_OPS = new Set<FinanceChangeOp>(["INSERT", "UPDATE", "DELETE"]);

/** Parses a PostgreSQL NOTIFY payload for finance changes; rejects malformed payloads. */
export function parseFinanceChange(payload: string): FinanceChange | null {
  try {
    const parsed = JSON.parse(payload) as Partial<FinanceChange>;
    if (
      typeof parsed.accountId !== "string" || !parsed.accountId ||
      typeof parsed.table !== "string" || !parsed.table ||
      typeof parsed.op !== "string" || !VALID_OPS.has(parsed.op as FinanceChangeOp)
    ) {
      return null;
    }
    return { accountId: parsed.accountId, table: parsed.table, op: parsed.op as FinanceChangeOp };
  } catch {
    return null;
  }
}

/** Serializes a Server-Sent Event frame with JSON data. */
export function formatSseMessage(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data ?? {})}\n\n`;
}
