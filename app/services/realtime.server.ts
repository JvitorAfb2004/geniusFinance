import { EventEmitter } from "node:events";
import postgres from "postgres";
import { parseFinanceChange, type FinanceChange } from "~/lib/realtime";

type ChangeListener = (change: FinanceChange) => void;

interface RealtimeState {
  emitter: EventEmitter;
  client: ReturnType<typeof postgres> | null;
  retry: ReturnType<typeof setTimeout> | null;
}

const globalRealtime = globalThis as unknown as { __financeRealtimeState?: RealtimeState };

function getState(): RealtimeState {
  if (!globalRealtime.__financeRealtimeState) {
    globalRealtime.__financeRealtimeState = {
      emitter: new EventEmitter(),
      client: null,
      retry: null,
    };
  }
  return globalRealtime.__financeRealtimeState;
}

function ensureListener(state: RealtimeState) {
  if (state.client || state.retry || state.emitter.listenerCount("change") === 0) return;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) return;

  const client = postgres(connectionString, { max: 1, onnotice: false });
  state.client = client;
  void client.listen("finance_changes", (payload) => {
    const change = parseFinanceChange(payload);
    if (change) state.emitter.emit("change", change);
  }).catch((error) => {
    console.error(JSON.stringify({
      event: "realtime_listen_failed",
      error: error instanceof Error ? error.message : String(error),
    }));
    if (state.client === client) state.client = null;
    void client.end({ timeout: 0 }).catch(() => {});
    if (!state.retry && state.emitter.listenerCount("change") > 0) {
      state.retry = setTimeout(() => {
        state.retry = null;
        ensureListener(state);
      }, 3000);
    }
  });
}

/**
 * Subscribes an SSE connection to account-scoped database changes.
 * A single PostgreSQL LISTEN connection is shared by the whole process.
 */
export function subscribeFinanceChanges(listener: ChangeListener): () => void {
  const state = getState();
  state.emitter.on("change", listener);
  ensureListener(state);
  return () => state.emitter.off("change", listener);
}
