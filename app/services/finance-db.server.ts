import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "../db/index.server";
import { accounts, accountMembers, categories, transactions, users } from "../db/schema";
import type { AccountSelect, CategorySelect, TransactionInsert, TransactionSelect, UserSelect } from "../db/schema";
import type { Payment } from "../types";

export interface UserAccountInfo {
  account: AccountSelect;
  role: string;
}

export interface UserAndAccountsResult {
  user: UserSelect | null;
  accounts: UserAccountInfo[];
}

export interface DashboardSummary {
  income: number;
  expenses: number;
  balance: number;
  recentTransactions: TransactionSelect[];
}

/**
 * Fetches user record and associated accounts from accountMembers + accounts.
 */
export async function getUserAndAccounts(userId: string): Promise<UserAndAccountsResult> {
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!user) {
    return { user: null, accounts: [] };
  }

  const memberRecords = await db
    .select({
      account: accounts,
      role: accountMembers.role,
    })
    .from(accountMembers)
    .innerJoin(accounts, eq(accountMembers.accountId, accounts.id))
    .where(eq(accountMembers.userId, userId));

  const userAccounts: UserAccountInfo[] = memberRecords.map((r) => ({
    account: r.account,
    role: r.role,
  }));

  // Also include accounts owned by user if not already in member list
  const ownedAccounts = await db
    .select()
    .from(accounts)
    .where(eq(accounts.ownerId, userId));

  for (const owned of ownedAccounts) {
    if (!userAccounts.some((a) => a.account.id === owned.id)) {
      userAccounts.push({
        account: owned,
        role: "owner",
      });
    }
  }

  return {
    user,
    accounts: userAccounts,
  };
}

/**
 * Fetches transactions for the account ordered by date desc.
 */
export async function getTransactions(
  accountId: string,
  options?: { limit?: number; month?: string }
): Promise<TransactionSelect[]> {
  const conditions = [eq(transactions.accountId, accountId)];

  if (options?.month) {
    // month format YYYY-MM
    conditions.push(sql`${transactions.date} LIKE ${`${options.month}%`}`);
  }

  let query = db
    .select()
    .from(transactions)
    .where(and(...conditions))
    .orderBy(desc(transactions.date), desc(transactions.createdAt));

  if (options?.limit) {
    query = query.limit(options.limit) as typeof query;
  }

  return await query;
}

/**
 * Fetches categories for the account.
 */
export async function getCategories(accountId: string): Promise<CategorySelect[]> {
  return await db
    .select()
    .from(categories)
    .where(eq(categories.accountId, accountId))
    .orderBy(categories.order, categories.name);
}

/**
 * Computes income, expenses, balance, and recent transactions for an account.
 */
export async function getDashboardSummary(
  accountId: string,
  options?: { month?: string }
): Promise<DashboardSummary> {
  const conditions = [eq(transactions.accountId, accountId)];

  if (options?.month) {
    conditions.push(sql`${transactions.date} LIKE ${`${options.month}%`}`);
  }

  const allAccountTxs = await db
    .select()
    .from(transactions)
    .where(and(...conditions))
    .orderBy(desc(transactions.date), desc(transactions.createdAt));

  let income = 0;
  let expenses = 0;

  for (const tx of allAccountTxs) {
    if (tx.type === "CREDIT_CARD") continue;
    const amountNum = parseFloat(tx.amount) || 0;
    if (tx.type === "INCOME") {
      income += amountNum;
    } else if (tx.type === "EXPENSE") {
      expenses += amountNum;
    }
  }

  const balance = income - expenses;
  const recentTransactions = allAccountTxs.slice(0, 10);

  return {
    income,
    expenses,
    balance,
    recentTransactions,
  };
}

/**
 * Creates a transaction in PostgreSQL.
 */
export async function createTransactionDb(
  data: TransactionInsert
): Promise<TransactionSelect> {
  const [created] = await db
    .insert(transactions)
    .values(data)
    .returning();
  return created;
}

/**
 * Updates a transaction in PostgreSQL.
 */
export async function updateTransactionDb(
  id: string,
  accountId: string,
  data: Partial<Omit<TransactionInsert, "id">>
): Promise<TransactionSelect | null> {
  const [updated] = await db
    .update(transactions)
    .set({
      ...data,
      updatedAt: new Date(),
    })
    .where(and(eq(transactions.id, id), eq(transactions.accountId, accountId)))
    .returning();

  return updated || null;
}

/**
 * Deletes a transaction in PostgreSQL.
 */
export async function deleteTransactionDb(
  id: string,
  accountId: string
): Promise<boolean> {
  const result = await db
    .delete(transactions)
    .where(and(eq(transactions.id, id), eq(transactions.accountId, accountId)))
    .returning({ id: transactions.id });

  return result.length > 0;
}
