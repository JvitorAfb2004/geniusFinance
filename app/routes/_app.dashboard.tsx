import type { LoaderFunctionArgs } from "react-router";
import { useLoaderData } from "react-router";
import { useAppContext } from "./_app";
import { DashboardCards } from "~/components/DashboardCards";
import { DashboardAlerts } from "~/components/DashboardAlerts";
import { DashboardCharts } from "~/components/DashboardCharts";
import { TransactionTable } from "~/components/TransactionTable";
import { requireUserId } from "~/services/auth-direct.server";
import { getDashboardSummary, getUserAndAccounts } from "~/services/finance-db.server";
import { getSession } from "~/services/session.server";
import type { ActiveScope } from "~/types";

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
      summary: { income: 0, expenses: 0, balance: 0, recentTransactions: [] },
      recentTransactions: [],
    };
  }

  const summary = await getDashboardSummary(activeAccountId);

  return {
    summary,
    recentTransactions: summary.recentTransactions,
  };
}

export default function Dashboard() {
  const { dashboardValuesVisible } = useAppContext();
  const loaderData = useLoaderData<typeof loader>();

  return (
    <div className="flex flex-col gap-6 w-full">
      <DashboardCards valuesVisible={dashboardValuesVisible} />
      <DashboardAlerts valuesVisible={dashboardValuesVisible} />
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 flex flex-col min-w-0 bg-white">
          <div className="flex items-center justify-between mb-2 px-1">
            <h2 className="text-[1.1rem] font-bold text-[#1a1d21] tracking-tight">Transações recentes</h2>
          </div>
          <TransactionTable hideHeaderTitle />
        </div>
        <div className="flex flex-col min-w-0 bg-[#f7f8f7] rounded-2xl p-6 h-fit">
          <DashboardCharts />
        </div>
      </div>
    </div>
  );
}
