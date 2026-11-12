import { createRequestHandler } from "react-router";

type CloudflareEnv = Record<string, unknown>;

interface WorkerExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

declare module "react-router" {
  interface AppLoadContext {
    cloudflare: {
      env: CloudflareEnv;
      ctx: WorkerExecutionContext;
    };
  }
}

const requestHandler = createRequestHandler(
  () => import("virtual:react-router/server-build"),
  import.meta.env.MODE,
);

export default {
  fetch(request: Request, env: CloudflareEnv, ctx: WorkerExecutionContext) {
    return requestHandler(request, { cloudflare: { env, ctx } });
  },
};
