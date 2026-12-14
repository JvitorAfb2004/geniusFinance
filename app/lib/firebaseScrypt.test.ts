import { describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import {
  computeFirebaseScryptHash,
  encodeFirebaseScryptHash,
  isFirebaseScryptHash,
  verifyFirebaseScryptPassword,
} from "./firebaseScrypt.server";

const config = {
  memCost: 12,
  rounds: 8,
  signerKeyB64: randomBytes(64).toString("base64"),
  saltSeparatorB64: "Bw==",
};
const saltB64 = randomBytes(10).toString("base64");

function makeEncoded(password: string): string {
  const hash = computeFirebaseScryptHash(password, saltB64, config);
  return encodeFirebaseScryptHash(config, saltB64, hash);
}

describe("firebaseScrypt password verification", () => {
  it("accepts the correct password for an encoded Firebase hash", () => {
    const encoded = makeEncoded("MinhaSenhaForte!123");
    expect(isFirebaseScryptHash(encoded)).toBe(true);
    expect(verifyFirebaseScryptPassword("MinhaSenhaForte!123", encoded)).toBe(true);
  });

  it("rejects a wrong password", () => {
    const encoded = makeEncoded("MinhaSenhaForte!123");
    expect(verifyFirebaseScryptPassword("outra-senha", encoded)).toBe(false);
  });

  it("rejects malformed hashes without throwing", () => {
    expect(verifyFirebaseScryptPassword("x", "firebase-scrypt$abc")).toBe(false);
    expect(verifyFirebaseScryptPassword("x", "bcrypt$hash")).toBe(false);
  });
});
