import { and, asc, desc, eq, getTableColumns, gte, isNull, sql } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { format, parseISO } from "date-fns";
import { db } from "../db/index.server";
import {
  accountInvites,
  accountMembers,
  accounts,
  budgets,
  categories,
  commissions,
  docTemplates,
  documentValidations,
  financialGoals,
  financialServices,
  generatedDocuments,
  leadOptions,
  leads,
  monthlyClosings,
  partners,
  projectKanbanSettings,
  projects,
  salesTargets,
  serviceTypes,
  spendingLimits,
  suppliers,
  tags,
  tasks,
  transactions,
  users,
} from "../db/schema";
import type { Account, AccountInvite, AccountMember, AccountRole, ActiveScope, ProjectKanbanColumn } from "../types";
import { DEFAULT_CATEGORIES } from "../lib/categories";
import { ALL_DEFAULT_LEAD_OPTIONS } from "../lib/leadDefaults";
import { normalizeProjectKanbanSettings } from "../lib/projectKanbanColumns";
import { daysBetween, fixedDates, installmentDates, shiftDate, statusForOccurrence } from "../lib/recurrenceSchedule";
import { PublicError } from "../lib/errors";
import { requireDate, requireEmail, requireOneOf, requirePositiveAmount, requireText } from "../lib/validation";

type Row = Record<string, unknown>;
type Columns = Record<string, PgColumn>;

export const FINANCE_RESOURCE_TABLES = {
  transactions,
  categories,
  budgets,
  "spending-limits": spendingLimits,
  "sales-targets": salesTargets,
  tags,
  suppliers,
  templates: docTemplates,
  documents: generatedDocuments,
  goals: financialGoals,
  leads,
  "lead-options": leadOptions,
  "service-types": serviceTypes,
  projects,
  "monthly-closings": monthlyClosings,
  "financial-services": financialServices,
  partners,
  commissions,
} as const;

export type FinanceResource = keyof typeof FINANCE_RESOURCE_TABLES;

export function isFinanceResource(value: string): value is FinanceResource {
  return value in FINANCE_RESOURCE_TABLES;
}

function columnsOf(table: PgTable): Columns {
  return getTableColumns(table) as Columns;
}

function serializeValue(column: PgColumn, value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (column.dataType === "date") {
    return value instanceof Date ? value.toISOString() : new Date(String(value)).toISOString();
  }
  if (column.dataType === "number") return Number(value);
  if (column.dataType === "boolean") return Boolean(value);
  if (column.columnType === "PgNumeric") return Number(value);
  return value;
}

export function serializeRow(table: PgTable, row: Row): Row {
  const out: Row = {};
  for (const [key, column] of Object.entries(columnsOf(table))) {
    out[key] = serializeValue(column, row[key]);
  }
  return out;
}

function toColumnInput(column: PgColumn, value: unknown): unknown {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (column.dataType === "date") {
    return value instanceof Date ? value : new Date(String(value));
  }
  if (column.dataType === "number") return Number(value);
  if (column.dataType === "boolean") return Boolean(value);
  if (column.columnType === "PgNumeric") return String(value);
  if (column.dataType === "json") return value;
  return typeof value === "string" ? value : String(value);
}

export function toDbPayload(table: PgTable, input: Row, skip: string[] = []): Row {
  const out: Row = {};
  for (const [key, column] of Object.entries(columnsOf(table))) {
    if (key === "id" || key === "createdAt" || skip.includes(key)) continue;
    if (!(key in input)) continue;
    // Empty <select> values arrive as "" but uuid columns reject them.
    if (input[key] === "" && key.endsWith("Id")) {
      out[key] = null;
      continue;
    }
    out[key] = toColumnInput(column, input[key]);
  }
  return out;
}

export interface ScopeInput {
  scopeType: "PERSONAL" | "ACCOUNT";
  accountId?: string;
}

/** Resolves the account that owns the requested scope, creating the personal account when missing. */
export async function resolveAccountId(userId: string, scope: ScopeInput): Promise<string> {
  if (scope.scopeType === "ACCOUNT") {
    const accountId = scope.accountId;
    if (!accountId) throw new Response(JSON.stringify({ error: "accountId obrigatório" }), { status: 400 });
    const [member] = await db
      .select({ id: accountMembers.id })
      .from(accountMembers)
      .where(and(eq(accountMembers.accountId, accountId), eq(accountMembers.userId, userId)))
      .limit(1);
    const [owned] = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(and(eq(accounts.id, accountId), eq(accounts.ownerId, userId)))
      .limit(1);
    if (!member && !owned) {
      throw new Response(JSON.stringify({ error: "sem acesso a esta conta" }), { status: 403 });
    }
    return accountId;
  }

  const [personal] = await db
    .select()
    .from(accounts)
    .where(and(eq(accounts.ownerId, userId), eq(accounts.type, "PERSONAL")))
    .limit(1);
  if (personal) return personal.id;

  const [created] = await db
    .insert(accounts)
    .values({ name: "Pessoal", type: "PERSONAL", ownerId: userId })
    .onConflictDoNothing()
    .returning();
  if (!created) {
    const [concurrent] = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(and(eq(accounts.ownerId, userId), eq(accounts.type, "PERSONAL")))
      .limit(1);
    if (concurrent) return concurrent.id;
    throw new Error("Não foi possível criar a conta pessoal.");
  }
  await db.insert(accountMembers).values({ accountId: created.id, userId, role: "owner" }).onConflictDoNothing();
  return created.id;
}

async function orderedSelect(table: PgTable, accountId: string): Promise<Row[]> {
  const cols = columnsOf(table);
  const query = db.select().from(table).where(eq(cols.accountId, accountId));
  const ordering = cols.date ? [desc(cols.date)] : cols.createdAt ? [desc(cols.createdAt)] : cols.order ? [asc(cols.order)] : [];
  const rows = ordering.length ? await query.orderBy(...ordering) : await query;
  return rows as unknown as Row[];
}

export async function listResource(resource: FinanceResource, accountId: string): Promise<Row[]> {
  const table = FINANCE_RESOURCE_TABLES[resource];
  const rows = await orderedSelect(table, accountId);
  return rows.map((row) => serializeRow(table, row));
}

export async function createResource(
  resource: FinanceResource,
  accountId: string,
  userId: string,
  input: Row,
): Promise<Row> {
  const table = FINANCE_RESOURCE_TABLES[resource];
  const cols = columnsOf(table);
  const payload = toDbPayload(table, input);
  payload.accountId = accountId;
  if (cols.userId) payload.userId = userId;
  const [row] = await db.insert(table).values(payload as never).returning();
  return serializeRow(table, row as Row);
}

export async function updateResource(
  resource: FinanceResource,
  accountId: string,
  id: string,
  input: Row,
): Promise<Row | null> {
  const table = FINANCE_RESOURCE_TABLES[resource];
  const cols = columnsOf(table);
  const payload = toDbPayload(table, input, ["accountId", "userId"]);
  if (cols.updatedAt) payload.updatedAt = new Date();
  const [row] = await db
    .update(table)
    .set(payload as never)
    .where(and(eq(cols.id, id), eq(cols.accountId, accountId)))
    .returning();
  if (!row) throw new PublicError("Registro não encontrado.", 404);
  return serializeRow(table, row as Row);
}

export async function deleteResource(resource: FinanceResource, accountId: string, id: string): Promise<void> {
  const table = FINANCE_RESOURCE_TABLES[resource];
  const cols = columnsOf(table);
  const deleted = await db
    .delete(table)
    .where(and(eq(cols.id, id), eq(cols.accountId, accountId)))
    .returning({ id: cols.id });
  if (!deleted.length) throw new PublicError("Registro não encontrado.", 404);
}

/* ---------------- Transactions ---------------- */

export async function createTransactions(
  accountId: string,
  userId: string,
  input: Row,
  generateMultiple?: "INSTALLMENTS" | "FIXED",
  count = 1,
): Promise<string[]> {
  const title = requireText(input.title, "uma descrição", 200);
  const amount = requirePositiveAmount(input.amount, "O valor");
  const date = requireDate(input.date, "A data");
  const type = requireOneOf(input.type, ["INCOME", "EXPENSE", "CREDIT_CARD"] as const, "Tipo");
  const status = requireOneOf(input.status ?? "PAID", ["PENDING", "PAID"] as const, "Status");
  if (generateMultiple === "FIXED" && input.endDate) requireDate(input.endDate, "A data final");
  if (generateMultiple === "INSTALLMENTS" && (!Number.isInteger(count) || count < 2 || count > 120)) {
    throw new PublicError("O número de parcelas deve ser um inteiro entre 2 e 120.");
  }

  const base = { ...input, title, amount, date, type, status, accountId, userId };
  const rows: Row[] = [];

  if (generateMultiple === "INSTALLMENTS") {
    const installmentAmount = parseFloat((amount / Math.max(count, 1)).toFixed(2));
    const groupId = crypto.randomUUID();
    installmentDates(String(input.date), count).forEach((date, index) => {
      rows.push({
        ...base,
        amount: installmentAmount,
        date,
        groupId,
        installmentInfo: `${index + 1}/${count}`,
        status: statusForOccurrence(index, String(input.status ?? "PAID")),
      });
    });
  } else if (generateMultiple === "FIXED") {
    const groupId = crypto.randomUUID();
    fixedDates(String(input.date), input.endDate ? String(input.endDate) : undefined).forEach((date, index) => {
      rows.push({
        ...base,
        date,
        groupId,
        isFixed: true,
        status: statusForOccurrence(index, String(input.status ?? "PAID")),
      });
    });
  } else {
    rows.push(base);
  }

  const payloads = rows.map((row) => toDbPayload(transactions, row));
  const inserted = await db.insert(transactions).values(payloads as never).returning({ id: transactions.id });
  // A single transaction created already PAID with a partner must generate its
  // commission too. Installment/fixed series keep the commission tied to the
  // occurrence that is actually settled, not to the series creation.
  if (!generateMultiple) {
    for (const row of inserted) {
      await generateCommissionForTransaction(accountId, userId, row.id);
    }
  }
  return inserted.map((row) => row.id);
}

export async function updateTransactions(
  accountId: string,
  userId: string,
  id: string,
  updates: Row,
  applyToFuture = false,
): Promise<void> {
  const [tx] = await db
    .select()
    .from(transactions)
    .where(and(eq(transactions.id, id), eq(transactions.accountId, accountId)))
    .limit(1);
  if (!tx) throw new PublicError("Lançamento não encontrado.", 404);

  if ("amount" in updates) requirePositiveAmount(updates.amount, "O valor");
  if ("date" in updates) requireDate(updates.date, "A data");
  if ("status" in updates) requireOneOf(updates.status, ["PENDING", "PAID"] as const, "Status");
  if ("type" in updates) requireOneOf(updates.type, ["INCOME", "EXPENSE", "CREDIT_CARD"] as const, "Tipo");

  const payload = toDbPayload(transactions, updates, ["id", "accountId", "userId", "createdAt", "date"]);
  payload.updatedAt = new Date();

  if (applyToFuture && tx.groupId && tx.isFixed) {
    const future = await db
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.accountId, accountId),
          eq(transactions.groupId, tx.groupId),
          gte(transactions.date, tx.date),
        ),
      );
    const deltaDays = updates.date
      ? daysBetween(tx.date, String(updates.date))
      : 0;
    await db.transaction(async (dbTx) => {
      for (const row of future) {
        const rowPayload = { ...payload };
        if (deltaDays !== 0) {
          rowPayload.date = shiftDate(row.date, deltaDays);
        }
        await dbTx
          .update(transactions)
          .set(rowPayload as never)
          .where(and(eq(transactions.id, row.id), eq(transactions.accountId, accountId)));
      }
    });
    return;
  }

  const singlePayload = toDbPayload(transactions, updates, ["id", "accountId", "userId", "createdAt"]);
  singlePayload.updatedAt = new Date();
  await db
    .update(transactions)
    .set(singlePayload as never)
    .where(and(eq(transactions.id, id), eq(transactions.accountId, accountId)));
  if (updates.status === "PAID") await generateCommissionForTransaction(accountId, userId, id);
}

/** Creates one commission + its expense when a linked transaction becomes paid. Idempotent per transaction. */
export async function generateCommissionForTransaction(accountId: string, userId: string, transactionId: string): Promise<void> {
  const [tx] = await db
    .select()
    .from(transactions)
    .where(and(eq(transactions.id, transactionId), eq(transactions.accountId, accountId)))
    .limit(1);
  if (!tx || tx.status !== "PAID" || !tx.partnerId) return;

  const [existing] = await db
    .select({ id: commissions.id })
    .from(commissions)
    .where(and(eq(commissions.transactionRef, transactionId), eq(commissions.accountId, accountId)))
    .limit(1);
  if (existing) return;

  const [partner] = await db
    .select()
    .from(partners)
    .where(and(eq(partners.id, tx.partnerId), eq(partners.accountId, accountId)))
    .limit(1);
  if (!partner) return;

  let baseValue = Number(tx.amount);
  if (tx.serviceId) {
    const [service] = await db
      .select()
      .from(financialServices)
      .where(and(eq(financialServices.id, tx.serviceId), eq(financialServices.accountId, accountId)))
      .limit(1);
    if (service) baseValue = Number(service.value);
  }

  const commissionValue = Number(partner.commissionValue);
  const amount = partner.commissionType === "fixed"
    ? commissionValue
    : (baseValue * commissionValue) / 100;
  if (!Number.isFinite(amount) || amount <= 0) return;

  // Commission and its expense must be created together: a failure in the
  // second insert must not leave a commission without the matching expense.
  await db.transaction(async (txDb) => {
    const inserted = await txDb
      .insert(commissions)
      .values({
        accountId,
        userId,
        partnerId: partner.id,
        serviceId: tx.serviceId,
        transactionRef: transactionId,
        amount: String(amount),
        status: "GENERATED",
      })
      .onConflictDoNothing()
      .returning({ id: commissions.id });
    if (!inserted.length) return;

    await txDb.insert(transactions).values({
      accountId,
      userId,
      title: `Comissão — ${partner.name}`,
      amount: String(amount),
      date: new Date().toISOString().slice(0, 10),
      type: "EXPENSE",
      status: "PENDING",
      context: tx.context,
    });
  });
}

export async function deleteTransactions(
  accountId: string,
  id: string,
  scope: boolean | "ALL" = false,
): Promise<void> {
  const [tx] = await db
    .select()
    .from(transactions)
    .where(and(eq(transactions.id, id), eq(transactions.accountId, accountId)))
    .limit(1);
  if (!tx) throw new PublicError("Lançamento não encontrado.", 404);

  if (scope && tx.groupId) {
    const conditions = [eq(transactions.accountId, accountId), eq(transactions.groupId, tx.groupId)];
    if (scope !== "ALL") conditions.push(gte(transactions.date, tx.date));
    await db.delete(transactions).where(and(...conditions));
    return;
  }

  await db.delete(transactions).where(and(eq(transactions.id, id), eq(transactions.accountId, accountId)));
}

export async function moveTransaction(
  sourceAccountId: string,
  targetAccountId: string,
  id: string,
  userId: string,
  context: string,
  date?: string,
): Promise<void> {
  const [tx] = await db
    .select()
    .from(transactions)
    .where(and(eq(transactions.id, id), eq(transactions.accountId, sourceAccountId)))
    .limit(1);
  if (!tx) throw new PublicError("Lançamento não encontrado.", 404);
  if (date) requireDate(date, "A data");
  // A single UPDATE keeps the move atomic (no duplicate/lost row on failure).
  await db
    .update(transactions)
    .set({
      accountId: targetAccountId,
      userId,
      context,
      date: date ?? tx.date,
      updatedAt: new Date(),
    })
    .where(and(eq(transactions.id, id), eq(transactions.accountId, sourceAccountId)));
}

/* ---------------- Upserts / closings ---------------- */

export async function upsertBudget(
  accountId: string,
  userId: string,
  categoryId: string,
  plannedAmount: number,
  year: number,
  month: number,
  context: string,
): Promise<void> {
  if (!Number.isFinite(plannedAmount) || plannedAmount < 0) {
    throw new PublicError("O valor planejado deve ser um número maior ou igual a zero.");
  }
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    throw new PublicError("Ano inválido.");
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new PublicError("Mês inválido.");
  }
  const [existing] = await db
    .select()
    .from(budgets)
    .where(
      and(
        eq(budgets.accountId, accountId),
        eq(budgets.categoryId, categoryId),
        eq(budgets.year, year),
        eq(budgets.month, month),
        eq(budgets.context, context),
      ),
    )
    .limit(1);
  if (existing) {
    await db.update(budgets).set({ plannedAmount: String(plannedAmount), updatedAt: new Date() }).where(eq(budgets.id, existing.id));
    return;
  }
  await db.insert(budgets).values({ accountId, userId, categoryId, plannedAmount: String(plannedAmount), year, month, context });
}

export async function upsertSalesTarget(
  accountId: string,
  userId: string,
  target: Row,
): Promise<void> {
  const [existing] = await db
    .select()
    .from(salesTargets)
    .where(
      and(
        eq(salesTargets.accountId, accountId),
        eq(salesTargets.context, String(target.context)),
        eq(salesTargets.year, Number(target.year)),
        eq(salesTargets.month, Number(target.month)),
        target.channel ? eq(salesTargets.channel, String(target.channel)) : isNull(salesTargets.channel),
        target.seller ? eq(salesTargets.seller, String(target.seller)) : isNull(salesTargets.seller),
      ),
    )
    .limit(1);
  if (existing) {
    await db
      .update(salesTargets)
      .set({ targetAmount: String(target.targetAmount), updatedAt: new Date() })
      .where(eq(salesTargets.id, existing.id));
    return;
  }
  const payload = toDbPayload(salesTargets, target);
  payload.accountId = accountId;
  payload.userId = userId;
  await db.insert(salesTargets).values(payload as never);
}

export async function closeMonth(
  accountId: string,
  userId: string,
  year: number,
  month: number,
  notes: string,
  context: string,
): Promise<void> {
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    throw new PublicError("Ano inválido.");
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new PublicError("Mês inválido.");
  }
  const monthRows = await db
    .select()
    .from(transactions)
    .where(and(
      eq(transactions.accountId, accountId),
      eq(transactions.context, context),
      sql`${transactions.date} LIKE ${`${year}-${String(month).padStart(2, "0")}%`}`,
    ));
  const totalIncome = monthRows.filter((tx) => tx.type === "INCOME").reduce((sum, tx) => sum + Number(tx.amount), 0);
  const totalExpense = monthRows.filter((tx) => tx.type === "EXPENSE").reduce((sum, tx) => sum + Number(tx.amount), 0);
  const balance = totalIncome - totalExpense;
  const [existing] = await db
    .select()
    .from(monthlyClosings)
    .where(
      and(
        eq(monthlyClosings.accountId, accountId),
        eq(monthlyClosings.context, context),
        eq(monthlyClosings.year, year),
        eq(monthlyClosings.month, month),
      ),
    )
    .limit(1);
  const data = {
    status: "CLOSED",
    totalIncome: String(totalIncome),
    totalExpense: String(totalExpense),
    totalCreditCard: "0",
    balance: String(balance),
    openingBalance: existing?.openingBalance ?? "0",
    closingBalance: String(Number(existing?.openingBalance ?? 0) + balance),
    notes,
    closedBy: userId,
    closedAt: new Date(),
    updatedAt: new Date(),
  };
  if (existing) {
    await db.update(monthlyClosings).set(data).where(eq(monthlyClosings.id, existing.id));
    return;
  }
  await db.insert(monthlyClosings).values({ ...data, accountId, userId, context, year, month });
}

export async function reopenMonth(accountId: string, year: number, month: number, context: string, userId: string): Promise<void> {
  await db
    .update(monthlyClosings)
    .set({ status: "OPEN", reopenedBy: userId, reopenedAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(monthlyClosings.accountId, accountId),
        eq(monthlyClosings.context, context),
        eq(monthlyClosings.year, year),
        eq(monthlyClosings.month, month),
      ),
    );
}

/* ---------------- Seeds ---------------- */

export async function seedDefaultCategories(accountId: string, userId: string): Promise<void> {
  const [existing] = await db.select({ id: categories.id }).from(categories).where(eq(categories.accountId, accountId)).limit(1);
  if (existing) return;
  await db.insert(categories).values(
    DEFAULT_CATEGORIES.map((category) => ({
      accountId,
      userId,
      name: category.name,
      section: category.section,
      order: category.order,
      isDefault: true,
    })),
  );
}

export async function seedDefaultLeadOptions(accountId: string, userId: string): Promise<void> {
  const [existing] = await db.select({ id: leadOptions.id }).from(leadOptions).where(eq(leadOptions.accountId, accountId)).limit(1);
  if (existing) return;
  await db.insert(leadOptions).values(
    ALL_DEFAULT_LEAD_OPTIONS.map((option) => ({
      accountId,
      userId,
      field: option.field,
      value: option.value,
      color: option.color ?? null,
      order: option.order,
      isDefault: true,
    })),
  );
}

/* ---------------- Tasks ---------------- */

async function assertProject(accountId: string, projectId: string): Promise<void> {
  const [project] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.accountId, accountId)))
    .limit(1);
  if (!project) throw new Response(JSON.stringify({ error: "projeto não encontrado" }), { status: 404 });
}

export async function listTasks(accountId: string, projectId: string): Promise<Row[]> {
  await assertProject(accountId, projectId);
  const rows = await db.select().from(tasks).where(eq(tasks.projectId, projectId)).orderBy(asc(tasks.order));
  return rows.map((row) => serializeRow(tasks, row as Row));
}

export async function createTask(accountId: string, projectId: string, input: Row): Promise<Row> {
  await assertProject(accountId, projectId);
  const [maxRow] = await db
    .select({ max: sql<number>`coalesce(max(${tasks.order}), -1)` })
    .from(tasks)
    .where(eq(tasks.projectId, projectId));
  const payload = toDbPayload(tasks, input, ["projectId"]);
  payload.projectId = projectId;
  payload.order = input.order ?? Number(maxRow?.max ?? -1) + 1;
  const [row] = await db.insert(tasks).values(payload as never).returning();
  return serializeRow(tasks, row as Row);
}

export async function updateTask(accountId: string, projectId: string, taskId: string, input: Row): Promise<Row | null> {
  await assertProject(accountId, projectId);
  const payload = toDbPayload(tasks, input, ["projectId"]);
  payload.updatedAt = new Date();
  const [row] = await db
    .update(tasks)
    .set(payload as never)
    .where(and(eq(tasks.id, taskId), eq(tasks.projectId, projectId)))
    .returning();
  return row ? serializeRow(tasks, row as Row) : null;
}

export async function deleteTask(accountId: string, projectId: string, taskId: string): Promise<void> {
  await assertProject(accountId, projectId);
  await db.delete(tasks).where(and(eq(tasks.id, taskId), eq(tasks.projectId, projectId)));
}

/* ---------------- Kanban settings ---------------- */

export async function getKanbanSettings(accountId: string): Promise<{ columns: ProjectKanbanColumn[] }> {
  const [row] = await db
    .select()
    .from(projectKanbanSettings)
    .where(eq(projectKanbanSettings.accountId, accountId))
    .limit(1);
  return { columns: normalizeProjectKanbanSettings(row ? { columns: row.columns } : undefined).columns };
}

export async function updateKanbanSettings(accountId: string, userId: string, columns: ProjectKanbanColumn[]): Promise<void> {
  const normalized = normalizeProjectKanbanSettings({ columns }).columns;
  const [existing] = await db
    .select({ id: projectKanbanSettings.id })
    .from(projectKanbanSettings)
    .where(eq(projectKanbanSettings.accountId, accountId))
    .limit(1);
  if (existing) {
    await db.update(projectKanbanSettings).set({ columns: normalized, updatedAt: new Date() }).where(eq(projectKanbanSettings.id, existing.id));
    return;
  }
  await db.insert(projectKanbanSettings).values({ accountId, userId, columns: normalized });
}

/* ---------------- Generated documents ---------------- */

export async function createGeneratedDocument(
  accountId: string,
  userId: string,
  input: Row,
  code: string,
): Promise<Row> {
  const payload = toDbPayload(generatedDocuments, input);
  payload.accountId = accountId;
  payload.userId = userId;
  payload.validationCode = code;
  const [row] = await db.insert(generatedDocuments).values(payload as never).returning();
  await db.insert(documentValidations).values({
    code,
    documentId: row.id,
    title: String(input.title ?? ""),
    templateName: String(input.templateName ?? ""),
    issuedAt: new Date().toISOString(),
    createdBy: userId,
    issuerName: input.issuerName ? String(input.issuerName) : null,
    status: "VALID",
  });
  return serializeRow(generatedDocuments, row as Row);
}

export async function updateGeneratedDocument(accountId: string, id: string, input: Row): Promise<void> {
  const payload = toDbPayload(generatedDocuments, input, ["accountId", "userId"]);
  payload.updatedAt = new Date();
  const [row] = await db
    .update(generatedDocuments)
    .set(payload as never)
    .where(and(eq(generatedDocuments.id, id), eq(generatedDocuments.accountId, accountId)))
    .returning();
  if (row?.validationCode && input.title) {
    await db.update(documentValidations).set({ title: String(input.title), updatedAt: new Date() }).where(eq(documentValidations.code, row.validationCode));
  }
}

export async function deleteGeneratedDocument(accountId: string, id: string): Promise<void> {
  const [row] = await db
    .select({ validationCode: generatedDocuments.validationCode })
    .from(generatedDocuments)
    .where(and(eq(generatedDocuments.id, id), eq(generatedDocuments.accountId, accountId)))
    .limit(1);
  await db.delete(generatedDocuments).where(and(eq(generatedDocuments.id, id), eq(generatedDocuments.accountId, accountId)));
  if (row?.validationCode) {
    await db.delete(documentValidations).where(eq(documentValidations.code, row.validationCode));
  }
}

/* ---------------- Accounts ---------------- */

function iso(value: Date | null): string {
  return value ? value.toISOString() : new Date().toISOString();
}

export function serializeAccount(row: typeof accounts.$inferSelect, role?: string): Account {
  return {
    id: row.id,
    name: row.name,
    ownerId: row.ownerId ?? "",
    memberRole: (role === "owner" || role === "admin" ? role : role === "viewer" ? "member" : "member") as AccountRole,
    status: row.status === "ARCHIVED" ? "ARCHIVED" : "ACTIVE",
    settings: (row.settings as unknown as Account["settings"]) ?? undefined,
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  };
}

export async function listUserAccounts(userId: string): Promise<Account[]> {
  const memberships = await db
    .select({ account: accounts, role: accountMembers.role })
    .from(accountMembers)
    .innerJoin(accounts, eq(accountMembers.accountId, accounts.id))
    .where(eq(accountMembers.userId, userId));
  const owned = await db.select().from(accounts).where(eq(accounts.ownerId, userId));
  const result = new Map<string, Account>();
  for (const membership of memberships) {
    if (membership.account.status === "ARCHIVED") continue;
    if (membership.account.type !== "BUSINESS") continue;
    result.set(membership.account.id, serializeAccount(membership.account, membership.role));
  }
  for (const account of owned) {
    if (account.status === "ARCHIVED") continue;
    if (account.type !== "BUSINESS") continue;
    if (!result.has(account.id)) result.set(account.id, serializeAccount(account, "owner"));
  }
  return [...result.values()];
}

export async function listAccountMembers(accountId: string): Promise<AccountMember[]> {
  const rows = await db
    .select({ member: accountMembers, email: users.email })
    .from(accountMembers)
    .innerJoin(users, eq(accountMembers.userId, users.id))
    .where(eq(accountMembers.accountId, accountId));
  return rows.map(({ member, email }) => ({
    uid: member.userId,
    email,
    role: (member.role === "owner" || member.role === "admin" ? member.role : "member") as AccountRole,
    invitedBy: "",
    permissions: member.permissions as AccountMember["permissions"],
    createdAt: iso(member.createdAt),
    updatedAt: iso(member.createdAt),
  }));
}

function serializeInvite(row: typeof accountInvites.$inferSelect): AccountInvite {
  const status = row.status.toUpperCase();
  return {
    id: row.id,
    accountId: row.accountId,
    email: row.email,
    role: (row.role === "admin" ? "admin" : "member") as Exclude<AccountRole, "owner">,
    status: status === "ACCEPTED" || status === "REVOKED" || status === "EXPIRED" ? status : "PENDING",
    createdBy: "",
    expiresAt: iso(row.expiresAt),
    createdAt: iso(row.createdAt),
  };
}

export async function listAccountInvites(accountId: string): Promise<AccountInvite[]> {
  const rows = await db
    .select()
    .from(accountInvites)
    .where(and(eq(accountInvites.accountId, accountId), eq(accountInvites.status, "PENDING")));
  return rows.map(serializeInvite);
}

export async function listPendingInvites(email: string): Promise<AccountInvite[]> {
  const rows = await db
    .select()
    .from(accountInvites)
    .where(and(eq(accountInvites.email, email.trim().toLowerCase()), eq(accountInvites.status, "PENDING")));
  return rows.map(serializeInvite);
}

async function requireAccountAccess(userId: string, accountId: string): Promise<void> {
  await resolveAccountId(userId, { scopeType: "ACCOUNT", accountId });
}

export async function createAccountForUser(userId: string, name: string): Promise<Account> {
  const accountName = requireText(name, "um nome para a conta", 120);
  return db.transaction(async (tx) => {
    const [account] = await tx
      .insert(accounts)
      .values({ name: accountName, type: "BUSINESS", ownerId: userId })
      .returning();
    await tx.insert(accountMembers).values({ accountId: account.id, userId, role: "owner" });
    return serializeAccount(account, "owner");
  });
}

export async function archiveAccountForUser(userId: string, accountId: string): Promise<void> {
  await db
    .update(accounts)
    .set({ status: "ARCHIVED", updatedAt: new Date() })
    .where(and(eq(accounts.id, accountId), eq(accounts.ownerId, userId)));
}

export async function updateAccountSettingsForUser(
  userId: string,
  accountId: string,
  settings: Record<string, unknown>,
): Promise<void> {
  await requireAccountAccess(userId, accountId);
  const [account] = await db.select().from(accounts).where(eq(accounts.id, accountId)).limit(1);
  if (!account) throw new PublicError("Conta não encontrada.", 404);

  // Only known settings may be written; never merge arbitrary client keys.
  const sanitized: Record<string, unknown> = {};
  if ("dashboardAlertsVisibility" in settings) {
    sanitized.dashboardAlertsVisibility = requireOneOf(
      settings.dashboardAlertsVisibility,
      ["EVERYONE", "ADMIN"] as const,
      "Visibilidade dos alertas",
    );
  }
  if (Object.keys(sanitized).length === 0) {
    throw new PublicError("Nenhuma configuração válida foi informada.");
  }

  await db
    .update(accounts)
    .set({ settings: { ...(account.settings ?? {}), ...sanitized }, updatedAt: new Date() })
    .where(eq(accounts.id, accountId));
}

export async function createInviteForAccount(
  userId: string,
  accountId: string,
  email: string,
  role: string,
  token: string,
  expiresAt: Date,
): Promise<void> {
  await requireAccountAccess(userId, accountId);
  const normalizedEmail = requireEmail(email);
  const normalizedRole = requireOneOf(role, ["admin", "member"] as const, "Papel do convite");

  const [existingInvite] = await db
    .select({ id: accountInvites.id })
    .from(accountInvites)
    .where(
      and(
        eq(accountInvites.accountId, accountId),
        eq(accountInvites.email, normalizedEmail),
        eq(accountInvites.status, "PENDING"),
      ),
    )
    .limit(1);
  if (existingInvite) throw new PublicError("Já existe um convite pendente para este email.", 409);

  const [existingMember] = await db
    .select({ id: accountMembers.id })
    .from(accountMembers)
    .innerJoin(users, eq(accountMembers.userId, users.id))
    .where(and(eq(accountMembers.accountId, accountId), eq(users.email, normalizedEmail)))
    .limit(1);
  if (existingMember) throw new PublicError("Este email já participa da conta.", 409);

  await db.insert(accountInvites).values({
    accountId,
    email: normalizedEmail,
    role: normalizedRole,
    token,
    status: "PENDING",
    expiresAt,
  });
}

export async function acceptInviteForUser(userId: string, inviteId: string, accountId: string): Promise<void> {
  const [invite] = await db
    .select()
    .from(accountInvites)
    .where(and(eq(accountInvites.id, inviteId), eq(accountInvites.accountId, accountId)))
    .limit(1);
  if (!invite || invite.status !== "PENDING") {
    throw new PublicError("Convite não encontrado ou já utilizado.", 404);
  }

  const userEmail = await getUserEmail(userId);
  if (invite.email.trim().toLowerCase() !== userEmail.trim().toLowerCase()) {
    throw new PublicError("Este convite pertence a outro email.", 403);
  }
  if (invite.expiresAt && invite.expiresAt.getTime() < Date.now()) {
    await db.update(accountInvites).set({ status: "EXPIRED" }).where(eq(accountInvites.id, inviteId));
    throw new PublicError("Este convite expirou. Peça um novo à pessoa administradora.", 410);
  }

  await db.transaction(async (tx) => {
    await tx.update(accountInvites).set({ status: "ACCEPTED" }).where(eq(accountInvites.id, inviteId));
    const [existing] = await tx
      .select({ id: accountMembers.id })
      .from(accountMembers)
      .where(and(eq(accountMembers.accountId, accountId), eq(accountMembers.userId, userId)))
      .limit(1);
    if (existing) return;
    await tx.insert(accountMembers).values({
      accountId,
      userId,
      role: invite.role === "admin" ? "admin" : "member",
    });
  });
}

export async function revokeInviteForAccount(userId: string, accountId: string, inviteId: string): Promise<void> {
  await requireAccountAccess(userId, accountId);
  const [revoked] = await db
    .update(accountInvites)
    .set({ status: "REVOKED" })
    .where(and(eq(accountInvites.id, inviteId), eq(accountInvites.accountId, accountId)))
    .returning({ id: accountInvites.id });
  if (!revoked) throw new PublicError("Convite não encontrado.", 404);
}

export async function migratePersonalBusinessData(userId: string, targetAccountId: string): Promise<{ collection: string; migrated: number; skipped: number; errors: number }[]> {
  await requireAccountAccess(userId, targetAccountId);
  const personalId = await resolveAccountId(userId, { scopeType: "PERSONAL" });
  const sources: Array<[string, PgTable]> = [
    ["transactions", transactions],
    ["budgets", budgets],
    ["spending-limits", spendingLimits],
    ["sales-targets", salesTargets],
    ["monthly-closings", monthlyClosings],
  ];
  const results: { collection: string; migrated: number; skipped: number; errors: number }[] = [];
  for (const [collection, table] of sources) {
    const cols = columnsOf(table);
    try {
      const rows = (await db
        .select()
        .from(table)
        .where(and(eq(cols.accountId, personalId), eq(cols.context, "BUSINESS")))) as unknown as Row[];
      if (!rows.length) {
        results.push({ collection, migrated: 0, skipped: 0, errors: 0 });
        continue;
      }
      const payloads = rows.map((row) => {
        const payload = toDbPayload(table, row, ["id", "accountId", "createdAt", "updatedAt"]);
        payload.accountId = targetAccountId;
        return payload;
      });
      await db.insert(table).values(payloads as never);
      results.push({ collection, migrated: rows.length, skipped: 0, errors: 0 });
    } catch {
      results.push({ collection, migrated: 0, skipped: 0, errors: 1 });
    }
  }
  return results;
}

export async function getUserEmail(userId: string): Promise<string> {
  const [user] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId)).limit(1);
  return user?.email ?? "";
}

export function scopeFromInput(scopeType: unknown, accountId: unknown): ScopeInput {
  if (scopeType === "ACCOUNT" && typeof accountId === "string" && accountId) {
    return { scopeType: "ACCOUNT", accountId };
  }
  return { scopeType: "PERSONAL" };
}
