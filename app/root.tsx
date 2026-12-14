import { useEffect } from "react";
import type { LinksFunction, LoaderFunctionArgs, MetaFunction } from "react-router";
import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useLoaderData,
  useRouteError,
} from "react-router";
import { FinanceProvider } from "./hooks/useFinance";
import { registerServiceWorker } from "./lib/registerServiceWorker";
import { getUserId } from "./services/auth-direct.server";
import { getUserAndAccounts } from "./services/finance-db.server";
import { getSession } from "./services/session.server";
import type { ActiveScope } from "./types";
import styles from "./styles/index.css?url";

export const meta: MetaFunction = () => [
  { charset: "utf-8" },
  { name: "viewport", content: "width=device-width, initial-scale=1.0, viewport-fit=cover" },
  { name: "theme-color", content: "#ffffff" },
  { name: "mobile-web-app-capable", content: "yes" },
  { name: "apple-mobile-web-app-capable", content: "yes" },
  { name: "apple-mobile-web-app-status-bar-style", content: "default" },
  { name: "description", content: "Hub completo para gestão financeira, comercial e de projetos." },
  { title: "CESST Finance" },
];

export const links: LinksFunction = () => [
  { rel: "icon", type: "image/x-icon", href: "/favicon.ico" },
  { rel: "icon", type: "image/svg+xml", href: "/icon.svg" },
  { rel: "apple-touch-icon", href: "/logo.png" },
  { rel: "manifest", href: "/manifest.webmanifest" },
  { rel: "stylesheet", href: styles },
];

export async function loader({ request }: LoaderFunctionArgs) {
  const userId = await getUserId(request);
  if (!userId) {
    return { user: null, accounts: [], initialScope: null };
  }

  const { user, accounts } = await getUserAndAccounts(userId);
  const session = await getSession(request.headers.get("Cookie"));
  const sessionScope = session.get("activeScope") as ActiveScope | undefined;
  const initialScope =
    sessionScope?.type === "ACCOUNT" && accounts.some((a) => a.account.id === sessionScope.accountId)
      ? sessionScope
      : null;
  return { user, accounts, initialScope };
}

export default function Root() {
  const loaderData = useLoaderData<typeof loader>();

  return (
    <html lang="pt-br">
      <head>
        <Meta />
        <Links />
      </head>
      <body>
        <FinanceProvider
          initialUser={loaderData?.user}
          initialAccounts={loaderData?.accounts}
          initialScope={loaderData?.initialScope}
        >
          <Outlet />
          <ServiceWorkerSetup />
        </FinanceProvider>
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export function ErrorBoundary() {
  const error = useRouteError();
  const status = isRouteErrorResponse(error) ? error.status : 500;
  const isNotFound = status === 404;

  useEffect(() => {
    // Keep the technical detail in the console; the user gets an actionable page.
    console.error("Route error", { status, error });
  }, [status, error]);

  return (
    <html lang="pt-br">
      <head>
        <Meta />
        <Links />
      </head>
      <body>
        <main className="flex min-h-dvh items-center justify-center bg-white px-6 py-12 text-text-primary">
          <div className="w-full max-w-md text-center">
            <p className="text-sm font-semibold uppercase tracking-widest text-text-muted">
              Erro {status}
            </p>
            <h1 className="mt-3 text-2xl font-bold tracking-tight">
              {isNotFound ? "Página não encontrada" : "Não foi possível carregar esta página"}
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-text-secondary">
              {isNotFound
                ? "O endereço que você tentou abrir não existe ou foi movido."
                : "Pode ser uma instabilidade temporária. Tente novamente; se continuar, avise o suporte."}
            </p>
            <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
              >
                Tentar novamente
              </button>
              <a
                href="/dashboard"
                className="rounded-xl border border-border px-4 py-2.5 text-sm font-semibold text-text-primary transition-colors hover:bg-[#f1f2f0]"
              >
                Ir para o dashboard
              </a>
            </div>
          </div>
        </main>
        <Scripts />
      </body>
    </html>
  );
}

function ServiceWorkerSetup() {
  useEffect(() => {
    registerServiceWorker(navigator.serviceWorker, () => window.location.reload());
  }, []);

  return null;
}
