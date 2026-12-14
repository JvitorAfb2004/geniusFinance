import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { redirect } from "react-router";
import { db } from "../db/index.server";
import { users, type UserSelect } from "../db/schema/users";
import { isFirebaseScryptHash, verifyFirebaseScryptPassword } from "../lib/firebaseScrypt.server";
import { commitSession, destroySession, getSession } from "./session.server";

export async function hashPassword(password: string): Promise<string> {
  const salt = await bcrypt.genSalt(10);
  return bcrypt.hash(password, salt);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  if (isFirebaseScryptHash(hash)) {
    return verifyFirebaseScryptPassword(password, hash);
  }
  return bcrypt.compare(password, hash);
}

export async function authenticateUser(email: string, password: string): Promise<UserSelect | null> {
  const normalizedEmail = email.trim().toLowerCase();

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  if (!user) {
    return null;
  }

  const isValid = await verifyPassword(password, user.passwordHash);
  if (!isValid) {
    return null;
  }

  if (isFirebaseScryptHash(user.passwordHash)) {
    // Seamless upgrade: Firebase-imported hashes become bcrypt after the first successful login.
    const upgradedHash = await hashPassword(password);
    await db
      .update(users)
      .set({ passwordHash: upgradedHash, updatedAt: new Date() })
      .where(eq(users.id, user.id));
    return { ...user, passwordHash: upgradedHash };
  }

  return user;
}

export async function createUserSession(userId: string, redirectTo: string): Promise<Response> {
  const session = await getSession();
  session.set("userId", userId);

  return redirect(redirectTo, {
    headers: {
      "Set-Cookie": await commitSession(session),
    },
  });
}

export async function getUserId(request: Request): Promise<string | null> {
  const cookieHeader = request.headers.get("Cookie");
  const session = await getSession(cookieHeader);
  const userId = session.get("userId");
  return userId || null;
}

export async function getUser(request: Request): Promise<UserSelect | null> {
  const userId = await getUserId(request);
  if (!userId) {
    return null;
  }

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  return user || null;
}

export async function requireUserId(request: Request, redirectTo = "/login"): Promise<string> {
  const userId = await getUserId(request);
  if (!userId) {
    throw redirect(redirectTo);
  }
  return userId;
}

export async function logout(request: Request, redirectTo = "/login"): Promise<Response> {
  const cookieHeader = request.headers.get("Cookie");
  const session = await getSession(cookieHeader);

  return redirect(redirectTo, {
    headers: {
      "Set-Cookie": await destroySession(session),
    },
  });
}
