import { PublicError } from "./errors";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Normalizes user input before storing/comparing emails. */
export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function isValidEmail(value: string): boolean {
  return EMAIL_PATTERN.test(normalizeEmail(value));
}

export function isIsoDate(value: string): boolean {
  if (!ISO_DATE_PATTERN.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function requireText(value: unknown, field: string, maxLength = 255): string {
  const text = String(value ?? "").trim();
  if (!text) throw new PublicError(`Informe ${field}.`);
  if (text.length > maxLength) throw new PublicError(`${field} deve ter no máximo ${maxLength} caracteres.`);
  return text;
}

export function requireEmail(value: unknown): string {
  const email = normalizeEmail(String(value ?? ""));
  if (!isValidEmail(email)) throw new PublicError("Informe um email válido.");
  return email;
}

export function requirePositiveAmount(value: unknown, field = "um valor"): number {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new PublicError(`${field} deve ser um número maior que zero.`);
  }
  return amount;
}

export function requireDate(value: unknown, field = "a data"): string {
  const date = String(value ?? "");
  if (!isIsoDate(date)) throw new PublicError(`${field} deve estar no formato AAAA-MM-DD.`);
  return date;
}

export function requireOneOf<T extends string>(value: unknown, allowed: readonly T[], field: string): T {
  const text = String(value ?? "");
  if (!allowed.includes(text as T)) {
    throw new PublicError(`${field} inválido. Use um destes valores: ${allowed.join(", ")}.`);
  }
  return text as T;
}
