import { createHash, randomBytes } from "node:crypto";

export const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

export function hashResetToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

export function generateResetToken(): string {
  return randomBytes(32).toString("hex");
}

export function isResetTokenUsable(
  token: { usedAt: Date | null; expiresAt: Date },
  now: Date = new Date(),
): boolean {
  return !token.usedAt && token.expiresAt.getTime() > now.getTime();
}
