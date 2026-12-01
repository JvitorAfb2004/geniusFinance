import { boolean, index, jsonb, numeric, pgTable, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { accounts } from "./accounts";
import { categories } from "./categories";
import { users } from "./users";
import type { Payment } from "../../types";

export const transactions = pgTable(
  "transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id").references(() => accounts.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    categoryId: uuid("category_id").references(() => categories.id, { onDelete: "set null" }),
    title: varchar("title", { length: 255 }).notNull(),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    date: varchar("date", { length: 10 }).notNull(), // YYYY-MM-DD
    issueDate: varchar("issue_date", { length: 10 }),
    type: varchar("type", { length: 20 }).notNull(), // 'INCOME' | 'EXPENSE' | 'CREDIT_CARD'
    status: varchar("status", { length: 20 }).notNull(), // 'PENDING' | 'PAID'
    context: varchar("context", { length: 20 }).default("PERSONAL").notNull(),
    isFixed: boolean("is_fixed").default(false),
    groupId: varchar("group_id", { length: 128 }),
    installmentInfo: varchar("installment_info", { length: 50 }),
    endDate: varchar("end_date", { length: 10 }),
    supplierId: varchar("supplier_id", { length: 128 }),
    supplierName: varchar("supplier_name", { length: 255 }),
    serviceId: varchar("service_id", { length: 128 }),
    partnerId: varchar("partner_id", { length: 128 }),
    payments: jsonb("payments").$type<Payment[]>(),
    tagIds: jsonb("tag_ids").$type<string[]>(),
    firebaseId: varchar("firebase_id", { length: 128 }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("transactions_account_id_idx").on(table.accountId),
    index("transactions_user_id_idx").on(table.userId),
    index("transactions_date_idx").on(table.date),
  ]
);

export type TransactionSelect = typeof transactions.$inferSelect;
export type TransactionInsert = typeof transactions.$inferInsert;
