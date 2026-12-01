import { integer, jsonb, numeric, pgTable, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { accounts } from "./accounts";
import { categories } from "./categories";
import { users } from "./users";

export const budgets = pgTable("budgets", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").references(() => accounts.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  context: varchar("context", { length: 20 }).default("PERSONAL").notNull(),
  year: integer("year").notNull(),
  month: integer("month").notNull(),
  categoryId: uuid("category_id").references(() => categories.id, { onDelete: "cascade" }),
  plannedAmount: numeric("planned_amount", { precision: 12, scale: 2 }).notNull(),
  firebaseId: varchar("firebase_id", { length: 128 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type BudgetSelect = typeof budgets.$inferSelect;
export type BudgetInsert = typeof budgets.$inferInsert;

export const spendingLimits = pgTable("spending_limits", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").references(() => accounts.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  context: varchar("context", { length: 20 }).default("PERSONAL").notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  limitAmount: numeric("limit_amount", { precision: 12, scale: 2 }).notNull(),
  categoryIds: jsonb("category_ids").$type<string[]>(),
  month: integer("month"),
  year: integer("year"),
  firebaseId: varchar("firebase_id", { length: 128 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type SpendingLimitSelect = typeof spendingLimits.$inferSelect;
export type SpendingLimitInsert = typeof spendingLimits.$inferInsert;

export const salesTargets = pgTable("sales_targets", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").references(() => accounts.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  context: varchar("context", { length: 20 }).default("BUSINESS").notNull(),
  year: integer("year").notNull(),
  month: integer("month").notNull(),
  channel: varchar("channel", { length: 100 }),
  seller: varchar("seller", { length: 100 }),
  targetAmount: numeric("target_amount", { precision: 12, scale: 2 }).notNull(),
  firebaseId: varchar("firebase_id", { length: 128 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type SalesTargetSelect = typeof salesTargets.$inferSelect;
export type SalesTargetInsert = typeof salesTargets.$inferInsert;

export const financialGoals = pgTable("financial_goals", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").references(() => accounts.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 255 }).notNull(),
  targetAmount: numeric("target_amount", { precision: 12, scale: 2 }).notNull(),
  currentAmount: numeric("current_amount", { precision: 12, scale: 2 }).default("0").notNull(),
  deadline: varchar("deadline", { length: 10 }).notNull(), // YYYY-MM-DD
  category: varchar("category", { length: 50 }).notNull(), // 'SAVINGS' | 'INVESTMENT' | 'DEBT_PAYOFF' | 'PURCHASE'
  color: varchar("color", { length: 50 }),
  firebaseId: varchar("firebase_id", { length: 128 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type FinancialGoalSelect = typeof financialGoals.$inferSelect;
export type FinancialGoalInsert = typeof financialGoals.$inferInsert;

export const monthlyClosings = pgTable("monthly_closings", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").references(() => accounts.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  context: varchar("context", { length: 20 }).default("BUSINESS").notNull(),
  year: integer("year").notNull(),
  month: integer("month").notNull(),
  status: varchar("status", { length: 20 }).notNull(), // 'OPEN' | 'CLOSED'
  totalIncome: numeric("total_income", { precision: 12, scale: 2 }).notNull(),
  totalExpense: numeric("total_expense", { precision: 12, scale: 2 }).notNull(),
  totalCreditCard: numeric("total_credit_card", { precision: 12, scale: 2 }).notNull(),
  balance: numeric("balance", { precision: 12, scale: 2 }).notNull(),
  openingBalance: numeric("opening_balance", { precision: 12, scale: 2 }).notNull(),
  closingBalance: numeric("closing_balance", { precision: 12, scale: 2 }).notNull(),
  notes: varchar("notes", { length: 1000 }),
  closedBy: varchar("closed_by", { length: 255 }),
  closedAt: timestamp("closed_at"),
  reopenedBy: varchar("reopened_by", { length: 255 }),
  reopenedAt: timestamp("reopened_at"),
  firebaseId: varchar("firebase_id", { length: 128 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type MonthlyClosingSelect = typeof monthlyClosings.$inferSelect;
export type MonthlyClosingInsert = typeof monthlyClosings.$inferInsert;
