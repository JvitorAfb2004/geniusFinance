import { describe, expect, it } from "vitest";
import { generateResetToken, hashResetToken, isResetTokenUsable } from "./passwordResetTokens";
import { getPublicOrigin } from "./publicOrigin";

describe("password reset token helpers", () => {
  it("hashes tokens deterministically and never stores the raw token", () => {
    const raw = generateResetToken();
    expect(raw).toHaveLength(64);
    expect(hashResetToken(raw)).toBe(hashResetToken(raw));
    expect(hashResetToken(raw)).toHaveLength(64);
    expect(hashResetToken(raw)).not.toBe(raw);
  });

  it("accepts only unused, non-expired tokens", () => {
    const now = new Date("2026-12-14T12:00:00Z");
    const future = new Date("2026-12-14T13:00:00Z");
    const past = new Date("2026-12-14T11:00:00Z");
    expect(isResetTokenUsable({ usedAt: null, expiresAt: future }, now)).toBe(true);
    expect(isResetTokenUsable({ usedAt: now, expiresAt: future }, now)).toBe(false);
    expect(isResetTokenUsable({ usedAt: null, expiresAt: past }, now)).toBe(false);
  });
});

describe("getPublicOrigin", () => {
  it("prefers reverse-proxy forwarded headers", () => {
    const request = new Request("http://internal:3000/forgot-password", {
      headers: {
        "x-forwarded-proto": "https",
        "x-forwarded-host": "financeiro.example.com",
      },
    });
    expect(getPublicOrigin(request)).toBe("https://financeiro.example.com");
  });

  it("falls back to the request origin", () => {
    const request = new Request("http://localhost:3000/forgot-password");
    expect(getPublicOrigin(request)).toBe("http://localhost:3000");
  });
});
