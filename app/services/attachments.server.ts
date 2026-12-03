import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { and, desc, eq } from "drizzle-orm";
import { db } from "../db/index.server";
import { transactionAttachments } from "../db/schema";
import { PublicError } from "../lib/errors";
import { validateUpload } from "../lib/uploadValidation";

const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(process.cwd(), "uploads");

export interface AttachmentRecord {
  id: string;
  transactionRef: string;
  filename: string;
  mimeType: string;
  size: number;
  createdAt: string;
}

function serialize(row: typeof transactionAttachments.$inferSelect): AttachmentRecord {
  return {
    id: row.id,
    transactionRef: row.transactionRef,
    filename: row.filename,
    mimeType: row.mimeType,
    size: row.size,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listAttachments(accountId: string, transactionRef: string): Promise<AttachmentRecord[]> {
  const rows = await db
    .select()
    .from(transactionAttachments)
    .where(and(eq(transactionAttachments.accountId, accountId), eq(transactionAttachments.transactionRef, transactionRef)))
    .orderBy(desc(transactionAttachments.createdAt));
  return rows.map(serialize);
}

export async function saveAttachment(
  accountId: string,
  transactionRef: string,
  file: File,
): Promise<AttachmentRecord> {
  const buffer = Buffer.from(await file.arrayBuffer());
  const validation = validateUpload(file, new Uint8Array(buffer));
  if (!validation.ok) throw new PublicError(validation.error, 400);

  const safeName = file.name.replace(/[^\w.\-]+/g, "_").slice(-120) || "arquivo";
  const storedName = `${crypto.randomUUID()}-${safeName}`;
  const directory = path.join(UPLOAD_DIR, accountId);
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, storedName), buffer);

  const [row] = await db
    .insert(transactionAttachments)
    .values({
      accountId,
      transactionRef,
      filename: file.name || safeName,
      path: `${accountId}/${storedName}`,
      mimeType: validation.mimeType,
      size: buffer.length,
    })
    .returning();
  return serialize(row);
}

export async function readAttachment(
  accountId: string,
  id: string,
): Promise<{ filename: string; mimeType: string; content: Uint8Array } | null> {
  const [row] = await db
    .select()
    .from(transactionAttachments)
    .where(and(eq(transactionAttachments.id, id), eq(transactionAttachments.accountId, accountId)))
    .limit(1);
  if (!row) return null;
  const fullPath = path.join(UPLOAD_DIR, row.path);
  const resolved = path.resolve(fullPath);
  const root = path.resolve(UPLOAD_DIR);
  const relative = path.relative(root, resolved);
  if (relative.startsWith("..") || path.isAbsolute(relative)) return null;
  const buffer = await readFile(resolved);
  return { filename: row.filename, mimeType: row.mimeType, content: new Uint8Array(buffer) };
}

export async function deleteAttachment(accountId: string, id: string): Promise<boolean> {
  const [row] = await db
    .select()
    .from(transactionAttachments)
    .where(and(eq(transactionAttachments.id, id), eq(transactionAttachments.accountId, accountId)))
    .limit(1);
  if (!row) return false;
  await db.delete(transactionAttachments).where(and(eq(transactionAttachments.id, id), eq(transactionAttachments.accountId, accountId)));
  const fullPath = path.join(UPLOAD_DIR, row.path);
  await unlink(fullPath).catch(() => {});
  return true;
}
