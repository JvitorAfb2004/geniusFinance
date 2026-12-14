import { createCipheriv, scryptSync, timingSafeEqual } from "node:crypto";

// Firebase Auth stores passwords as AES-256-CTR(signerKey, scrypt(password, salt + saltSeparator)).
// We keep the original Firebase hash (with the project hash params embedded) so imported users
// can log in with their existing passwords until the hash is upgraded to bcrypt on first login.
// Format: firebase-scrypt$<memCost>$<rounds>$<signerKeyB64>$<saltSeparatorB64>$<saltB64>$<hashB64>
const FIREBASE_SCRYPT_PREFIX = "firebase-scrypt$";

export type FirebaseScryptConfig = {
  memCost: number;
  rounds: number;
  signerKeyB64: string;
  saltSeparatorB64: string;
};

export function isFirebaseScryptHash(hash: string): boolean {
  return hash.startsWith(FIREBASE_SCRYPT_PREFIX);
}

export function encodeFirebaseScryptHash(
  config: FirebaseScryptConfig,
  saltB64: string,
  hashB64: string,
): string {
  return [
    "firebase-scrypt",
    String(config.memCost),
    String(config.rounds),
    config.signerKeyB64,
    config.saltSeparatorB64,
    saltB64,
    hashB64,
  ].join("$");
}

export function computeFirebaseScryptHash(
  password: string,
  saltB64: string,
  config: FirebaseScryptConfig,
): string {
  const salt = Buffer.concat([
    Buffer.from(saltB64, "base64"),
    Buffer.from(config.saltSeparatorB64, "base64"),
  ]);
  const derivedKey = scryptSync(password, salt, 32, {
    N: 2 ** config.memCost,
    r: config.rounds,
    p: 1,
    maxmem: 256 * 1024 * 1024,
  });
  const cipher = createCipheriv("aes-256-ctr", derivedKey, Buffer.alloc(16, 0));
  const signerKey = Buffer.from(config.signerKeyB64, "base64");
  return Buffer.concat([cipher.update(signerKey), cipher.final()]).toString("base64");
}

export function verifyFirebaseScryptPassword(password: string, encoded: string): boolean {
  if (!isFirebaseScryptHash(encoded)) return false;
  const parts = encoded.split("$");
  if (parts.length !== 7) return false;

  const [, memCostRaw, roundsRaw, signerKeyB64, saltSeparatorB64, saltB64, hashB64] = parts;
  const memCost = Number(memCostRaw);
  const rounds = Number(roundsRaw);
  if (!Number.isInteger(memCost) || memCost < 1 || memCost > 20) return false;
  if (!Number.isInteger(rounds) || rounds < 1 || rounds > 16) return false;

  try {
    const computed = computeFirebaseScryptHash(password, saltB64, {
      memCost,
      rounds,
      signerKeyB64,
      saltSeparatorB64,
    });
    const computedBuf = Buffer.from(computed, "base64");
    const expectedBuf = Buffer.from(hashB64, "base64");
    return computedBuf.length === expectedBuf.length && timingSafeEqual(computedBuf, expectedBuf);
  } catch {
    return false;
  }
}
