import { getUser } from "~/services/auth-direct.server";

export interface AuthUser {
  uid: string;
  email: string;
  displayName: string;
  role: string | null;
}

export function isSuperadmin(user: { role: string | null; email: string }) {
  if (!user) return false;
  if (user.role === "superadmin") return true;
  const configuredSuperadminEmail = (process.env.SUPERADMIN_EMAIL || "").trim().toLowerCase();
  const userEmail = (user.email || "").trim().toLowerCase();
  return Boolean(configuredSuperadminEmail && userEmail && configuredSuperadminEmail === userEmail);
}

/** Authenticates API calls through the HttpOnly session cookie (no Firebase tokens). */
export async function requireAuth(request: Request): Promise<AuthUser> {
  const user = await getUser(request);
  if (!user) {
    throw new Response(JSON.stringify({ error: "nao autenticado" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }
  return { uid: user.id, email: user.email, displayName: user.name, role: user.role };
}
