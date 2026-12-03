import { sql } from "drizzle-orm";
import { jsonb, pgTable, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";
import { users } from "./users";

export const accounts = pgTable(
  "accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: varchar("name", { length: 255 }).notNull(),
    type: varchar("type", { length: 20 }).notNull(), // 'PERSONAL' | 'BUSINESS'
    ownerId: uuid("owner_id").references(() => users.id, { onDelete: "cascade" }),
    status: varchar("status", { length: 20 }).default("ACTIVE").notNull(), // 'ACTIVE' | 'ARCHIVED'
    settings: jsonb("settings").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    // One personal account per user, enforced even under concurrent bootstrap calls.
    uniqueIndex("accounts_personal_owner_idx")
      .on(table.ownerId)
      .where(sql`${table.type} = 'PERSONAL'`),
  ],
);

export type AccountSelect = typeof accounts.$inferSelect;
export type AccountInsert = typeof accounts.$inferInsert;

export const accountMembers = pgTable(
  "account_members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: varchar("role", { length: 50 }).notNull(), // 'admin' | 'member' | 'viewer'
    permissions: jsonb("permissions"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("account_members_account_user_idx").on(table.accountId, table.userId),
  ],
);

export type AccountMemberSelect = typeof accountMembers.$inferSelect;
export type AccountMemberInsert = typeof accountMembers.$inferInsert;

export const accountInvites = pgTable("account_invites", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id")
    .notNull()
    .references(() => accounts.id, { onDelete: "cascade" }),
  email: varchar("email", { length: 255 }).notNull(),
  role: varchar("role", { length: 50 }).notNull(),
  token: varchar("token", { length: 255 }).unique(),
  status: varchar("status", { length: 20 }).default("pending").notNull(),
  expiresAt: timestamp("expires_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type AccountInviteSelect = typeof accountInvites.$inferSelect;
export type AccountInviteInsert = typeof accountInvites.$inferInsert;
