import type { Config } from "@react-router/dev/config";

export default {
  future: {
    // Required so the Cloudflare Vite plugin can inject its environments
    v8_viteEnvironmentApi: true,
  },
} satisfies Config;
