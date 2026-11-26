# PostgreSQL & SSR Migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Migrate GeniusHub from Firebase to PostgreSQL using Drizzle ORM, replace Google Auth with direct credentials login and HTTP-only cookie sessions, and introduce SSR data loading.

**Architecture:** PostgreSQL running on the dedicated VPS is accessed via Drizzle ORM and `postgres.js`. Authentication uses `bcryptjs` and React Router v7's `createCookieSessionStorage`. Data flows through server loaders and actions with automatic revalidation, eliminating client-side Firestore listeners. A migration script imports existing Firestore documents into PostgreSQL with temporary default passwords.

**Tech Stack:** React Router v7, PostgreSQL, Drizzle ORM (`drizzle-orm`, `drizzle-kit`), `postgres`, `bcryptjs`, TypeScript.

## Global Constraints
- Database URL: PostgreSQL on VPS (`postgres://postgres:***@vps.jvitorafb.site:5433/finance?sslmode=disable`) configured via `.env`
- Zero Google Auth in login UI or backend
- Maintain branch isolation on `feat/postgres-migration`
- All secrets kept in `.env`
- Strict TypeScript typing with no `any`

---

### Task 1: Dependencies and Drizzle Setup

**Files:**
- Modify: `package.json`
- Create: `drizzle.config.ts`
- Create: `app/db/index.server.ts`
- Modify: `.env`

- [ ] **Step 1: Install Drizzle ORM, Postgres client, and bcryptjs**
Run:
```bash
npm install drizzle-orm postgres bcryptjs
npm install -D drizzle-kit @types/bcryptjs
```

- [ ] **Step 2: Add DATABASE_URL and SESSION_SECRET to `.env`**
Set `DATABASE_URL="postgres://postgres:ru9b8wfp9msbiq35vwox@vps.jvitorafb.site:5433/finance?sslmode=disable"` and `SESSION_SECRET` in `.env`.

- [ ] **Step 3: Create `drizzle.config.ts`**
```typescript
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./app/db/schema/index.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL || "",
  },
});
```

- [ ] **Step 4: Create `app/db/index.server.ts`**
```typescript
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "./schema";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is not defined in environment variables");
}

const client = postgres(connectionString, { max: 10 });
export const db = drizzle(client, { schema });
```

- [ ] **Step 5: Verify DB connection script and commit**
```bash
git add package.json package-lock.json drizzle.config.ts app/db/index.server.ts
git commit -m "feat(db): setup drizzle orm and postgres client"
```

---

### Task 2: Schema Definition for Users, Accounts, and Auth

**Files:**
- Create: `app/db/schema/users.ts`
- Create: `app/db/schema/accounts.ts`
- Create: `app/db/schema/index.ts`

- [ ] **Step 1: Create `app/db/schema/users.ts`**
Define `users` table:
```typescript
import { pgTable, uuid, varchar, boolean, timestamp } from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  name: varchar("name", { length: 255 }).notNull(),
  passwordHash: varchar("password_hash", { length: 255 }).notNull(),
  role: varchar("role", { length: 50 }).default("user").notNull(),
  mustChangePassword: boolean("must_change_password").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type UserSelect = typeof users.$inferSelect;
export type UserInsert = typeof users.$inferInsert;
```

- [ ] **Step 2: Create `app/db/schema/accounts.ts`**
Define `accounts`, `accountMembers`, and `accountInvites` tables with foreign keys and indexes.

- [ ] **Step 3: Export from `app/db/schema/index.ts` and commit**
```bash
git add app/db/schema/users.ts app/db/schema/accounts.ts app/db/schema/index.ts
git commit -m "feat(db): define users and accounts schema"
```

---

### Task 3: Schema Definition for Finance & Operational Modules

**Files:**
- Create: `app/db/schema/categories.ts`
- Create: `app/db/schema/transactions.ts`
- Create: `app/db/schema/planning.ts` (budgets, spendingLimits, salesTargets, goals, monthlyClosings)
- Create: `app/db/schema/operations.ts` (leads, projects, tasks, suppliers, documents)
- Modify: `app/db/schema/index.ts`

- [ ] **Step 1: Create schema files for categories and transactions**
Define `categories` and `transactions` tables with relations and indexes.

- [ ] **Step 2: Create planning and operations tables**
Define `budgets`, `spendingLimits`, `salesTargets`, `goals`, `monthlyClosings`, `leads`, `projects`, `tasks`, etc.

- [ ] **Step 3: Run drizzle push / generate to verify migrations against PostgreSQL**
Run: `npx drizzle-kit push`
Expected: Schema pushed successfully to PostgreSQL database.

- [ ] **Step 4: Commit**
```bash
git add app/db/schema/ drizzle/
git commit -m "feat(db): define complete relational schema and push to postgres"
```

---

### Task 4: SSR Session Storage and Direct Authentication Service

**Files:**
- Create: `app/services/session.server.ts`
- Create: `app/services/auth-direct.server.ts`
- Test: `app/services/auth-direct.server.test.ts`

- [ ] **Step 1: Write test for password hashing and verification**
Write tests for `hashPassword` and `verifyPassword` using Vitest.

- [ ] **Step 2: Implement `app/services/session.server.ts`**
Configure `createCookieSessionStorage` with secure HTTP-only cookies, `getSession`, `commitSession`, `destroySession`.

- [ ] **Step 3: Implement `app/services/auth-direct.server.ts`**
Implement:
- `authenticateUser(email, password)`
- `requireUserId(request)`
- `getUser(request)`
- `createUserSession(userId, redirectTo)`
- `logout(request)`

- [ ] **Step 4: Run tests and verify**
Run: `npm run test`
Expected: PASS

- [ ] **Step 5: Commit**
```bash
git add app/services/session.server.ts app/services/auth-direct.server.ts app/services/auth-direct.server.test.ts
git commit -m "feat(auth): implement direct credential auth and ssr session storage"
```

---

### Task 5: Refactor Login UI and Remove Google Auth

**Files:**
- Modify: `app/routes/login.tsx`
- Modify: `app/components/LoginEmailForm.tsx`

- [ ] **Step 1: Add SSR `action` and `loader` to `app/routes/login.tsx`**
- `loader`: If user already logged in via session cookie, redirect to `/dashboard`.
- `action`: Process email and password with `authenticateUser`, create session, and redirect.
- Remove all Google login buttons, modal triggers, and Google icons from `login.tsx`.

- [ ] **Step 2: Clean up `LoginEmailForm.tsx`**
Ensure it submits via standard React Router `<Form method="post">`.

- [ ] **Step 3: Verify and commit**
```bash
git add app/routes/login.tsx app/components/LoginEmailForm.tsx
git commit -m "feat(login): remove google auth and connect direct credentials ssr action"
```

---

### Task 6: Firebase to PostgreSQL Data Migration Script

**Files:**
- Create: `scripts/migrate-firebase-to-postgres.ts`

- [ ] **Step 1: Write the migration script**
- Connect to Firestore via existing `app/services/firebase-admin.server.ts` or REST.
- Query Firestore users and insert into Postgres `users` with hashed default temporary password (`Genius@2026`) and `must_change_password = true`.
- Query `accounts`, `transactions`, `categories`, `leads`, `projects`, etc. and insert with matching UUIDs into Postgres.

- [ ] **Step 2: Execute migration script**
Run: `npx tsx scripts/migrate-firebase-to-postgres.ts`
Expected: All documents migrated and logged.

- [ ] **Step 3: Commit**
```bash
git add scripts/migrate-firebase-to-postgres.ts
git commit -m "feat(migration): script to import firestore data into postgresql"
```

---

### Task 7: Wire SSR Loaders into Core App Layout and Routes

**Files:**
- Modify: `app/routes/_app.tsx`
- Modify: `app/routes/_app.dashboard.tsx`
- Modify: `app/routes/_app.transactions.tsx`

- [ ] **Step 1: Update `_app.tsx` loader**
Validate session via `requireUserId`, load active user and accounts from PostgreSQL, pass them via loader data / context.

- [ ] **Step 2: Add loaders and actions to `_app.dashboard.tsx` and `_app.transactions.tsx`**
Fetch transactions and categories directly from Postgres in loader; handle create/update/delete via actions.

- [ ] **Step 3: Commit**
```bash
git add app/routes/_app.tsx app/routes/_app.dashboard.tsx app/routes/_app.transactions.tsx
git commit -m "feat(ssr): wire postgres loaders and actions in app routes"
```

---

### Task 8: Verification, Testing, and Linting

**Files:**
- All modified and created files

- [ ] **Step 1: Run TypeScript check**
Run: `npm run lint`
Expected: 0 errors.

- [ ] **Step 2: Run Vitest suite**
Run: `npm run test`
Expected: All tests passing.

- [ ] **Step 3: Run Build**
Run: `npm run build`
Expected: Build succeeds cleanly.

- [ ] **Step 4: Final commit and summary**
```bash
git commit -m "chore: final verification for postgres and ssr migration"
```
