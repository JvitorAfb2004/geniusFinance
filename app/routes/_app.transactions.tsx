import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { useLoaderData } from "react-router";
import { TransactionTable } from "~/components/TransactionTable";
import { requireUserId } from "~/services/auth-direct.server";
import {
  createTransactionDb,
  deleteTransactionDb,
  getCategories,
  getTransactions,
  getUserAndAccounts,
  updateTransactionDb,
} from "~/services/finance-db.server";
import { getSession } from "~/services/session.server";
import type { ActiveScope, ContextType, TransactionStatus, TransactionType } from "~/types";

export async function loader({ request }: LoaderFunctionArgs) {
  const userId = await requireUserId(request);
  const { accounts } = await getUserAndAccounts(userId);

  const cookieHeader = request.headers.get("Cookie");
  const session = await getSession(cookieHeader);
  const sessionScope = session.get("activeScope") as ActiveScope | undefined;

  let activeAccountId: string | undefined;

  if (sessionScope && sessionScope.type === "ACCOUNT") {
    const acc = accounts.find((a) => a.account.id === sessionScope.accountId);
    if (acc) {
      activeAccountId = acc.account.id;
    }
  }

  if (!activeAccountId) {
    const personal = accounts.find((a) => a.account.type === "PERSONAL");
    activeAccountId = personal ? personal.account.id : accounts[0]?.account.id;
  }

  if (!activeAccountId) {
    return {
      transactions: [],
      categories: [],
    };
  }

  const [transactionsList, categoriesList] = await Promise.all([
    getTransactions(activeAccountId),
    getCategories(activeAccountId),
  ]);

  return {
    transactions: transactionsList,
    categories: categoriesList,
  };
}

export async function action({ request }: ActionFunctionArgs) {
  const userId = await requireUserId(request);
  const { accounts } = await getUserAndAccounts(userId);

  const cookieHeader = request.headers.get("Cookie");
  const session = await getSession(cookieHeader);
  const sessionScope = session.get("activeScope") as ActiveScope | undefined;

  let activeAccountId: string | undefined;

  if (sessionScope && sessionScope.type === "ACCOUNT") {
    const acc = accounts.find((a) => a.account.id === sessionScope.accountId);
    if (acc) {
      activeAccountId = acc.account.id;
    }
  }

  if (!activeAccountId) {
    const personal = accounts.find((a) => a.account.type === "PERSONAL");
    activeAccountId = personal ? personal.account.id : accounts[0]?.account.id;
  }

  if (!activeAccountId) {
    return Response.json({ error: "Nenhuma conta ativa encontrada" }, { status: 400 });
  }

  const formData = await request.formData();
  const intent = String(formData.get("intent") || "");

  if (intent === "create") {
    const title = String(formData.get("title") || "").trim();
    const amount = String(formData.get("amount") || "0");
    const date = String(formData.get("date") || "");
    const type = String(formData.get("type") || "EXPENSE") as TransactionType;
    const status = String(formData.get("status") || "PAID") as TransactionStatus;
    const categoryId = formData.get("categoryId") ? String(formData.get("categoryId")) : null;
    const context = (String(formData.get("context") || "PERSONAL")) as ContextType;

    if (!title || !date) {
      return Response.json({ error: "Título e data são obrigatórios" }, { status: 400 });
    }

    const created = await createTransactionDb({
      accountId: activeAccountId,
      userId,
      title,
      amount,
      date,
      type,
      status,
      categoryId,
      context,
    });

    return Response.json({ ok: true, transaction: created });
  }

  if (intent === "update") {
    const id = String(formData.get("id") || "");
    if (!id) {
      return Response.json({ error: "ID é obrigatório" }, { status: 400 });
    }

    const updates: Record<string, unknown> = {};
    if (formData.has("title")) updates.title = String(formData.get("title")).trim();
    if (formData.has("amount")) updates.amount = String(formData.get("amount"));
    if (formData.has("date")) updates.date = String(formData.get("date"));
    if (formData.has("type")) updates.type = String(formData.get("type"));
    if (formData.has("status")) updates.status = String(formData.get("status"));
    if (formData.has("categoryId")) updates.categoryId = formData.get("categoryId") ? String(formData.get("categoryId")) : null;

    const updated = await updateTransactionDb(id, activeAccountId, updates);
    return Response.json({ ok: true, transaction: updated });
  }

  if (intent === "delete") {
    const id = String(formData.get("id") || "");
    if (!id) {
      return Response.json({ error: "ID é obrigatório" }, { status: 400 });
    }

    const success = await deleteTransactionDb(id, activeAccountId);
    return Response.json({ ok: success });
  }

  return Response.json({ error: "Ação não suportada" }, { status: 400 });
}

export default function Transactions() {
  const loaderData = useLoaderData<typeof loader>();
  return <TransactionTable hideHeaderTitle />;
}
