import type { LoaderFunctionArgs } from "react-router";
import { requireAuth } from "~/lib/api-helpers.server";
import { formatSseMessage } from "~/lib/realtime";
import { resolveAccountId, scopeFromInput } from "~/services/finance-repo.server";
import { subscribeFinanceChanges } from "~/services/realtime.server";

const HEARTBEAT_MS = 20_000;

export async function loader({ request }: LoaderFunctionArgs) {
  if (request.method !== "GET") {
    return new Response("Método não permitido", { status: 405 });
  }

  const { uid } = await requireAuth(request);
  const url = new URL(request.url);
  const scope = scopeFromInput(url.searchParams.get("scopeType"), url.searchParams.get("accountId"));
  // Same authorization rule as /api/finance: members only see their own accounts.
  const accountId = await resolveAccountId(uid, scope);
  const encoder = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      let heartbeat: ReturnType<typeof setInterval> | undefined;
      let unsubscribe: (() => void) | undefined;

      const send = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(formatSseMessage(event, data)));
        } catch {
          close();
        }
      };

      const onAbort = () => close();
      const close = () => {
        if (closed) return;
        closed = true;
        if (heartbeat) clearInterval(heartbeat);
        unsubscribe?.();
        request.signal.removeEventListener("abort", onAbort);
        try {
          controller.close();
        } catch {}
      };

      send("ready", { accountId });
      heartbeat = setInterval(() => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(": keep-alive\n\n"));
        } catch {
          close();
        }
      }, HEARTBEAT_MS);
      unsubscribe = subscribeFinanceChanges((change) => {
        if (change.accountId !== accountId) return;
        send("change", change);
      });
      request.signal.addEventListener("abort", onAbort, { once: true });
      cleanup = close;
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
