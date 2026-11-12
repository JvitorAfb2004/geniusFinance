import type { EntryContext } from "react-router";
import { ServerRouter } from "react-router";
import { isbot } from "isbot";
import { renderToReadableStream } from "react-dom/server";

const ABORT_DELAY = 5_000;

export default async function handleRequest(
  request: Request,
  responseStatusCode: number,
  responseHeaders: Headers,
  routerContext: EntryContext,
) {
  let statusCode = responseStatusCode;
  try {
    const stream = await renderToReadableStream(
      <ServerRouter context={routerContext} url={request.url} />,
      {
        onError(error: unknown) {
          statusCode = 500;
          console.error(error);
        },
        signal: AbortSignal.timeout(ABORT_DELAY),
      },
    );

    if (isbot(request.headers.get("user-agent") ?? "")) {
      await stream.allReady;
    }

    responseHeaders.set("Content-Type", "text/html");
    return new Response(stream, { headers: responseHeaders, status: statusCode });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(error);
    return new Response(
      `<!DOCTYPE html><html lang="pt-br"><head><meta charset="utf-8"><title>Erro no Servidor (SSR)</title></head>` +
        `<body style="font-family:system-ui,sans-serif;padding:2rem;background:#0f172a;color:#f1f5f9;">` +
        `<h1 style="color:#ef4444;font-size:1.5rem;">Erro na renderização (SSR)</h1>` +
        `<pre style="background:#1e293b;padding:1rem;border-radius:.5rem;overflow-x:auto;">${message}</pre></body></html>`,
      { status: 500, headers: { "Content-Type": "text/html; charset=utf-8" } },
    );
  }
}
