import "dotenv/config";
import { execSync } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import postgres from "postgres";

// One-off migration: copies Firebase Auth email+password users (with their real password
// hashes) into the PostgreSQL users table. Password hashes stay in Firebase SCRYPT format,
// carrying the project hash params; auth-direct.server upgrades them to bcrypt on first login.
// Usage: node scripts/migrate-firebase-users.mjs

const projectId = process.env.FIREBASE_PROJECT_ID;
const databaseUrl = process.env.DATABASE_URL;
if (!projectId) throw new Error("FIREBASE_PROJECT_ID is required");
if (!databaseUrl) throw new Error("DATABASE_URL is required");

function readHashConfig() {
  if (process.env.FIREBASE_HASH_CONFIG) {
    return JSON.parse(process.env.FIREBASE_HASH_CONFIG);
  }
  const storePath = join(homedir(), ".config", "configstore", "firebase-tools.json");
  const store = JSON.parse(readFileSync(storePath, "utf8"));
  const token = store?.tokens?.access_token;
  if (!token) throw new Error("Firebase CLI access token not found; run `npx firebase-tools login` first");
  return fetch(`https://identitytoolkit.googleapis.com/admin/v2/projects/${projectId}/config`, {
    headers: { Authorization: `Bearer ${token}` },
  })
    .then((res) => {
      if (!res.ok) throw new Error(`Failed to read Identity Platform config: HTTP ${res.status}`);
      return res.json();
    })
    .then((json) => json.signIn?.hashConfig || json.signIn?.email?.hashConfig);
}

async function exportAuthUsers() {
  const out = join(tmpdir(), `firebase-users-${Date.now()}.json`);
  try {
    execSync(
      `npx --yes firebase-tools auth:export "${out}" --format=json --project ${projectId}`,
      { stdio: "pipe", shell: true },
    );
    return JSON.parse(readFileSync(out, "utf8")).users || [];
  } finally {
    try { rmSync(out); } catch {}
  }
}

function encodeHash(config, salt, hash) {
  return [
    "firebase-scrypt",
    String(config.memoryCost),
    String(config.rounds),
    config.signerKey,
    config.saltSeparator,
    salt,
    hash,
  ].join("$");
}

const hashConfig = await readHashConfig();
if (!hashConfig?.signerKey) throw new Error("Identity Platform hashConfig has no signerKey");
const users = await exportAuthUsers();
const sql = postgres(databaseUrl, { max: 1 });

let migrated = 0;
let created = 0;
const skipped = [];

try {
  for (const fbUser of users) {
    const email = String(fbUser.email || "").trim().toLowerCase();
    if (!email || !fbUser.passwordHash || fbUser.passwordHash === "REDACTED") {
      skipped.push({ email, reason: "sem senha (login social ou sem email)" });
      continue;
    }
    const passwordHash = encodeHash(hashConfig, fbUser.salt, fbUser.passwordHash);
    const [existing] = await sql`select id from users where email = ${email} limit 1`;

    if (existing) {
      await sql`update users set password_hash = ${passwordHash}, must_change_password = false, updated_at = now() where id = ${existing.id}`;
      migrated++;
      continue;
    }

    const name = String(fbUser.displayName || email.split("@")[0]).slice(0, 255);
    const createdAt = fbUser.createdAt ? new Date(Number(fbUser.createdAt)) : new Date();
    await sql.begin(async (tx) => {
      const [user] = await tx`
        insert into users (email, name, password_hash, role, must_change_password, created_at, updated_at)
        values (${email}, ${name}, ${passwordHash}, 'user', false, ${createdAt}, now())
        returning id`;
      const [account] = await tx`
        insert into accounts (name, type, owner_id) values ('Pessoal', 'PERSONAL', ${user.id}) returning id`;
      await tx`
        insert into account_members (account_id, user_id, role) values (${account.id}, ${user.id}, 'owner')`;
    });
    created++;
  }
  console.log(JSON.stringify({ migrated, created, skipped }, null, 1));
} finally {
  await sql.end();
}
