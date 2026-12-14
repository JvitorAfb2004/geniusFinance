import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "~/db/index.server";
import { passwordResetTokens, users } from "~/db/schema/users";
import { hashPassword } from "~/services/auth-direct.server";
import {
  RESET_TOKEN_TTL_MS,
  generateResetToken,
  hashResetToken,
  isResetTokenUsable,
} from "./passwordResetTokens";

export async function createPasswordResetToken(userId: string): Promise<string> {
  const rawToken = generateResetToken();
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(passwordResetTokens)
      .set({ usedAt: now })
      .where(and(eq(passwordResetTokens.userId, userId), isNull(passwordResetTokens.usedAt)));
    await tx.insert(passwordResetTokens).values({
      userId,
      tokenHash: hashResetToken(rawToken),
      expiresAt: new Date(now.getTime() + RESET_TOKEN_TTL_MS),
    });
  });
  return rawToken;
}

export async function hasRecentResetToken(userId: string, windowMs = 60_000): Promise<boolean> {
  const cutoff = new Date(Date.now() - windowMs);
  const [recent] = await db
    .select({ id: passwordResetTokens.id })
    .from(passwordResetTokens)
    .where(and(eq(passwordResetTokens.userId, userId), gt(passwordResetTokens.createdAt, cutoff)))
    .limit(1);
  return Boolean(recent);
}

export async function findValidResetToken(rawToken: string) {
  const [token] = await db
    .select()
    .from(passwordResetTokens)
    .where(eq(passwordResetTokens.tokenHash, hashResetToken(rawToken)))
    .limit(1);
  if (!token || !isResetTokenUsable(token)) return null;
  return token;
}

export async function resetPasswordWithToken(rawToken: string, newPassword: string): Promise<boolean> {
  const token = await findValidResetToken(rawToken);
  if (!token) return false;

  const passwordHash = await hashPassword(newPassword);
  const now = new Date();
  return db.transaction(async (tx) => {
    const consumed = await tx
      .update(passwordResetTokens)
      .set({ usedAt: now })
      .where(and(eq(passwordResetTokens.tokenHash, token.tokenHash), isNull(passwordResetTokens.usedAt)))
      .returning({ id: passwordResetTokens.id });
    if (consumed.length === 0) return false;

    await tx
      .update(passwordResetTokens)
      .set({ usedAt: now })
      .where(and(eq(passwordResetTokens.userId, token.userId), isNull(passwordResetTokens.usedAt)));
    await tx
      .update(users)
      .set({ passwordHash, updatedAt: now })
      .where(eq(users.id, token.userId));
    return true;
  });
}
