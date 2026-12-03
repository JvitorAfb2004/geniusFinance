import { describe, expect, it } from "vitest";
import {
  isIsoDate,
  isValidEmail,
  normalizeEmail,
  requireDate,
  requireEmail,
  requireOneOf,
  requirePositiveAmount,
  requireText,
} from "./validation";

describe("validation", () => {
  it("normalizes and validates emails", () => {
    expect(normalizeEmail("  User@Example.COM ")).toBe("user@example.com");
    expect(isValidEmail("user@example.com")).toBe(true);
    expect(isValidEmail("user@example")).toBe(false);
    expect(isValidEmail("user @example.com")).toBe(false);
    expect(() => requireEmail("invalido")).toThrow("Informe um email válido.");
  });

  it("validates ISO dates without accepting impossible days", () => {
    expect(isIsoDate("2026-12-31")).toBe(true);
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("31/12/2026")).toBe(false);
    expect(() => requireDate("")).toThrow("a data deve estar no formato AAAA-MM-DD.");
  });

  it("requires non-empty text and respects the max length", () => {
    expect(requireText("  Receita  ", "uma descrição")).toBe("Receita");
    expect(() => requireText("   ", "uma descrição")).toThrow("Informe uma descrição.");
    expect(() => requireText("x".repeat(4), "um nome", 3)).toThrow("um nome deve ter no máximo 3 caracteres.");
  });

  it("requires positive finite amounts", () => {
    expect(requirePositiveAmount("12.5")).toBe(12.5);
    expect(() => requirePositiveAmount("0")).toThrow("deve ser um número maior que zero");
    expect(() => requirePositiveAmount("abc")).toThrow("deve ser um número maior que zero");
  });

  it("requires a value from a known set", () => {
    expect(requireOneOf("INCOME", ["INCOME", "EXPENSE"] as const, "tipo")).toBe("INCOME");
    expect(() => requireOneOf("OTHER", ["INCOME", "EXPENSE"] as const, "tipo")).toThrow(
      "tipo inválido. Use um destes valores: INCOME, EXPENSE.",
    );
  });
});
