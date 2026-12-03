import type { ActionFunctionArgs } from "react-router";
import { requireAuth } from "~/lib/api-helpers.server";
import { listUserAccounts, resolveAccountId } from "~/services/finance-repo.server";
import { commitSession, getSession } from "~/services/session.server";
import type { ActiveScope } from "~/types";

export async function action({ request }: ActionFunctionArgs) {
  try {
    if (request.method !== "POST") return Response.json({ error: "método não permitido" }, { status: 405 });
    const user = await requireAuth(request);
    const body = await request.json() as { scope?: { type: string; userId?: string; accountId?: string; accountName?: string; role?: string } };
    if (!body.scope?.type) return Response.json({ error: "escopo obrigatório" }, { status: 400 });

    let scope: ActiveScope;
    if (body.scope.type === "PERSONAL") {
      scope = { type: "PERSONAL", userId: user.uid };
    } else if (body.scope.type === "ACCOUNT" && body.scope.accountId) {
      await resolveAccountId(user.uid, { scopeType: "ACCOUNT", accountId: body.scope.accountId });
      // Never trust role/name from the client: they are rendered in the UI and
      // gate owner-only screens.
      const account = (await listUserAccounts(user.uid)).find((item) => item.id === body.scope?.accountId);
      if (!account) return Response.json({ error: "sem acesso a esta conta" }, { status: 403 });
      scope = {
        type: "ACCOUNT",
        accountId: account.id,
        accountName: account.name,
        role: account.memberRole ?? "member",
      };
    } else {
      return Response.json({ error: "escopo inválido" }, { status: 400 });
    }

    const session = await getSession(request.headers.get("Cookie"));
    session.set("activeScope", scope);
    return Response.json(
      { success: true, scope },
      { headers: { "Set-Cookie": await commitSession(session) } },
    );
  } catch (error) {
    if (error instanceof Response) return error;
    const message = error instanceof Error ? error.message : "falha ao trocar escopo";
    return Response.json({ error: message }, { status: 500 });
  }
}
