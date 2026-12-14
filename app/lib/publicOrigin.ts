export function getPublicOrigin(request: Request): string {
  const headers = request.headers;
  const forwardedProto = headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const forwardedHost = headers.get("x-forwarded-host")?.split(",")[0]?.trim() || headers.get("host")?.trim();

  if (forwardedHost) {
    const proto = forwardedProto || new URL(request.url).protocol.replace(":", "");
    return `${proto}://${forwardedHost}`;
  }
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, "");
  return new URL(request.url).origin;
}
