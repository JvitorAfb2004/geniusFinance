/**
 * Verifies Firebase ID tokens through the Identity Toolkit REST API.
 *
 * The admin SDK is not used because it pulls gRPC/protobufjs, which cannot run
 * on Cloudflare Workers. `accounts:lookup` validates the token signature,
 * expiration and revocation server-side and returns the user record.
 */

interface LookupUser {
  localId: string;
  email?: string;
  displayName?: string;
  customAttributes?: string;
}

export async function verifyFirebaseIdToken(idToken: string) {
  if (!idToken) throw new Error("token ausente");

  const apiKey = String(process.env.FIREBASE_WEB_API_KEY || "").trim();
  if (!apiKey) throw new Error("FIREBASE_WEB_API_KEY nao configurada");

  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken }),
    },
  );
  const payload = (await response.json()) as { users?: LookupUser[]; error?: unknown };
  if (!response.ok || payload.error || !payload.users?.length) throw new Error("token invalido");

  const user = payload.users[0];
  return {
    uid: user.localId,
    email: user.email || "",
    displayName: user.displayName || "",
    role: readCustomRole(user.customAttributes),
  };
}

function readCustomRole(customAttributes?: string): string | null {
  if (!customAttributes) return null;
  try {
    const parsed = JSON.parse(customAttributes) as { role?: unknown };
    return typeof parsed.role === "string" ? parsed.role : null;
  } catch {
    return null;
  }
}
