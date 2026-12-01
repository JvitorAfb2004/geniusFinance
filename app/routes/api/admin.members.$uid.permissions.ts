import type { ActionFunctionArgs } from "react-router";
import { and, eq } from "drizzle-orm";
import { requireAuth } from "~/lib/api-helpers.server";
import { db } from "~/db/index.server";
import { accountMembers } from "~/db/schema";

export async function action({ request, params }: ActionFunctionArgs) {
  const user = await requireAuth(request);
  const memberUid = params.uid;
  if (!memberUid) return Response.json({ error: "uid obrigatorio" }, { status: 400 });

  const body = await request.json();
  const { accountId, permissions } = body;
  if (!accountId || !permissions) {
    return Response.json({ error: "accountId e permissions obrigatorios" }, { status: 400 });
  }

  const [caller] = await db
    .select()
    .from(accountMembers)
    .where(and(eq(accountMembers.accountId, accountId), eq(accountMembers.userId, user.uid)))
    .limit(1);
  if (!caller || !["owner", "admin"].includes(caller.role)) {
    return Response.json({ error: "sem permissao" }, { status: 403 });
  }

  const updated = await db
    .update(accountMembers)
    .set({ permissions })
    .where(and(eq(accountMembers.accountId, accountId), eq(accountMembers.userId, memberUid)))
    .returning({ id: accountMembers.id });
  if (updated.length === 0) {
    return Response.json({ error: "membro nao encontrado" }, { status: 404 });
  }

  return Response.json({ success: true });
}
