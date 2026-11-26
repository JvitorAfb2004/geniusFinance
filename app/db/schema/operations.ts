import { boolean, integer, jsonb, numeric, pgTable, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { accounts } from "./accounts";
import { users } from "./users";
import type { CustomFieldDef, CustomFieldValue, ServiceTypeStep, StepStatus, Subtask, TaskPriority } from "../../types";

export const leads = pgTable("leads", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").references(() => accounts.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  proposalDate: varchar("proposal_date", { length: 10 }), // YYYY-MM-DD
  clientName: varchar("client_name", { length: 255 }).notNull(),
  responsible: varchar("responsible", { length: 255 }),
  email: varchar("email", { length: 255 }),
  phone: varchar("phone", { length: 50 }),
  service: varchar("service", { length: 100 }),
  status: varchar("status", { length: 50 }),
  description: varchar("description", { length: 2000 }),
  source: varchar("source", { length: 100 }),
  link: varchar("link", { length: 500 }),
  additionalField: varchar("additional_field", { length: 500 }),
  firebaseId: varchar("firebase_id", { length: 128 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type LeadSelect = typeof leads.$inferSelect;
export type LeadInsert = typeof leads.$inferInsert;

export const leadOptions = pgTable("lead_options", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").references(() => accounts.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  field: varchar("field", { length: 50 }).notNull(), // 'status' | 'source' | 'service'
  value: varchar("value", { length: 100 }).notNull(),
  color: varchar("color", { length: 50 }),
  order: integer("order").default(0).notNull(),
  isDefault: boolean("is_default").default(false).notNull(),
  firebaseId: varchar("firebase_id", { length: 128 }),
});

export type LeadOptionSelect = typeof leadOptions.$inferSelect;
export type LeadOptionInsert = typeof leadOptions.$inferInsert;

export const serviceTypes = pgTable("service_types", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").references(() => accounts.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 255 }).notNull(),
  steps: jsonb("steps").$type<ServiceTypeStep[]>(),
  customFieldDefs: jsonb("custom_field_defs").$type<CustomFieldDef[]>(),
  firebaseId: varchar("firebase_id", { length: 128 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type ServiceTypeSelect = typeof serviceTypes.$inferSelect;
export type ServiceTypeInsert = typeof serviceTypes.$inferInsert;

export const projects = pgTable("projects", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").references(() => accounts.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  title: varchar("title", { length: 255 }).notNull(),
  serviceTypeId: uuid("service_type_id").references(() => serviceTypes.id, { onDelete: "set null" }),
  leadId: uuid("lead_id").references(() => leads.id, { onDelete: "set null" }),
  clientName: varchar("client_name", { length: 255 }).notNull(),
  description: varchar("description", { length: 2000 }),
  status: varchar("status", { length: 50 }).default("NOT_STARTED").notNull(),
  stepStatuses: jsonb("step_statuses").$type<StepStatus[]>(),
  customFieldValues: jsonb("custom_field_values").$type<CustomFieldValue[]>(),
  dueDate: varchar("due_date", { length: 10 }),
  price: numeric("price", { precision: 12, scale: 2 }),
  firebaseId: varchar("firebase_id", { length: 128 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type ProjectSelect = typeof projects.$inferSelect;
export type ProjectInsert = typeof projects.$inferInsert;

export const tasks = pgTable("tasks", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "cascade" }),
  title: varchar("title", { length: 255 }).notNull(),
  done: boolean("done").default(false).notNull(),
  dueDate: varchar("due_date", { length: 10 }),
  priority: varchar("priority", { length: 20 }).$type<TaskPriority>().default("MEDIUM").notNull(),
  assignee: varchar("assignee", { length: 255 }),
  description: varchar("description", { length: 2000 }),
  subtasks: jsonb("subtasks").$type<Subtask[]>(),
  order: integer("order").default(0).notNull(),
  firebaseId: varchar("firebase_id", { length: 128 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type TaskSelect = typeof tasks.$inferSelect;
export type TaskInsert = typeof tasks.$inferInsert;

export const suppliers = pgTable("suppliers", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").references(() => accounts.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 255 }).notNull(),
  contact: varchar("contact", { length: 255 }),
  document: varchar("document", { length: 50 }),
  firebaseId: varchar("firebase_id", { length: 128 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type SupplierSelect = typeof suppliers.$inferSelect;
export type SupplierInsert = typeof suppliers.$inferInsert;

export const docTemplates = pgTable("doc_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").references(() => accounts.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 255 }).notNull(),
  description: varchar("description", { length: 1000 }),
  body: varchar("body", { length: 100000 }).notNull(), // rich text HTML with {{tokens}}
  firebaseId: varchar("firebase_id", { length: 128 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type DocTemplateSelect = typeof docTemplates.$inferSelect;
export type DocTemplateInsert = typeof docTemplates.$inferInsert;

export const generatedDocuments = pgTable("generated_documents", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").references(() => accounts.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  templateId: uuid("template_id").references(() => docTemplates.id, { onDelete: "set null" }),
  templateName: varchar("template_name", { length: 255 }).notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  values: jsonb("values").$type<Record<string, string>>(),
  bodyHtml: varchar("body_html", { length: 100000 }).notNull(),
  notes: varchar("notes", { length: 2000 }),
  validationCode: varchar("validation_code", { length: 64 }),
  firebaseId: varchar("firebase_id", { length: 128 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type GeneratedDocumentSelect = typeof generatedDocuments.$inferSelect;
export type GeneratedDocumentInsert = typeof generatedDocuments.$inferInsert;
