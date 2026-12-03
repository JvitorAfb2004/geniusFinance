import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { requireAuth } from "~/lib/api-helpers.server";
import {
  acceptInviteForUser,
  archiveAccountForUser,
  closeMonth,
  createAccountForUser,
  createGeneratedDocument,
  createInviteForAccount,
  createResource,
  createTask,
  createTransactions,
  deleteGeneratedDocument,
  deleteResource,
  deleteTask,
  deleteTransactions,
  FINANCE_RESOURCE_TABLES,
  getKanbanSettings,
  getUserEmail,
  isFinanceResource,
  listAccountInvites,
  listAccountMembers,
  listPendingInvites,
  listResource,
  listTasks,
  listUserAccounts,
  migratePersonalBusinessData,
  moveTransaction,
  reopenMonth,
  resolveAccountId,
  revokeInviteForAccount,
  scopeFromInput,
  seedDefaultCategories,
  seedDefaultLeadOptions,
  updateAccountSettingsForUser,
  updateGeneratedDocument,
  updateKanbanSettings,
  updateResource,
  updateTask,
  updateTransactions,
  upsertBudget,
  upsertSalesTarget,
  type FinanceResource,
  type ScopeInput,
} from "~/services/finance-repo.server";
import { isValidValidationCode, newValidationCode, normalizeValidationCode } from "~/lib/documentValidation";
import { isPublicError } from "~/lib/errors";
import type { AccountSettings, ProjectKanbanColumn } from "~/types";

type Payload = Record<string, unknown>;

const text = (payload: Payload, key: string): string => String(payload[key] ?? "");
const num = (payload: Payload, key: string): number => Number(payload[key] ?? 0);

async function bootstrap(userId: string, scope: ScopeInput) {
  const accountId = await resolveAccountId(userId, scope);
  await Promise.all([seedDefaultCategories(accountId, userId), seedDefaultLeadOptions(accountId, userId)]);

  const [accounts, pendingInvites, kanban, email] = await Promise.all([
    listUserAccounts(userId),
    listPendingInvites(await getUserEmail(userId)),
    getKanbanSettings(accountId),
    getUserEmail(userId),
  ]);

  const resources = Object.keys(FINANCE_RESOURCE_TABLES) as FinanceResource[];
  const entries = await Promise.all(
    resources.map(async (resource) => [resource, await listResource(resource, accountId)] as const),
  );
  const data = Object.fromEntries(entries);

  // Member and invite emails are only needed by owners/admins.
  const role = accounts.find((account) => account.id === accountId)?.memberRole;
  const canManageMembers = role === "owner" || role === "admin";
  const [accountMembers, accountInvites] = scope.scopeType === "ACCOUNT" && canManageMembers
    ? await Promise.all([listAccountMembers(accountId), listAccountInvites(accountId)])
    : [[], []];

  return {
    user: { uid: userId, email, displayName: "" },
    accounts,
    accountMembers,
    accountInvites,
    pendingInvites,
    projectKanbanSettings: { columns: kanban.columns },
    ...data,
  };
}

export async function loader({ request }: LoaderFunctionArgs) {
  const { uid: userId } = await requireAuth(request);
  const url = new URL(request.url);
  const scope = scopeFromInput(url.searchParams.get("scopeType"), url.searchParams.get("accountId"));
  const accountId = await resolveAccountId(userId, scope);

  const resource = url.searchParams.get("resource");
  if (resource === "tasks") {
    const projectId = url.searchParams.get("projectId") ?? "";
    return Response.json({ ok: true, data: await listTasks(accountId, projectId) });
  }

  if (resource && isFinanceResource(resource)) {
    return Response.json({ ok: true, data: await listResource(resource, accountId) });
  }

  return Response.json({ ok: true, data: await bootstrap(userId, scope) });
}

async function handleAccountAction(userId: string, intent: string, payload: Payload): Promise<unknown> {
  if (intent === "create_account") {
    return createAccountForUser(userId, text(payload, "name"));
  }
  if (intent === "archive_account") {
    await archiveAccountForUser(userId, text(payload, "accountId"));
    return { ok: true };
  }
  if (intent === "migrate_to_account") {
    return migratePersonalBusinessData(userId, text(payload, "accountId"));
  }
  if (intent === "update_account_settings") {
    await updateAccountSettingsForUser(userId, text(payload, "accountId"), (payload.settings ?? {}) as Partial<AccountSettings>);
    return { ok: true };
  }
  if (intent === "invite_member") {
    const accountId = text(payload, "accountId");
    const email = text(payload, "email");
    const token = crypto.randomUUID();
    await createInviteForAccount(userId, accountId, email, text(payload, "role"), token, new Date(Date.now() + 7 * 86_400_000));
    return { ok: true };
  }
  if (intent === "accept_invite") {
    await acceptInviteForUser(userId, text(payload, "inviteId"), text(payload, "accountId"));
    return { ok: true };
  }
  if (intent === "cancel_invite") {
    await revokeInviteForAccount(userId, text(payload, "accountId"), text(payload, "inviteId"));
    return { ok: true };
  }
  throw new Response(JSON.stringify({ error: `intent de conta desconhecido: ${intent}` }), { status: 400 });
}

async function handleFinanceAction(
  userId: string,
  accountId: string,
  resource: string,
  intent: string,
  payload: Payload,
): Promise<unknown> {
  if (resource === "transactions") {
    if (intent === "create") {
      return createTransactions(accountId, userId, payload, payload.generateMultiple as "INSTALLMENTS" | "FIXED" | undefined, num(payload, "count") || 1);
    }
    if (intent === "update") {
      await updateTransactions(accountId, userId, text(payload, "id"), payload, Boolean(payload.applyToFuture));
      return { ok: true };
    }
    if (intent === "delete") {
      const future = payload.deleteFuture === "ALL" ? "ALL" : Boolean(payload.deleteFuture);
      await deleteTransactions(accountId, text(payload, "id"), future);
      return { ok: true };
    }
    if (intent === "move") {
      const target = scopeFromInput(payload.targetScopeType, payload.targetAccountId);
      const targetAccountId = await resolveAccountId(userId, target);
      await moveTransaction(accountId, targetAccountId, text(payload, "id"), userId, text(payload, "context") || "PERSONAL", text(payload, "date"));
      return { ok: true };
    }
  }

  if (resource === "tasks") {
    const projectId = text(payload, "projectId");
    if (intent === "create") return createTask(accountId, projectId, payload);
    if (intent === "update") return updateTask(accountId, projectId, text(payload, "id"), payload);
    if (intent === "delete") {
      await deleteTask(accountId, projectId, text(payload, "id"));
      return { ok: true };
    }
  }

  if (resource === "budgets" && intent === "upsert") {
    await upsertBudget(accountId, userId, text(payload, "categoryId"), num(payload, "plannedAmount"), num(payload, "year"), num(payload, "month"), text(payload, "context") || "PERSONAL");
    return { ok: true };
  }

  if (resource === "sales-targets" && intent === "upsert") {
    await upsertSalesTarget(accountId, userId, payload);
    return { ok: true };
  }

  if (resource === "monthly-closings") {
    if (intent === "close") {
      await closeMonth(accountId, userId, num(payload, "year"), num(payload, "month"), text(payload, "notes"), text(payload, "context") || "BUSINESS");
      return { ok: true };
    }
    if (intent === "reopen") {
      await reopenMonth(accountId, num(payload, "year"), num(payload, "month"), text(payload, "context") || "BUSINESS", userId);
      return { ok: true };
    }
  }

  if (resource === "categories" && intent === "seed") {
    await seedDefaultCategories(accountId, userId);
    return { ok: true };
  }

  if (resource === "lead-options" && intent === "seed") {
    await seedDefaultLeadOptions(accountId, userId);
    return { ok: true };
  }

  if (resource === "kanban-settings" && intent === "update") {
    await updateKanbanSettings(accountId, userId, (payload.columns ?? []) as ProjectKanbanColumn[]);
    return { ok: true };
  }

  if (resource === "documents") {
    if (intent === "create") {
      const rawCode = normalizeValidationCode(text(payload, "validationCode"));
      const code = isValidValidationCode(rawCode) ? rawCode : newValidationCode();
      return createGeneratedDocument(accountId, userId, payload, code);
    }
    if (intent === "update") {
      await updateGeneratedDocument(accountId, text(payload, "id"), payload);
      return { ok: true };
    }
    if (intent === "delete") {
      await deleteGeneratedDocument(accountId, text(payload, "id"));
      return { ok: true };
    }
  }

  if (!isFinanceResource(resource)) {
    throw new Response(JSON.stringify({ error: `recurso desconhecido: ${resource}` }), { status: 400 });
  }

  if (intent === "create") return createResource(resource, accountId, userId, payload);
  if (intent === "update") return updateResource(resource, accountId, text(payload, "id"), payload);
  if (intent === "delete") {
    await deleteResource(resource, accountId, text(payload, "id"));
    return { ok: true };
  }

  throw new Response(JSON.stringify({ error: `intent desconhecido: ${intent}` }), { status: 400 });
}

export async function action({ request }: ActionFunctionArgs) {
  const { uid: userId } = await requireAuth(request);

  let payload: Payload;
  try {
    payload = (await request.json()) as Payload;
  } catch {
    return Response.json(
      { ok: false, error: "Corpo da requisição inválido. Envie um JSON válido." },
      { status: 400 },
    );
  }

  const resource = text(payload, "resource");
  const intent = text(payload, "intent");
  if (!resource || !intent) {
    return Response.json(
      { ok: false, error: "Informe 'resource' e 'intent' na requisição." },
      { status: 400 },
    );
  }

  try {
    if (resource === "accounts") {
      return Response.json({ ok: true, data: await handleAccountAction(userId, intent, payload) });
    }

    const scope = scopeFromInput(payload.scopeType, payload.accountId);
    const accountId = await resolveAccountId(userId, scope);
    const data = await handleFinanceAction(userId, accountId, resource, intent, payload);
    return Response.json({ ok: true, data });
  } catch (error) {
    if (error instanceof Response) return error;
    if (isPublicError(error)) {
      return Response.json({ ok: false, error: error.message }, { status: error.status });
    }
    console.error("finance api error", { resource, intent, error });
    return Response.json(
      { ok: false, error: "Não foi possível concluir a operação. Tente novamente." },
      { status: 500 },
    );
  }
}
