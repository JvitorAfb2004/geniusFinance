/**
 * Error whose message is safe to show to the end user.
 * Anything else is treated as internal and replaced by a generic message.
 *
 * Usage: throw new PublicError("Informe um email válido.", 400);
 */
export class PublicError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "PublicError";
    this.status = status;
  }
}

export function isPublicError(error: unknown): error is PublicError {
  return error instanceof PublicError;
}

/** PostgreSQL unique_violation (23505); Drizzle may wrap the driver error in `cause`. */
export function isUniqueViolation(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  if ("code" in error && (error as { code?: unknown }).code === "23505") return true;
  return "cause" in error && isUniqueViolation((error as { cause?: unknown }).cause);
}
