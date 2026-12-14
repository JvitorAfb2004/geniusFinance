export type AgentTransaction = {
  id?: string;
  title?: string;
  date?: string;
  amount?: number | string;
  type?: string;
  status?: string;
  context?: string;
  categoryId?: string | null;
  categoryName?: string;
  isFixed?: boolean;
  groupId?: string | null;
  installmentInfo?: string | null;
  payments?: Array<{ amount?: number | string; date?: string }> | null;
};

export function txAmount(tx: AgentTransaction): number {
  return Number(tx.amount || 0);
}

export function txPaidAmount(tx: AgentTransaction): number {
  const payments = Array.isArray(tx.payments) ? tx.payments : [];
  if (payments.length > 0) {
    return payments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
  }
  return tx.status === "PAID" ? txAmount(tx) : 0;
}

export function txEffectiveStatus(tx: AgentTransaction): "PAID" | "PARTIAL" | "PENDING" {
  const amount = txAmount(tx);
  const payments = Array.isArray(tx.payments) ? tx.payments : [];
  if (payments.length > 0) {
    const paid = payments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
    if (amount > 0 && paid >= amount) return "PAID";
    if (paid > 0) return "PARTIAL";
    return "PENDING";
  }
  return tx.status === "PAID" ? "PAID" : "PENDING";
}

export function summarizeTransactions(transactions: AgentTransaction[]) {
  let income = 0;
  let expense = 0;
  let received = 0;
  let paid = 0;
  let outstandingIncome = 0;
  let outstandingExpense = 0;
  let pendingCount = 0;

  for (const tx of transactions) {
    const amount = txAmount(tx);
    const settled = Math.min(txPaidAmount(tx), amount);
    const remaining = Math.max(0, amount - settled);
    if (remaining > 0.004) pendingCount += 1;
    if (tx.type === "INCOME") {
      income += amount;
      received += settled;
      outstandingIncome += remaining;
    } else {
      expense += amount;
      paid += settled;
      outstandingExpense += remaining;
    }
  }

  const round = (value: number) => Math.round(value * 100) / 100;
  return {
    count: transactions.length,
    income: round(income),
    expense: round(expense),
    balance: round(income - expense),
    margin: income > 0 ? round(((income - expense) / income) * 100) : 0,
    received: round(received),
    paid: round(paid),
    outstandingIncome: round(outstandingIncome),
    outstandingExpense: round(outstandingExpense),
    pendingCount,
  };
}

export function groupByCategory(transactions: AgentTransaction[], kind: "EXPENSE" | "INCOME") {
  const groups = new Map<string, { category: string; total: number; count: number }>();
  for (const tx of transactions) {
    const isIncome = tx.type === "INCOME";
    if (kind === "INCOME" ? !isIncome : isIncome) continue;
    const category = tx.categoryName || "Sem categoria";
    const current = groups.get(category) || { category, total: 0, count: 0 };
    current.total += txAmount(tx);
    current.count += 1;
    groups.set(category, current);
  }
  const total = [...groups.values()].reduce((sum, item) => sum + item.total, 0);
  return [...groups.values()]
    .map((item) => ({
      ...item,
      total: Math.round(item.total * 100) / 100,
      share: total > 0 ? Math.round((item.total / total) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.total - a.total);
}

export function periodBounds(startDate: string, endDate: string) {
  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  const isCalendarMonth =
    start.getUTCDate() === 1 &&
    start.getUTCFullYear() === end.getUTCFullYear() &&
    start.getUTCMonth() === end.getUTCMonth() &&
    new Date(end.getTime() + 24 * 60 * 60 * 1000).getUTCDate() === 1;
  if (isCalendarMonth) {
    const previousStart = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() - 1, 1));
    const previousEnd = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), 0));
    return {
      previousStartDate: previousStart.toISOString().slice(0, 10),
      previousEndDate: previousEnd.toISOString().slice(0, 10),
    };
  }
  const spanMs = Math.max(24 * 60 * 60 * 1000, end.getTime() - start.getTime() + 24 * 60 * 60 * 1000);
  const previousEnd = new Date(start.getTime() - 24 * 60 * 60 * 1000);
  const previousStart = new Date(previousEnd.getTime() - spanMs + 24 * 60 * 60 * 1000);
  return {
    previousStartDate: previousStart.toISOString().slice(0, 10),
    previousEndDate: previousEnd.toISOString().slice(0, 10),
  };
}
