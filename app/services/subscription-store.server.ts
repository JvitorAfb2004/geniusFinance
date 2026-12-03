import { desc, eq } from "drizzle-orm";
import { db } from "../db/index.server";
import { billingHistory, processedWebhookEvents, subscriptions } from "../db/schema";

export interface SubscriptionRecord {
  id: string;
  userEmail?: string;
  status?: string;
  paymentMethod?: "CARD" | "PIX" | string;
  items?: unknown[];
  totalAmount?: number;
  abacateCustomerId?: string;
  abacateSubscriptionId?: string;
  pendingPix?: {
    id?: string;
    brCode?: string;
    brCodeBase64?: string;
    expiresAt?: string;
  } | null;
  currentPeriodStart?: string;
  currentPeriodEnd?: string;
  canceledAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

type SubscriptionRow = typeof subscriptions.$inferSelect;

function iso(value: Date | null): string | undefined {
  return value ? value.toISOString() : undefined;
}

function serialize(row: SubscriptionRow): SubscriptionRecord {
  return {
    id: row.id,
    userEmail: row.userEmail,
    status: row.status,
    paymentMethod: row.paymentMethod ?? undefined,
    items: row.items ?? undefined,
    totalAmount: row.totalAmount === null ? undefined : Number(row.totalAmount),
    abacateCustomerId: row.abacateCustomerId ?? undefined,
    abacateSubscriptionId: row.abacateSubscriptionId ?? undefined,
    pendingPix: (row.pendingPix as SubscriptionRecord["pendingPix"]) ?? null,
    currentPeriodStart: iso(row.currentPeriodStart),
    currentPeriodEnd: iso(row.currentPeriodEnd),
    canceledAt: iso(row.canceledAt),
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  };
}

function toDate(value: unknown): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date;
}

function toValues(data: Record<string, unknown>) {
  const values: Partial<typeof subscriptions.$inferInsert> = { updatedAt: new Date() };
  if (data.status !== undefined) values.status = String(data.status);
  if (data.paymentMethod !== undefined) values.paymentMethod = data.paymentMethod ? String(data.paymentMethod) : null;
  if (data.items !== undefined) values.items = data.items as unknown[];
  if (data.totalAmount !== undefined) values.totalAmount = String(data.totalAmount);
  if (data.abacateCustomerId !== undefined) values.abacateCustomerId = data.abacateCustomerId ? String(data.abacateCustomerId) : null;
  if (data.abacateSubscriptionId !== undefined) values.abacateSubscriptionId = data.abacateSubscriptionId ? String(data.abacateSubscriptionId) : null;
  if (data.pendingPix !== undefined) values.pendingPix = data.pendingPix as Record<string, unknown> | null;
  if (data.currentPeriodStart !== undefined) values.currentPeriodStart = toDate(data.currentPeriodStart);
  if (data.currentPeriodEnd !== undefined) values.currentPeriodEnd = toDate(data.currentPeriodEnd);
  if (data.canceledAt !== undefined) values.canceledAt = toDate(data.canceledAt);
  return values;
}

export async function getSubscriptionByEmail(email: string): Promise<SubscriptionRecord | null> {
  if (!email) return null;
  const [row] = await db
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.userEmail, email.toLowerCase().trim()))
    .limit(1);
  return row ? serialize(row) : null;
}

export async function setSubscriptionByEmail(email: string, data: Record<string, unknown>): Promise<string> {
  if (!email) throw new Error("email obrigatório");
  const normalized = email.toLowerCase().trim();
  const values = toValues(data);
  const [row] = await db
    .insert(subscriptions)
    .values({ userEmail: normalized, ...values })
    .onConflictDoUpdate({ target: subscriptions.userEmail, set: values })
    .returning({ id: subscriptions.id });
  return row.id;
}

export async function addBillingHistory(entry: Record<string, unknown>): Promise<string> {
  const [row] = await db
    .insert(billingHistory)
    .values({ data: entry, createdAt: toDate(entry.createdAt) ?? new Date() })
    .returning({ id: billingHistory.id });
  return row.id;
}

export async function isWebhookEventProcessed(eventId: string): Promise<boolean> {
  if (!eventId) return false;
  const [row] = await db
    .select({ id: processedWebhookEvents.id })
    .from(processedWebhookEvents)
    .where(eq(processedWebhookEvents.id, eventId))
    .limit(1);
  return Boolean(row);
}

/** Applies the subscription change and its billing entry atomically. */
export async function applySubscriptionEvent(
  email: string,
  data: Record<string, unknown>,
  billingEntry: Record<string, unknown>,
): Promise<void> {
  const normalized = email.toLowerCase().trim();
  const values = toValues(data);
  await db.transaction(async (tx) => {
    await tx
      .insert(subscriptions)
      .values({ userEmail: normalized, ...values })
      .onConflictDoUpdate({ target: subscriptions.userEmail, set: values });
    await tx.insert(billingHistory).values({
      data: billingEntry,
      createdAt: toDate(billingEntry.createdAt) ?? new Date(),
    });
  });
}

export async function markWebhookEventProcessed(eventId: string): Promise<boolean> {
  if (!eventId) return false;
  const inserted = await db
    .insert(processedWebhookEvents)
    .values({ id: eventId })
    .onConflictDoNothing()
    .returning({ id: processedWebhookEvents.id });
  return inserted.length > 0;
}

export async function getAllSubscriptions(): Promise<SubscriptionRecord[]> {
  const rows = await db.select().from(subscriptions).orderBy(desc(subscriptions.updatedAt));
  return rows.map(serialize);
}
