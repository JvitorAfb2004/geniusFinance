import type { Config } from "@react-router/dev/config";

export default {
  future: {
    // Required so the Cloudflare Vite plugin can inject its environments
    v8_viteEnvironmentApi: true,
  },
  // Easypanel's reverse proxy forwards a different internal host, so the browser's
  // Origin header never matches request.url; allow the public host for action POSTs.
  allowedActionOrigins: [
    "clientes-cesstfinanceiro.fethji.easypanel.host",
    "hub.geniusweb.online",
    "financeiro.geniusweb.online",
  ],
} satisfies Config;
