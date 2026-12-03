import { boolean, integer, jsonb, numeric, pgTable, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";
import { accounts } from "./accounts";
import { users } from "./users";
import type { ProjectKanbanColumn } from "../../types";

export const tags = pgTable("tags", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").references(() => accounts.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 100 }).notNull(),
  color: varchar("color", { length: 50 }),
  firebaseId: varchar("firebase_id", { length: 128 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type TagSelect = typeof tags.$inferSelect;
export type TagInsert = typeof tags.$inferInsert;

export const projectKanbanSettings = pgTable("project_kanban_settings", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").references(() => accounts.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  columns: jsonb("columns").$type<ProjectKanbanColumn[]>().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type ProjectKanbanSettingsSelect = typeof projectKanbanSettings.$inferSelect;
export type ProjectKanbanSettingsInsert = typeof projectKanbanSettings.$inferInsert;

export const documentValidations = pgTable("document_validations", {
  code: varchar("code", { length: 64 }).primaryKey(),
  documentId: varchar("document_id", { length: 128 }).notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  templateName: varchar("template_name", { length: 255 }),
  issuedAt: varchar("issued_at", { length: 40 }).notNull(),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  issuerName: varchar("issuer_name", { length: 255 }),
  status: varchar("status", { length: 20 }).default("VALID").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type DocumentValidationSelect = typeof documentValidations.$inferSelect;
export type DocumentValidationInsert = typeof documentValidations.$inferInsert;

export const plans = pgTable("plans", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 255 }).notNull(),
  basePrice: numeric("base_price", { precision: 12, scale: 2 }).default("0").notNull(),
  type: varchar("type", { length: 30 }).default("PERSONAL").notNull(),
  abacateProductId: varchar("abacate_product_id", { length: 128 }),
  isPublic: boolean("is_public").default(true).notNull(),
  assignedTo: varchar("assigned_to", { length: 255 }),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type PlanSelect = typeof plans.$inferSelect;
export type PlanInsert = typeof plans.$inferInsert;

export const subscriptions = pgTable("subscriptions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userEmail: varchar("user_email", { length: 255 }).notNull().unique(),
  status: varchar("status", { length: 30 }).default("inactive").notNull(),
  paymentMethod: varchar("payment_method", { length: 30 }),
  items: jsonb("items").$type<unknown[]>(),
  totalAmount: numeric("total_amount", { precision: 12, scale: 2 }),
  abacateCustomerId: varchar("abacate_customer_id", { length: 128 }),
  abacateSubscriptionId: varchar("abacate_subscription_id", { length: 128 }),
  pendingPix: jsonb("pending_pix").$type<Record<string, unknown> | null>(),
  currentPeriodStart: timestamp("current_period_start", { withTimezone: true }),
  currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
  canceledAt: timestamp("canceled_at", { withTimezone: true }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type SubscriptionSelect = typeof subscriptions.$inferSelect;
export type SubscriptionInsert = typeof subscriptions.$inferInsert;

export const billingHistory = pgTable("billing_history", {
  id: uuid("id").primaryKey().defaultRandom(),
  data: jsonb("data").$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type BillingHistorySelect = typeof billingHistory.$inferSelect;
export type BillingHistoryInsert = typeof billingHistory.$inferInsert;

export const processedWebhookEvents = pgTable("processed_webhook_events", {
  id: varchar("id", { length: 255 }).primaryKey(),
  processedAt: timestamp("processed_at").defaultNow().notNull(),
});

export type ProcessedWebhookEventSelect = typeof processedWebhookEvents.$inferSelect;

export const reports = pgTable("reports", {
  id: uuid("id").primaryKey().defaultRandom(),
  type: varchar("type", { length: 30 }).default("bug").notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  description: varchar("description", { length: 4000 }),
  severity: varchar("severity", { length: 20 }),
  screenshot: varchar("screenshot", { length: 200000 }),
  module: varchar("module", { length: 100 }),
  reporterId: uuid("reporter_id").references(() => users.id, { onDelete: "set null" }),
  reporterEmail: varchar("reporter_email", { length: 255 }),
  reporterName: varchar("reporter_name", { length: 255 }),
  status: varchar("status", { length: 30 }).default("open").notNull(),
  adminNotes: varchar("admin_notes", { length: 4000 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type ReportSelect = typeof reports.$inferSelect;
export type ReportInsert = typeof reports.$inferInsert;

export const aiActionNonces = pgTable("ai_action_nonces", {
  id: varchar("id", { length: 128 }).primaryKey(),
  uid: uuid("uid").references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type AiActionNonceSelect = typeof aiActionNonces.$inferSelect;

export const transactionAttachments = pgTable("transaction_attachments", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").references(() => accounts.id, { onDelete: "cascade" }),
  transactionRef: varchar("transaction_ref", { length: 128 }).notNull(),
  filename: varchar("filename", { length: 255 }).notNull(),
  path: varchar("path", { length: 500 }).notNull(),
  mimeType: varchar("mime_type", { length: 100 }).notNull(),
  size: integer("size").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type TransactionAttachmentSelect = typeof transactionAttachments.$inferSelect;
export type TransactionAttachmentInsert = typeof transactionAttachments.$inferInsert;

export const financialServices = pgTable("financial_services", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").references(() => accounts.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 255 }).notNull(),
  value: numeric("value", { precision: 12, scale: 2 }).default("0").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type FinancialServiceSelect = typeof financialServices.$inferSelect;
export type FinancialServiceInsert = typeof financialServices.$inferInsert;

export const partners = pgTable("partners", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").references(() => accounts.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 255 }).notNull(),
  commissionType: varchar("commission_type", { length: 20 }).default("percent").notNull(),
  commissionValue: numeric("commission_value", { precision: 12, scale: 2 }).default("0").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type PartnerSelect = typeof partners.$inferSelect;
export type PartnerInsert = typeof partners.$inferInsert;

export const commissions = pgTable(
  "commissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id").references(() => accounts.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    partnerId: uuid("partner_id").references(() => partners.id, { onDelete: "set null" }),
    serviceId: uuid("service_id").references(() => financialServices.id, { onDelete: "set null" }),
    transactionRef: varchar("transaction_ref", { length: 128 }),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    status: varchar("status", { length: 20 }).default("GENERATED").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    // One commission per paid transaction, even under concurrent requests.
    uniqueIndex("commissions_transaction_ref_idx").on(table.transactionRef),
  ],
);

export type CommissionSelect = typeof commissions.$inferSelect;
export type CommissionInsert = typeof commissions.$inferInsert;
