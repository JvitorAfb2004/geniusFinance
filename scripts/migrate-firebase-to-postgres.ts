import "dotenv/config";
import { eq } from "drizzle-orm";
import type { Timestamp } from "firebase-admin/firestore";
import { getAdminAuth, getAdminFirestore } from "../app/services/firebase-admin.server";
import { db } from "../app/db/index.server";
import {
  users,
  accounts,
  accountMembers,
  categories,
  transactions,
  budgets,
  spendingLimits,
  salesTargets,
  financialGoals,
  monthlyClosings,
  leads,
  leadOptions,
  serviceTypes,
  projects,
  tasks,
  suppliers,
  docTemplates,
  generatedDocuments,
  type TransactionInsert,
} from "../app/db/schema";
import { hashPassword } from "../app/services/auth-direct.server";
import type {
  Payment,
  Subtask,
  TaskPriority,
  ServiceTypeStep,
  CustomFieldDef,
  StepStatus,
  CustomFieldValue,
} from "../app/types";

interface MigrationStats {
  authUsersMigrated: number;
  authUsersSkipped: number;
  personalAccountsCreated: number;
  businessAccountsMigrated: number;
  businessMembersMigrated: number;
  categoriesMigrated: number;
  transactionsMigrated: number;
  budgetsMigrated: number;
  spendingLimitsMigrated: number;
  salesTargetsMigrated: number;
  financialGoalsMigrated: number;
  monthlyClosingsMigrated: number;
  leadsMigrated: number;
  leadOptionsMigrated: number;
  serviceTypesMigrated: number;
  projectsMigrated: number;
  tasksMigrated: number;
  suppliersMigrated: number;
  docTemplatesMigrated: number;
  generatedDocumentsMigrated: number;
}

const stats: MigrationStats = {
  authUsersMigrated: 0,
  authUsersSkipped: 0,
  personalAccountsCreated: 0,
  businessAccountsMigrated: 0,
  businessMembersMigrated: 0,
  categoriesMigrated: 0,
  transactionsMigrated: 0,
  budgetsMigrated: 0,
  spendingLimitsMigrated: 0,
  salesTargetsMigrated: 0,
  financialGoalsMigrated: 0,
  monthlyClosingsMigrated: 0,
  leadsMigrated: 0,
  leadOptionsMigrated: 0,
  serviceTypesMigrated: 0,
  projectsMigrated: 0,
  tasksMigrated: 0,
  suppliersMigrated: 0,
  docTemplatesMigrated: 0,
  generatedDocumentsMigrated: 0,
};

function parseDate(val: unknown, fallback: Date = new Date()): Date {
  if (!val) return fallback;
  if (val instanceof Date) return val;
  if (typeof (val as Timestamp).toDate === "function") {
    return (val as Timestamp).toDate();
  }
  if (typeof val === "string" || typeof val === "number") {
    const d = new Date(val);
    if (!isNaN(d.getTime())) return d;
  }
  return fallback;
}

function normalizeDateString(val: unknown, fallbackYmd = "2026-01-01"): string {
  if (!val) return fallbackYmd;
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    if (trimmed.length >= 10 && /^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
      return trimmed.slice(0, 10);
    }
  }
  const d = parseDate(val, new Date(fallbackYmd));
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function truncateString(str: unknown, maxLen: number, fallback = ""): string {
  if (typeof str !== "string") {
    if (str === null || str === undefined) return fallback;
    str = String(str);
  }
  const val = (str as string).trim();
  return val.length > maxLen ? val.slice(0, maxLen) : val;
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 5, delayMs = 1000): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      console.warn(`[Retry ${attempt}/${maxRetries}] Database operation failed, retrying in ${delayMs}ms...`);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      delayMs = Math.min(delayMs * 2, 10000);
    }
  }
  throw lastError;
}

async function insertTransactionsInBatches(batch: TransactionInsert[], batchSize = 100): Promise<number> {
  if (batch.length === 0) return 0;
  let inserted = 0;
  for (let i = 0; i < batch.length; i += batchSize) {
    const chunk = batch.slice(i, i + batchSize);
    await withRetry(async () => {
      await db.insert(transactions).values(chunk);
    });
    inserted += chunk.length;
  }
  return inserted;
}

async function main() {
  console.log("=== Starting Firebase to PostgreSQL Data Migration ===");

  const adminAuth = getAdminAuth();
  const adminDb = getAdminFirestore();

  const defaultPasswordHash = await hashPassword("Genius@2026");

  // Lookup tables for ID resolution across collections
  // firebaseUid -> postgresUserId
  const userMap = new Map<string, string>();
  // postgresUserId -> personalAccountId
  const userPersonalAccountMap = new Map<string, string>();
  // firebaseAccountId -> postgresAccountId
  const accountMap = new Map<string, string>();
  // `${accountId || userId}:${firebaseCategoryId}` -> postgresCategoryId
  const categoryMap = new Map<string, string>();
  // `${accountId || userId}:${firebaseLeadId}` -> postgresLeadId
  const leadMap = new Map<string, string>();
  // `${accountId || userId}:${firebaseServiceTypeId}` -> postgresServiceTypeId
  const serviceTypeMap = new Map<string, string>();
  // `${accountId || userId}:${firebaseProjectId}` -> postgresProjectId
  const projectMap = new Map<string, string>();
  // `${accountId || userId}:${firebaseTemplateId}` -> postgresTemplateId
  const docTemplateMap = new Map<string, string>();

  // Pre-load existing categories into categoryMap for fast lookup
  const existingCategories = await withRetry(() => db.select().from(categories));
  for (const cat of existingCategories) {
    if (cat.firebaseId && cat.userId) {
      categoryMap.set(`${cat.userId}:${cat.firebaseId}`, cat.id);
    }
    if (cat.firebaseId && cat.accountId) {
      categoryMap.set(`${cat.accountId}:${cat.firebaseId}`, cat.id);
    }
  }

  // Pre-load existing transactions firebaseIds into Set for O(1) deduplication
  const existingTxRows = await withRetry(() =>
    db
      .select({ firebaseId: transactions.firebaseId })
      .from(transactions)
  );
  const existingTxFirebaseIds = new Set(
    existingTxRows.map((r) => r.firebaseId).filter(Boolean)
  );
  console.log(`Pre-loaded ${existingTxFirebaseIds.size} existing transactions for idempotency.`);

  // ---------------------------------------------------------
  // 1. Migrate Firebase Auth Users
  // ---------------------------------------------------------
  console.log("\n[1/5] Migrating Firebase Auth Users...");
  let nextPageToken: string | undefined = undefined;

  do {
    const listResult = await adminAuth.listUsers(1000, nextPageToken);
    for (const authUser of listResult.users) {
      if (!authUser.email) {
        console.warn(`Skipping Firebase user without email: ${authUser.uid}`);
        stats.authUsersSkipped++;
        continue;
      }

      const email = authUser.email.trim().toLowerCase();
      const existingUsers = await withRetry(() =>
        db
          .select()
          .from(users)
          .where(eq(users.email, email))
          .limit(1)
      );

      let pgUserId: string;

      if (existingUsers.length > 0) {
        pgUserId = existingUsers[0].id;
        stats.authUsersSkipped++;
      } else {
        const name = truncateString(
          authUser.displayName || email.split("@")[0],
          255,
          "User"
        );
        const createdAt = parseDate(authUser.metadata.creationTime);

        const [insertedUser] = await withRetry(() =>
          db
            .insert(users)
            .values({
              email,
              name,
              passwordHash: defaultPasswordHash,
              role: "user",
              mustChangePassword: true,
              createdAt,
              updatedAt: new Date(),
            })
            .returning({ id: users.id })
        );

        pgUserId = insertedUser.id;
        stats.authUsersMigrated++;
      }

      userMap.set(authUser.uid, pgUserId);
    }
    nextPageToken = listResult.pageToken;
  } while (nextPageToken);

  console.log(
    `Users processed. Migrated: ${stats.authUsersMigrated}, Skipped/Existing: ${stats.authUsersSkipped}`
  );

  // ---------------------------------------------------------
  // 2. Ensure Personal Accounts for Users
  // ---------------------------------------------------------
  console.log("\n[2/5] Ensuring Personal Accounts for all users...");
  for (const [firebaseUid, pgUserId] of userMap.entries()) {
    const existingAccounts = await withRetry(() =>
      db
        .select()
        .from(accounts)
        .where(eq(accounts.ownerId, pgUserId))
    );

    const personalAcc = existingAccounts.find((a) => a.type === "PERSONAL");
    let personalAccId: string;

    if (personalAcc) {
      personalAccId = personalAcc.id;
    } else {
      const [newAcc] = await withRetry(() =>
        db
          .insert(accounts)
          .values({
            name: "Pessoal",
            type: "PERSONAL",
            ownerId: pgUserId,
            createdAt: new Date(),
          })
          .returning({ id: accounts.id })
      );

      personalAccId = newAcc.id;
      stats.personalAccountsCreated++;
    }

    userPersonalAccountMap.set(pgUserId, personalAccId);

    // Ensure account membership exists
    const existingMembership = await withRetry(() =>
      db
        .select()
        .from(accountMembers)
        .where(eq(accountMembers.accountId, personalAccId))
    );

    const isMember = existingMembership.some((m) => m.userId === pgUserId);
    if (!isMember) {
      await withRetry(() =>
        db.insert(accountMembers).values({
          accountId: personalAccId,
          userId: pgUserId,
          role: "admin",
          createdAt: new Date(),
        })
      );
    }
  }
  console.log(
    `Personal accounts ensured. Newly created: ${stats.personalAccountsCreated}`
  );

  // ---------------------------------------------------------
  // 3. Migrate Personal Data (users/{uid}/*)
  // ---------------------------------------------------------
  console.log("\n[3/5] Migrating Personal Data (users/{uid}/*)...");
  for (const [firebaseUid, pgUserId] of userMap.entries()) {
    const personalAccId = userPersonalAccountMap.get(pgUserId)!;
    const userDocRef = adminDb.doc(`users/${firebaseUid}`);

    // 3.1 Categories
    const categoriesSnap = await userDocRef.collection("categories").get();
    for (const catDoc of categoriesSnap.docs) {
      const data = catDoc.data();
      const existing = await withRetry(() =>
        db
          .select()
          .from(categories)
          .where(eq(categories.firebaseId, catDoc.id))
          .limit(1)
      );

      if (existing.length > 0) {
        categoryMap.set(`${pgUserId}:${catDoc.id}`, existing[0].id);
      } else {
        const section = ["RECEITA", "CUSTOS", "DESPESAS"].includes(data.section)
          ? data.section
          : "DESPESAS";
        const [insertedCat] = await withRetry(() =>
          db
            .insert(categories)
            .values({
              accountId: personalAccId,
              userId: pgUserId,
              name: truncateString(data.name, 100, "Sem categoria"),
              section,
              color: truncateString(data.color, 50, null as unknown as string),
              order: typeof data.order === "number" ? data.order : 0,
              isDefault: Boolean(data.isDefault),
              firebaseId: catDoc.id,
              createdAt: parseDate(data.createdAt),
              updatedAt: parseDate(data.updatedAt),
            })
            .returning({ id: categories.id })
        );

        categoryMap.set(`${pgUserId}:${catDoc.id}`, insertedCat.id);
        stats.categoriesMigrated++;
      }
    }

    // 3.2 Lead Options
    const leadOptsSnap = await userDocRef.collection("lead-options").get();
    for (const optDoc of leadOptsSnap.docs) {
      const data = optDoc.data();
      const existing = await withRetry(() =>
        db
          .select()
          .from(leadOptions)
          .where(eq(leadOptions.firebaseId, optDoc.id))
          .limit(1)
      );

      if (existing.length === 0) {
        const field = ["status", "source", "service"].includes(data.field)
          ? data.field
          : "status";
        await withRetry(() =>
          db.insert(leadOptions).values({
            accountId: personalAccId,
            userId: pgUserId,
            field,
            value: truncateString(data.value, 100, "Opção"),
            color: truncateString(data.color, 50, null as unknown as string),
            order: typeof data.order === "number" ? data.order : 0,
            isDefault: Boolean(data.isDefault),
            firebaseId: optDoc.id,
          })
        );
        stats.leadOptionsMigrated++;
      }
    }

    // 3.3 Leads
    const leadsSnap = await userDocRef.collection("leads").get();
    for (const leadDoc of leadsSnap.docs) {
      const data = leadDoc.data();
      const existing = await withRetry(() =>
        db
          .select()
          .from(leads)
          .where(eq(leads.firebaseId, leadDoc.id))
          .limit(1)
      );

      if (existing.length > 0) {
        leadMap.set(`${pgUserId}:${leadDoc.id}`, existing[0].id);
      } else {
        const [insertedLead] = await withRetry(() =>
          db
            .insert(leads)
            .values({
              accountId: personalAccId,
              userId: pgUserId,
              proposalDate: data.proposalDate
                ? normalizeDateString(data.proposalDate)
                : null,
              clientName: truncateString(data.clientName, 255, "Cliente"),
              responsible: truncateString(data.responsible, 255, null as unknown as string),
              email: truncateString(data.email, 255, null as unknown as string),
              phone: truncateString(data.phone, 50, null as unknown as string),
              service: truncateString(data.service, 100, null as unknown as string),
              status: truncateString(data.status, 50, null as unknown as string),
              description: truncateString(data.description, 2000, null as unknown as string),
              source: truncateString(data.source, 100, null as unknown as string),
              link: truncateString(data.link, 500, null as unknown as string),
              additionalField: truncateString(data.additionalField, 500, null as unknown as string),
              firebaseId: leadDoc.id,
              createdAt: parseDate(data.createdAt),
              updatedAt: parseDate(data.updatedAt),
            })
            .returning({ id: leads.id })
        );

        leadMap.set(`${pgUserId}:${leadDoc.id}`, insertedLead.id);
        stats.leadsMigrated++;
      }
    }

    // 3.4 Service Types
    const serviceTypesSnap = await userDocRef.collection("service-types").get();
    for (const stDoc of serviceTypesSnap.docs) {
      const data = stDoc.data();
      const existing = await withRetry(() =>
        db
          .select()
          .from(serviceTypes)
          .where(eq(serviceTypes.firebaseId, stDoc.id))
          .limit(1)
      );

      if (existing.length > 0) {
        serviceTypeMap.set(`${pgUserId}:${stDoc.id}`, existing[0].id);
      } else {
        const [insertedSt] = await withRetry(() =>
          db
            .insert(serviceTypes)
            .values({
              accountId: personalAccId,
              userId: pgUserId,
              name: truncateString(data.name, 255, "Serviço"),
              steps: Array.isArray(data.steps) ? (data.steps as ServiceTypeStep[]) : [],
              customFieldDefs: Array.isArray(data.customFieldDefs)
                ? (data.customFieldDefs as CustomFieldDef[])
                : [],
              firebaseId: stDoc.id,
              createdAt: parseDate(data.createdAt),
              updatedAt: parseDate(data.updatedAt),
            })
            .returning({ id: serviceTypes.id })
        );

        serviceTypeMap.set(`${pgUserId}:${stDoc.id}`, insertedSt.id);
        stats.serviceTypesMigrated++;
      }
    }

    // 3.5 Projects & Tasks
    const projectsSnap = await userDocRef.collection("projects").get();
    for (const projDoc of projectsSnap.docs) {
      const data = projDoc.data();
      const existing = await withRetry(() =>
        db
          .select()
          .from(projects)
          .where(eq(projects.firebaseId, projDoc.id))
          .limit(1)
      );

      let pgProjId: string;

      if (existing.length > 0) {
        pgProjId = existing[0].id;
        projectMap.set(`${pgUserId}:${projDoc.id}`, pgProjId);
      } else {
        const mappedLeadId = data.leadId
          ? leadMap.get(`${pgUserId}:${data.leadId}`) || null
          : null;
        const mappedServiceTypeId = data.serviceTypeId
          ? serviceTypeMap.get(`${pgUserId}:${data.serviceTypeId}`) || null
          : null;

        const [insertedProj] = await withRetry(() =>
          db
            .insert(projects)
            .values({
              accountId: personalAccId,
              userId: pgUserId,
              title: truncateString(data.title, 255, "Projeto"),
              serviceTypeId: mappedServiceTypeId,
              leadId: mappedLeadId,
              clientName: truncateString(data.clientName, 255, "Cliente"),
              description: truncateString(data.description, 2000, null as unknown as string),
              status: truncateString(data.status, 50, "NOT_STARTED"),
              stepStatuses: Array.isArray(data.stepStatuses)
                ? (data.stepStatuses as StepStatus[])
                : [],
              customFieldValues: Array.isArray(data.customFieldValues)
                ? (data.customFieldValues as CustomFieldValue[])
                : [],
              dueDate: data.dueDate ? normalizeDateString(data.dueDate) : null,
              price: typeof data.price === "number" ? String(data.price) : null,
              firebaseId: projDoc.id,
              createdAt: parseDate(data.createdAt),
              updatedAt: parseDate(data.updatedAt),
            })
            .returning({ id: projects.id })
        );

        pgProjId = insertedProj.id;
        projectMap.set(`${pgUserId}:${projDoc.id}`, pgProjId);
        stats.projectsMigrated++;
      }

      // Subcollection: Tasks
      const tasksSnap = await projDoc.ref.collection("tasks").get();
      for (const taskDoc of tasksSnap.docs) {
        const tData = taskDoc.data();
        const existingTask = await withRetry(() =>
          db
            .select()
            .from(tasks)
            .where(eq(tasks.firebaseId, taskDoc.id))
            .limit(1)
        );

        if (existingTask.length === 0) {
          const priority: TaskPriority = ["LOW", "MEDIUM", "HIGH"].includes(tData.priority)
            ? tData.priority
            : "MEDIUM";

          await withRetry(() =>
            db.insert(tasks).values({
              projectId: pgProjId,
              title: truncateString(tData.title, 255, "Tarefa"),
              done: Boolean(tData.done),
              dueDate: tData.dueDate ? normalizeDateString(tData.dueDate) : null,
              priority,
              assignee: truncateString(tData.assignee, 255, null as unknown as string),
              description: truncateString(tData.description, 2000, null as unknown as string),
              subtasks: Array.isArray(tData.subtasks) ? (tData.subtasks as Subtask[]) : [],
              order: typeof tData.order === "number" ? tData.order : 0,
              firebaseId: taskDoc.id,
              createdAt: parseDate(tData.createdAt),
              updatedAt: parseDate(tData.updatedAt),
            })
          );
          stats.tasksMigrated++;
        }
      }
    }

    // 3.6 Suppliers
    const suppliersSnap = await userDocRef.collection("suppliers").get();
    for (const supDoc of suppliersSnap.docs) {
      const data = supDoc.data();
      const existing = await withRetry(() =>
        db
          .select()
          .from(suppliers)
          .where(eq(suppliers.firebaseId, supDoc.id))
          .limit(1)
      );

      if (existing.length === 0) {
        await withRetry(() =>
          db.insert(suppliers).values({
            accountId: personalAccId,
            userId: pgUserId,
            name: truncateString(data.name, 255, "Fornecedor"),
            contact: truncateString(data.contact, 255, null as unknown as string),
            document: truncateString(data.document, 50, null as unknown as string),
            firebaseId: supDoc.id,
            createdAt: parseDate(data.createdAt),
            updatedAt: parseDate(data.updatedAt),
          })
        );
        stats.suppliersMigrated++;
      }
    }

    // 3.7 Templates
    const templatesSnap = await userDocRef.collection("templates").get();
    for (const tplDoc of templatesSnap.docs) {
      const data = tplDoc.data();
      const existing = await withRetry(() =>
        db
          .select()
          .from(docTemplates)
          .where(eq(docTemplates.firebaseId, tplDoc.id))
          .limit(1)
      );

      if (existing.length > 0) {
        docTemplateMap.set(`${pgUserId}:${tplDoc.id}`, existing[0].id);
      } else {
        const [insertedTpl] = await withRetry(() =>
          db
            .insert(docTemplates)
            .values({
              accountId: personalAccId,
              userId: pgUserId,
              name: truncateString(data.name, 255, "Modelo"),
              description: truncateString(data.description, 1000, null as unknown as string),
              body: typeof data.body === "string" ? data.body : "",
              firebaseId: tplDoc.id,
              createdAt: parseDate(data.createdAt),
              updatedAt: parseDate(data.updatedAt),
            })
            .returning({ id: docTemplates.id })
        );

        docTemplateMap.set(`${pgUserId}:${tplDoc.id}`, insertedTpl.id);
        stats.docTemplatesMigrated++;
      }
    }

    // 3.8 Documents
    const docsSnap = await userDocRef.collection("documents").get();
    for (const dDoc of docsSnap.docs) {
      const data = dDoc.data();
      const existing = await withRetry(() =>
        db
          .select()
          .from(generatedDocuments)
          .where(eq(generatedDocuments.firebaseId, dDoc.id))
          .limit(1)
      );

      if (existing.length === 0) {
        const mappedTemplateId = data.templateId
          ? docTemplateMap.get(`${pgUserId}:${data.templateId}`) || null
          : null;

        await withRetry(() =>
          db.insert(generatedDocuments).values({
            accountId: personalAccId,
            userId: pgUserId,
            templateId: mappedTemplateId,
            templateName: truncateString(data.templateName, 255, "Documento"),
            title: truncateString(data.title, 255, "Documento"),
            values:
              data.values && typeof data.values === "object"
                ? (data.values as Record<string, string>)
                : {},
            bodyHtml: typeof data.bodyHtml === "string" ? data.bodyHtml : "",
            notes: truncateString(data.notes, 2000, null as unknown as string),
            validationCode: truncateString(data.validationCode, 64, null as unknown as string),
            firebaseId: dDoc.id,
            createdAt: parseDate(data.createdAt),
            updatedAt: parseDate(data.updatedAt),
          })
        );
        stats.generatedDocumentsMigrated++;
      }
    }

    // 3.9 Financial Goals
    const goalsSnap = await userDocRef.collection("goals").get();
    for (const gDoc of goalsSnap.docs) {
      const data = gDoc.data();
      const existing = await withRetry(() =>
        db
          .select()
          .from(financialGoals)
          .where(eq(financialGoals.firebaseId, gDoc.id))
          .limit(1)
      );

      if (existing.length === 0) {
        const category = [
          "SAVINGS",
          "INVESTMENT",
          "DEBT_PAYOFF",
          "PURCHASE",
        ].includes(data.category)
          ? data.category
          : "SAVINGS";

        await withRetry(() =>
          db.insert(financialGoals).values({
            accountId: personalAccId,
            userId: pgUserId,
            name: truncateString(data.name, 255, "Meta"),
            targetAmount: String(data.targetAmount || 0),
            currentAmount: String(data.currentAmount || 0),
            deadline: normalizeDateString(data.deadline),
            category,
            color: truncateString(data.color, 50, null as unknown as string),
            firebaseId: gDoc.id,
            createdAt: parseDate(data.createdAt),
            updatedAt: parseDate(data.updatedAt),
          })
        );
        stats.financialGoalsMigrated++;
      }
    }

    // 3.10 Budgets
    const budgetsSnap = await userDocRef.collection("budgets").get();
    for (const bDoc of budgetsSnap.docs) {
      const data = bDoc.data();
      const existing = await withRetry(() =>
        db
          .select()
          .from(budgets)
          .where(eq(budgets.firebaseId, bDoc.id))
          .limit(1)
      );

      if (existing.length === 0) {
        const mappedCatId = data.categoryId
          ? categoryMap.get(`${pgUserId}:${data.categoryId}`)
          : null;
        if (!mappedCatId) {
          console.warn(`Skipping user budget ${bDoc.id}: category not found`);
          continue;
        }

        await withRetry(() =>
          db.insert(budgets).values({
            accountId: personalAccId,
            userId: pgUserId,
            context: data.context === "BUSINESS" ? "BUSINESS" : "PERSONAL",
            year: typeof data.year === "number" ? data.year : new Date().getFullYear(),
            month: typeof data.month === "number" ? data.month : new Date().getMonth() + 1,
            categoryId: mappedCatId,
            plannedAmount: String(data.plannedAmount || 0),
            firebaseId: bDoc.id,
            createdAt: parseDate(data.createdAt),
            updatedAt: parseDate(data.updatedAt),
          })
        );
        stats.budgetsMigrated++;
      }
    }

    // 3.11 Spending Limits
    const slSnap = await userDocRef.collection("spending-limits").get();
    for (const slDoc of slSnap.docs) {
      const data = slDoc.data();
      const existing = await withRetry(() =>
        db
          .select()
          .from(spendingLimits)
          .where(eq(spendingLimits.firebaseId, slDoc.id))
          .limit(1)
      );

      if (existing.length === 0) {
        const rawCatIds: string[] = Array.isArray(data.categoryIds) ? data.categoryIds : [];
        const mappedCategoryIds = rawCatIds
          .map((id) => categoryMap.get(`${pgUserId}:${id}`))
          .filter((id): id is string => Boolean(id));

        await withRetry(() =>
          db.insert(spendingLimits).values({
            accountId: personalAccId,
            userId: pgUserId,
            context: data.context === "BUSINESS" ? "BUSINESS" : "PERSONAL",
            name: truncateString(data.name, 255, "Limite"),
            limitAmount: String(data.limitAmount || 0),
            categoryIds: mappedCategoryIds,
            month: typeof data.month === "number" ? data.month : null,
            year: typeof data.year === "number" ? data.year : null,
            firebaseId: slDoc.id,
            createdAt: parseDate(data.createdAt),
            updatedAt: parseDate(data.updatedAt),
          })
        );
        stats.spendingLimitsMigrated++;
      }
    }

    // 3.12 Sales Targets
    const stSnap = await userDocRef.collection("sales-targets").get();
    for (const stDoc of stSnap.docs) {
      const data = stDoc.data();
      const existing = await withRetry(() =>
        db
          .select()
          .from(salesTargets)
          .where(eq(salesTargets.firebaseId, stDoc.id))
          .limit(1)
      );

      if (existing.length === 0) {
        await withRetry(() =>
          db.insert(salesTargets).values({
            accountId: personalAccId,
            userId: pgUserId,
            context: data.context === "BUSINESS" ? "BUSINESS" : "PERSONAL",
            year: typeof data.year === "number" ? data.year : new Date().getFullYear(),
            month: typeof data.month === "number" ? data.month : new Date().getMonth() + 1,
            channel: truncateString(data.channel, 100, null as unknown as string),
            seller: truncateString(data.seller, 100, null as unknown as string),
            targetAmount: String(data.targetAmount || 0),
            firebaseId: stDoc.id,
            createdAt: parseDate(data.createdAt),
            updatedAt: parseDate(data.updatedAt),
          })
        );
        stats.salesTargetsMigrated++;
      }
    }

    // 3.13 Monthly Closings
    const mcSnap = await userDocRef.collection("monthly-closings").get();
    for (const mcDoc of mcSnap.docs) {
      const data = mcDoc.data();
      const existing = await withRetry(() =>
        db
          .select()
          .from(monthlyClosings)
          .where(eq(monthlyClosings.firebaseId, mcDoc.id))
          .limit(1)
      );

      if (existing.length === 0) {
        await withRetry(() =>
          db.insert(monthlyClosings).values({
            accountId: personalAccId,
            userId: pgUserId,
            context: data.context === "BUSINESS" ? "BUSINESS" : "PERSONAL",
            year: typeof data.year === "number" ? data.year : new Date().getFullYear(),
            month: typeof data.month === "number" ? data.month : new Date().getMonth() + 1,
            status: data.status === "CLOSED" ? "CLOSED" : "OPEN",
            totalIncome: String(data.totalIncome || 0),
            totalExpense: String(data.totalExpense || 0),
            totalCreditCard: String(data.totalCreditCard || 0),
            balance: String(data.balance || 0),
            openingBalance: String(data.openingBalance || 0),
            closingBalance: String(data.closingBalance || 0),
            notes: truncateString(data.notes, 1000, null as unknown as string),
            closedBy: truncateString(data.closedBy, 255, null as unknown as string),
            closedAt: data.closedAt ? parseDate(data.closedAt) : null,
            firebaseId: mcDoc.id,
            createdAt: parseDate(data.createdAt),
            updatedAt: parseDate(data.updatedAt),
          })
        );
        stats.monthlyClosingsMigrated++;
      }
    }

    // 3.14 Transactions (Batched insert)
    const txSnap = await userDocRef.collection("transactions").get();
    const userTxBatch: TransactionInsert[] = [];

    for (const txDoc of txSnap.docs) {
      if (existingTxFirebaseIds.has(txDoc.id)) {
        continue;
      }

      const data = txDoc.data();
      const mappedCatId = data.categoryId
        ? categoryMap.get(`${pgUserId}:${data.categoryId}`) || null
        : null;
      const type = ["INCOME", "EXPENSE", "CREDIT_CARD"].includes(data.type)
        ? data.type
        : "EXPENSE";
      const status = ["PENDING", "PAID"].includes(data.status)
        ? data.status
        : "PAID";

      userTxBatch.push({
        accountId: personalAccId,
        userId: pgUserId,
        categoryId: mappedCatId,
        title: truncateString(data.title, 255, "Transação"),
        amount: String(data.amount || 0),
        date: normalizeDateString(data.date),
        issueDate: data.issueDate ? normalizeDateString(data.issueDate) : null,
        type,
        status,
        context: data.context === "BUSINESS" ? "BUSINESS" : "PERSONAL",
        isFixed: Boolean(data.isFixed),
        groupId: truncateString(data.groupId, 128, null as unknown as string),
        installmentInfo: truncateString(data.installmentInfo, 50, null as unknown as string),
        endDate: data.endDate ? normalizeDateString(data.endDate) : null,
        supplierId: truncateString(data.supplierId, 128, null as unknown as string),
        supplierName: truncateString(data.supplierName, 255, null as unknown as string),
        payments: Array.isArray(data.payments) ? (data.payments as Payment[]) : [],
        tagIds: Array.isArray(data.tagIds) ? (data.tagIds as string[]) : [],
        firebaseId: txDoc.id,
        createdAt: parseDate(data.createdAt),
        updatedAt: parseDate(data.updatedAt),
      });
      existingTxFirebaseIds.add(txDoc.id);
    }

    if (userTxBatch.length > 0) {
      const insertedCount = await insertTransactionsInBatches(userTxBatch, 100);
      stats.transactionsMigrated += insertedCount;
    }
  }

  // ---------------------------------------------------------
  // 4. Migrate Business Accounts (accounts/{accountId}/*)
  // ---------------------------------------------------------
  console.log("\n[4/5] Migrating Business Accounts (accounts/{accountId}/*)...");
  const accountsSnap = await adminDb.collection("accounts").get();

  for (const accDoc of accountsSnap.docs) {
    const accData = accDoc.data();
    const existingAccounts = await withRetry(() =>
      db
        .select()
        .from(accounts)
        .where(eq(accounts.name, truncateString(accData.name, 255, "Empresa")))
        .limit(10)
    );

    let pgAccountId: string;
    const matched = existingAccounts.find((a) => a.type === "BUSINESS");

    const ownerPgId = accData.ownerId ? userMap.get(accData.ownerId) || null : null;

    if (matched) {
      pgAccountId = matched.id;
    } else {
      const [newAcc] = await withRetry(() =>
        db
          .insert(accounts)
          .values({
            name: truncateString(accData.name, 255, "Empresa"),
            type: "BUSINESS",
            ownerId: ownerPgId,
            createdAt: parseDate(accData.createdAt),
          })
          .returning({ id: accounts.id })
      );

      pgAccountId = newAcc.id;
      stats.businessAccountsMigrated++;
    }

    accountMap.set(accDoc.id, pgAccountId);

    // 4.1 Migrate Members
    const membersSnap = await accDoc.ref.collection("members").get();
    for (const memDoc of membersSnap.docs) {
      const memData = memDoc.data();
      const memberFirebaseUid = memData.uid || memDoc.id;
      const memberPgUserId = userMap.get(memberFirebaseUid);

      if (!memberPgUserId) {
        console.warn(
          `Skipping account member ${memberFirebaseUid} in account ${accDoc.id}: User not found in PG`
        );
        continue;
      }

      const existingMember = await withRetry(() =>
        db
          .select()
          .from(accountMembers)
          .where(eq(accountMembers.accountId, pgAccountId))
      );

      const isAlreadyMember = existingMember.some((m) => m.userId === memberPgUserId);
      if (!isAlreadyMember) {
        const rawRole = String(memData.role || "member").toLowerCase();
        const role = ["owner", "admin"].includes(rawRole)
          ? "admin"
          : ["viewer"].includes(rawRole)
          ? "viewer"
          : "member";

        await withRetry(() =>
          db.insert(accountMembers).values({
            accountId: pgAccountId,
            userId: memberPgUserId,
            role,
            permissions: memData.permissions || null,
            createdAt: parseDate(memData.createdAt),
          })
        );
        stats.businessMembersMigrated++;
      }
    }

    // 4.2 Categories
    const categoriesSnap = await accDoc.ref.collection("categories").get();
    for (const catDoc of categoriesSnap.docs) {
      const data = catDoc.data();
      const existing = await withRetry(() =>
        db
          .select()
          .from(categories)
          .where(eq(categories.firebaseId, catDoc.id))
          .limit(1)
      );

      if (existing.length > 0) {
        categoryMap.set(`${accDoc.id}:${catDoc.id}`, existing[0].id);
      } else {
        const section = ["RECEITA", "CUSTOS", "DESPESAS"].includes(data.section)
          ? data.section
          : "DESPESAS";
        const catUserPgId = data.userId ? userMap.get(data.userId) || null : null;

        const [insertedCat] = await withRetry(() =>
          db
            .insert(categories)
            .values({
              accountId: pgAccountId,
              userId: catUserPgId,
              name: truncateString(data.name, 100, "Sem categoria"),
              section,
              color: truncateString(data.color, 50, null as unknown as string),
              order: typeof data.order === "number" ? data.order : 0,
              isDefault: Boolean(data.isDefault),
              firebaseId: catDoc.id,
              createdAt: parseDate(data.createdAt),
              updatedAt: parseDate(data.updatedAt),
            })
            .returning({ id: categories.id })
        );

        categoryMap.set(`${accDoc.id}:${catDoc.id}`, insertedCat.id);
        stats.categoriesMigrated++;
      }
    }

    // 4.3 Lead Options
    const leadOptsSnap = await accDoc.ref.collection("lead-options").get();
    for (const optDoc of leadOptsSnap.docs) {
      const data = optDoc.data();
      const existing = await withRetry(() =>
        db
          .select()
          .from(leadOptions)
          .where(eq(leadOptions.firebaseId, optDoc.id))
          .limit(1)
      );

      if (existing.length === 0) {
        const field = ["status", "source", "service"].includes(data.field)
          ? data.field
          : "status";
        const optUserPgId = data.userId ? userMap.get(data.userId) || null : null;

        await withRetry(() =>
          db.insert(leadOptions).values({
            accountId: pgAccountId,
            userId: optUserPgId,
            field,
            value: truncateString(data.value, 100, "Opção"),
            color: truncateString(data.color, 50, null as unknown as string),
            order: typeof data.order === "number" ? data.order : 0,
            isDefault: Boolean(data.isDefault),
            firebaseId: optDoc.id,
          })
        );
        stats.leadOptionsMigrated++;
      }
    }

    // 4.4 Leads
    const leadsSnap = await accDoc.ref.collection("leads").get();
    for (const leadDoc of leadsSnap.docs) {
      const data = leadDoc.data();
      const existing = await withRetry(() =>
        db
          .select()
          .from(leads)
          .where(eq(leads.firebaseId, leadDoc.id))
          .limit(1)
      );

      if (existing.length > 0) {
        leadMap.set(`${accDoc.id}:${leadDoc.id}`, existing[0].id);
      } else {
        const leadUserPgId = data.userId ? userMap.get(data.userId) || null : null;

        const [insertedLead] = await withRetry(() =>
          db
            .insert(leads)
            .values({
              accountId: pgAccountId,
              userId: leadUserPgId,
              proposalDate: data.proposalDate
                ? normalizeDateString(data.proposalDate)
                : null,
              clientName: truncateString(data.clientName, 255, "Cliente"),
              responsible: truncateString(data.responsible, 255, null as unknown as string),
              email: truncateString(data.email, 255, null as unknown as string),
              phone: truncateString(data.phone, 50, null as unknown as string),
              service: truncateString(data.service, 100, null as unknown as string),
              status: truncateString(data.status, 50, null as unknown as string),
              description: truncateString(data.description, 2000, null as unknown as string),
              source: truncateString(data.source, 100, null as unknown as string),
              link: truncateString(data.link, 500, null as unknown as string),
              additionalField: truncateString(data.additionalField, 500, null as unknown as string),
              firebaseId: leadDoc.id,
              createdAt: parseDate(data.createdAt),
              updatedAt: parseDate(data.updatedAt),
            })
            .returning({ id: leads.id })
        );

        leadMap.set(`${accDoc.id}:${leadDoc.id}`, insertedLead.id);
        stats.leadsMigrated++;
      }
    }

    // 4.5 Service Types
    const serviceTypesSnap = await accDoc.ref.collection("service-types").get();
    for (const stDoc of serviceTypesSnap.docs) {
      const data = stDoc.data();
      const existing = await withRetry(() =>
        db
          .select()
          .from(serviceTypes)
          .where(eq(serviceTypes.firebaseId, stDoc.id))
          .limit(1)
      );

      if (existing.length > 0) {
        serviceTypeMap.set(`${accDoc.id}:${stDoc.id}`, existing[0].id);
      } else {
        const stUserPgId = data.userId ? userMap.get(data.userId) || null : null;

        const [insertedSt] = await withRetry(() =>
          db
            .insert(serviceTypes)
            .values({
              accountId: pgAccountId,
              userId: stUserPgId,
              name: truncateString(data.name, 255, "Serviço"),
              steps: Array.isArray(data.steps) ? (data.steps as ServiceTypeStep[]) : [],
              customFieldDefs: Array.isArray(data.customFieldDefs)
                ? (data.customFieldDefs as CustomFieldDef[])
                : [],
              firebaseId: stDoc.id,
              createdAt: parseDate(data.createdAt),
              updatedAt: parseDate(data.updatedAt),
            })
            .returning({ id: serviceTypes.id })
        );

        serviceTypeMap.set(`${accDoc.id}:${stDoc.id}`, insertedSt.id);
        stats.serviceTypesMigrated++;
      }
    }

    // 4.6 Projects & Tasks
    const projectsSnap = await accDoc.ref.collection("projects").get();
    for (const projDoc of projectsSnap.docs) {
      const data = projDoc.data();
      const existing = await withRetry(() =>
        db
          .select()
          .from(projects)
          .where(eq(projects.firebaseId, projDoc.id))
          .limit(1)
      );

      let pgProjId: string;

      if (existing.length > 0) {
        pgProjId = existing[0].id;
        projectMap.set(`${accDoc.id}:${projDoc.id}`, pgProjId);
      } else {
        const projUserPgId = data.userId ? userMap.get(data.userId) || null : null;
        const mappedLeadId = data.leadId
          ? leadMap.get(`${accDoc.id}:${data.leadId}`) || null
          : null;
        const mappedServiceTypeId = data.serviceTypeId
          ? serviceTypeMap.get(`${accDoc.id}:${data.serviceTypeId}`) || null
          : null;

        const [insertedProj] = await withRetry(() =>
          db
            .insert(projects)
            .values({
              accountId: pgAccountId,
              userId: projUserPgId,
              title: truncateString(data.title, 255, "Projeto"),
              serviceTypeId: mappedServiceTypeId,
              leadId: mappedLeadId,
              clientName: truncateString(data.clientName, 255, "Cliente"),
              description: truncateString(data.description, 2000, null as unknown as string),
              status: truncateString(data.status, 50, "NOT_STARTED"),
              stepStatuses: Array.isArray(data.stepStatuses)
                ? (data.stepStatuses as StepStatus[])
                : [],
              customFieldValues: Array.isArray(data.customFieldValues)
                ? (data.customFieldValues as CustomFieldValue[])
                : [],
              dueDate: data.dueDate ? normalizeDateString(data.dueDate) : null,
              price: typeof data.price === "number" ? String(data.price) : null,
              firebaseId: projDoc.id,
              createdAt: parseDate(data.createdAt),
              updatedAt: parseDate(data.updatedAt),
            })
            .returning({ id: projects.id })
        );

        pgProjId = insertedProj.id;
        projectMap.set(`${accDoc.id}:${projDoc.id}`, pgProjId);
        stats.projectsMigrated++;
      }

      // Subcollection: Tasks
      const tasksSnap = await projDoc.ref.collection("tasks").get();
      for (const taskDoc of tasksSnap.docs) {
        const tData = taskDoc.data();
        const existingTask = await withRetry(() =>
          db
            .select()
            .from(tasks)
            .where(eq(tasks.firebaseId, taskDoc.id))
            .limit(1)
        );

        if (existingTask.length === 0) {
          const priority: TaskPriority = ["LOW", "MEDIUM", "HIGH"].includes(tData.priority)
            ? tData.priority
            : "MEDIUM";

          await withRetry(() =>
            db.insert(tasks).values({
              projectId: pgProjId,
              title: truncateString(tData.title, 255, "Tarefa"),
              done: Boolean(tData.done),
              dueDate: tData.dueDate ? normalizeDateString(tData.dueDate) : null,
              priority,
              assignee: truncateString(tData.assignee, 255, null as unknown as string),
              description: truncateString(tData.description, 2000, null as unknown as string),
              subtasks: Array.isArray(tData.subtasks) ? (tData.subtasks as Subtask[]) : [],
              order: typeof tData.order === "number" ? tData.order : 0,
              firebaseId: taskDoc.id,
              createdAt: parseDate(tData.createdAt),
              updatedAt: parseDate(tData.updatedAt),
            })
          );
          stats.tasksMigrated++;
        }
      }
    }

    // 4.7 Suppliers
    const suppliersSnap = await accDoc.ref.collection("suppliers").get();
    for (const supDoc of suppliersSnap.docs) {
      const data = supDoc.data();
      const existing = await withRetry(() =>
        db
          .select()
          .from(suppliers)
          .where(eq(suppliers.firebaseId, supDoc.id))
          .limit(1)
      );

      if (existing.length === 0) {
        const supUserPgId = data.userId ? userMap.get(data.userId) || null : null;

        await withRetry(() =>
          db.insert(suppliers).values({
            accountId: pgAccountId,
            userId: supUserPgId,
            name: truncateString(data.name, 255, "Fornecedor"),
            contact: truncateString(data.contact, 255, null as unknown as string),
            document: truncateString(data.document, 50, null as unknown as string),
            firebaseId: supDoc.id,
            createdAt: parseDate(data.createdAt),
            updatedAt: parseDate(data.updatedAt),
          })
        );
        stats.suppliersMigrated++;
      }
    }

    // 4.8 Templates
    const templatesSnap = await accDoc.ref.collection("templates").get();
    for (const tplDoc of templatesSnap.docs) {
      const data = tplDoc.data();
      const existing = await withRetry(() =>
        db
          .select()
          .from(docTemplates)
          .where(eq(docTemplates.firebaseId, tplDoc.id))
          .limit(1)
      );

      if (existing.length > 0) {
        docTemplateMap.set(`${accDoc.id}:${tplDoc.id}`, existing[0].id);
      } else {
        const tplUserPgId = data.userId ? userMap.get(data.userId) || null : null;

        const [insertedTpl] = await withRetry(() =>
          db
            .insert(docTemplates)
            .values({
              accountId: pgAccountId,
              userId: tplUserPgId,
              name: truncateString(data.name, 255, "Modelo"),
              description: truncateString(data.description, 1000, null as unknown as string),
              body: typeof data.body === "string" ? data.body : "",
              firebaseId: tplDoc.id,
              createdAt: parseDate(data.createdAt),
              updatedAt: parseDate(data.updatedAt),
            })
            .returning({ id: docTemplates.id })
        );

        docTemplateMap.set(`${accDoc.id}:${tplDoc.id}`, insertedTpl.id);
        stats.docTemplatesMigrated++;
      }
    }

    // 4.9 Documents
    const docsSnap = await accDoc.ref.collection("documents").get();
    for (const dDoc of docsSnap.docs) {
      const data = dDoc.data();
      const existing = await withRetry(() =>
        db
          .select()
          .from(generatedDocuments)
          .where(eq(generatedDocuments.firebaseId, dDoc.id))
          .limit(1)
      );

      if (existing.length === 0) {
        const dUserPgId = data.userId ? userMap.get(data.userId) || null : null;
        const mappedTemplateId = data.templateId
          ? docTemplateMap.get(`${accDoc.id}:${data.templateId}`) || null
          : null;

        await withRetry(() =>
          db.insert(generatedDocuments).values({
            accountId: pgAccountId,
            userId: dUserPgId,
            templateId: mappedTemplateId,
            templateName: truncateString(data.templateName, 255, "Documento"),
            title: truncateString(data.title, 255, "Documento"),
            values:
              data.values && typeof data.values === "object"
                ? (data.values as Record<string, string>)
                : {},
            bodyHtml: typeof data.bodyHtml === "string" ? data.bodyHtml : "",
            notes: truncateString(data.notes, 2000, null as unknown as string),
            validationCode: truncateString(data.validationCode, 64, null as unknown as string),
            firebaseId: dDoc.id,
            createdAt: parseDate(data.createdAt),
            updatedAt: parseDate(data.updatedAt),
          })
        );
        stats.generatedDocumentsMigrated++;
      }
    }

    // 4.10 Financial Goals
    const goalsSnap = await accDoc.ref.collection("goals").get();
    for (const gDoc of goalsSnap.docs) {
      const data = gDoc.data();
      const existing = await withRetry(() =>
        db
          .select()
          .from(financialGoals)
          .where(eq(financialGoals.firebaseId, gDoc.id))
          .limit(1)
      );

      if (existing.length === 0) {
        const gUserPgId = data.userId ? userMap.get(data.userId) || null : null;
        const category = [
          "SAVINGS",
          "INVESTMENT",
          "DEBT_PAYOFF",
          "PURCHASE",
        ].includes(data.category)
          ? data.category
          : "SAVINGS";

        await withRetry(() =>
          db.insert(financialGoals).values({
            accountId: pgAccountId,
            userId: gUserPgId,
            name: truncateString(data.name, 255, "Meta"),
            targetAmount: String(data.targetAmount || 0),
            currentAmount: String(data.currentAmount || 0),
            deadline: normalizeDateString(data.deadline),
            category,
            color: truncateString(data.color, 50, null as unknown as string),
            firebaseId: gDoc.id,
            createdAt: parseDate(data.createdAt),
            updatedAt: parseDate(data.updatedAt),
          })
        );
        stats.financialGoalsMigrated++;
      }
    }

    // 4.11 Budgets
    const budgetsSnap = await accDoc.ref.collection("budgets").get();
    for (const bDoc of budgetsSnap.docs) {
      const data = bDoc.data();
      const existing = await withRetry(() =>
        db
          .select()
          .from(budgets)
          .where(eq(budgets.firebaseId, bDoc.id))
          .limit(1)
      );

      if (existing.length === 0) {
        const mappedCatId = data.categoryId
          ? categoryMap.get(`${accDoc.id}:${data.categoryId}`)
          : null;
        if (!mappedCatId) {
          console.warn(`Skipping acc budget ${bDoc.id}: category not found`);
          continue;
        }
        const bUserPgId = data.userId ? userMap.get(data.userId) || null : null;

        await withRetry(() =>
          db.insert(budgets).values({
            accountId: pgAccountId,
            userId: bUserPgId,
            context: data.context === "PERSONAL" ? "PERSONAL" : "BUSINESS",
            year: typeof data.year === "number" ? data.year : new Date().getFullYear(),
            month: typeof data.month === "number" ? data.month : new Date().getMonth() + 1,
            categoryId: mappedCatId,
            plannedAmount: String(data.plannedAmount || 0),
            firebaseId: bDoc.id,
            createdAt: parseDate(data.createdAt),
            updatedAt: parseDate(data.updatedAt),
          })
        );
        stats.budgetsMigrated++;
      }
    }

    // 4.12 Spending Limits
    const slSnap = await accDoc.ref.collection("spending-limits").get();
    for (const slDoc of slSnap.docs) {
      const data = slDoc.data();
      const existing = await withRetry(() =>
        db
          .select()
          .from(spendingLimits)
          .where(eq(spendingLimits.firebaseId, slDoc.id))
          .limit(1)
      );

      if (existing.length === 0) {
        const rawCatIds: string[] = Array.isArray(data.categoryIds) ? data.categoryIds : [];
        const mappedCategoryIds = rawCatIds
          .map((id) => categoryMap.get(`${accDoc.id}:${id}`))
          .filter((id): id is string => Boolean(id));
        const slUserPgId = data.userId ? userMap.get(data.userId) || null : null;

        await withRetry(() =>
          db.insert(spendingLimits).values({
            accountId: pgAccountId,
            userId: slUserPgId,
            context: data.context === "PERSONAL" ? "PERSONAL" : "BUSINESS",
            name: truncateString(data.name, 255, "Limite"),
            limitAmount: String(data.limitAmount || 0),
            categoryIds: mappedCategoryIds,
            month: typeof data.month === "number" ? data.month : null,
            year: typeof data.year === "number" ? data.year : null,
            firebaseId: slDoc.id,
            createdAt: parseDate(data.createdAt),
            updatedAt: parseDate(data.updatedAt),
          })
        );
        stats.spendingLimitsMigrated++;
      }
    }

    // 4.13 Sales Targets
    const stSnap = await accDoc.ref.collection("sales-targets").get();
    for (const stDoc of stSnap.docs) {
      const data = stDoc.data();
      const existing = await withRetry(() =>
        db
          .select()
          .from(salesTargets)
          .where(eq(salesTargets.firebaseId, stDoc.id))
          .limit(1)
      );

      if (existing.length === 0) {
        const stUserPgId = data.userId ? userMap.get(data.userId) || null : null;

        await withRetry(() =>
          db.insert(salesTargets).values({
            accountId: pgAccountId,
            userId: stUserPgId,
            context: data.context === "PERSONAL" ? "PERSONAL" : "BUSINESS",
            year: typeof data.year === "number" ? data.year : new Date().getFullYear(),
            month: typeof data.month === "number" ? data.month : new Date().getMonth() + 1,
            channel: truncateString(data.channel, 100, null as unknown as string),
            seller: truncateString(data.seller, 100, null as unknown as string),
            targetAmount: String(data.targetAmount || 0),
            firebaseId: stDoc.id,
            createdAt: parseDate(data.createdAt),
            updatedAt: parseDate(data.updatedAt),
          })
        );
        stats.salesTargetsMigrated++;
      }
    }

    // 4.14 Monthly Closings
    const mcSnap = await accDoc.ref.collection("monthly-closings").get();
    for (const mcDoc of mcSnap.docs) {
      const data = mcDoc.data();
      const existing = await withRetry(() =>
        db
          .select()
          .from(monthlyClosings)
          .where(eq(monthlyClosings.firebaseId, mcDoc.id))
          .limit(1)
      );

      if (existing.length === 0) {
        const mcUserPgId = data.userId ? userMap.get(data.userId) || null : null;

        await withRetry(() =>
          db.insert(monthlyClosings).values({
            accountId: pgAccountId,
            userId: mcUserPgId,
            context: data.context === "PERSONAL" ? "PERSONAL" : "BUSINESS",
            year: typeof data.year === "number" ? data.year : new Date().getFullYear(),
            month: typeof data.month === "number" ? data.month : new Date().getMonth() + 1,
            status: data.status === "CLOSED" ? "CLOSED" : "OPEN",
            totalIncome: String(data.totalIncome || 0),
            totalExpense: String(data.totalExpense || 0),
            totalCreditCard: String(data.totalCreditCard || 0),
            balance: String(data.balance || 0),
            openingBalance: String(data.openingBalance || 0),
            closingBalance: String(data.closingBalance || 0),
            notes: truncateString(data.notes, 1000, null as unknown as string),
            closedBy: truncateString(data.closedBy, 255, null as unknown as string),
            closedAt: data.closedAt ? parseDate(data.closedAt) : null,
            firebaseId: mcDoc.id,
            createdAt: parseDate(data.createdAt),
            updatedAt: parseDate(data.updatedAt),
          })
        );
        stats.monthlyClosingsMigrated++;
      }
    }

    // 4.15 Transactions (Batched insert)
    const txSnap = await accDoc.ref.collection("transactions").get();
    const accTxBatch: TransactionInsert[] = [];

    for (const txDoc of txSnap.docs) {
      if (existingTxFirebaseIds.has(txDoc.id)) {
        continue;
      }

      const data = txDoc.data();
      const txUserPgId = data.userId ? userMap.get(data.userId) || null : null;
      const mappedCatId = data.categoryId
        ? categoryMap.get(`${accDoc.id}:${data.categoryId}`) || null
        : null;
      const type = ["INCOME", "EXPENSE", "CREDIT_CARD"].includes(data.type)
        ? data.type
        : "EXPENSE";
      const status = ["PENDING", "PAID"].includes(data.status)
        ? data.status
        : "PAID";

      accTxBatch.push({
        accountId: pgAccountId,
        userId: txUserPgId,
        categoryId: mappedCatId,
        title: truncateString(data.title, 255, "Transação"),
        amount: String(data.amount || 0),
        date: normalizeDateString(data.date),
        issueDate: data.issueDate ? normalizeDateString(data.issueDate) : null,
        type,
        status,
        context: data.context === "PERSONAL" ? "PERSONAL" : "BUSINESS",
        isFixed: Boolean(data.isFixed),
        groupId: truncateString(data.groupId, 128, null as unknown as string),
        installmentInfo: truncateString(data.installmentInfo, 50, null as unknown as string),
        endDate: data.endDate ? normalizeDateString(data.endDate) : null,
        supplierId: truncateString(data.supplierId, 128, null as unknown as string),
        supplierName: truncateString(data.supplierName, 255, null as unknown as string),
        payments: Array.isArray(data.payments) ? (data.payments as Payment[]) : [],
        tagIds: Array.isArray(data.tagIds) ? (data.tagIds as string[]) : [],
        firebaseId: txDoc.id,
        createdAt: parseDate(data.createdAt),
        updatedAt: parseDate(data.updatedAt),
      });
      existingTxFirebaseIds.add(txDoc.id);
    }

    if (accTxBatch.length > 0) {
      const insertedCount = await insertTransactionsInBatches(accTxBatch, 100);
      stats.transactionsMigrated += insertedCount;
    }
  }

  // ---------------------------------------------------------
  // 5. Final Summary
  // ---------------------------------------------------------
  console.log("\n================ MIGRATION SUMMARY ================");
  console.log(`Auth Users Migrated:             ${stats.authUsersMigrated}`);
  console.log(`Auth Users Skipped (Existing):    ${stats.authUsersSkipped}`);
  console.log(`Personal Accounts Created:       ${stats.personalAccountsCreated}`);
  console.log(`Business Accounts Migrated:      ${stats.businessAccountsMigrated}`);
  console.log(`Business Account Members:        ${stats.businessMembersMigrated}`);
  console.log(`Categories Migrated:             ${stats.categoriesMigrated}`);
  console.log(`Transactions Migrated:           ${stats.transactionsMigrated}`);
  console.log(`Budgets Migrated:                ${stats.budgetsMigrated}`);
  console.log(`Spending Limits Migrated:        ${stats.spendingLimitsMigrated}`);
  console.log(`Sales Targets Migrated:          ${stats.salesTargetsMigrated}`);
  console.log(`Financial Goals Migrated:        ${stats.financialGoalsMigrated}`);
  console.log(`Monthly Closings Migrated:       ${stats.monthlyClosingsMigrated}`);
  console.log(`Leads Migrated:                  ${stats.leadsMigrated}`);
  console.log(`Lead Options Migrated:           ${stats.leadOptionsMigrated}`);
  console.log(`Service Types Migrated:          ${stats.serviceTypesMigrated}`);
  console.log(`Projects Migrated:               ${stats.projectsMigrated}`);
  console.log(`Tasks Migrated:                  ${stats.tasksMigrated}`);
  console.log(`Suppliers Migrated:              ${stats.suppliersMigrated}`);
  console.log(`Document Templates Migrated:     ${stats.docTemplatesMigrated}`);
  console.log(`Generated Documents Migrated:    ${stats.generatedDocumentsMigrated}`);
  console.log("===================================================\n");

  process.exit(0);
}

main().catch((err) => {
  console.error("Migration failed with error:", err);
  process.exit(1);
});
