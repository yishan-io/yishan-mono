import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.toml" },
      miniflare: {
        bindings: { JWT_ACCESS_SECRET: "test-secret", HOOK_KEY: "test-hook-key", EVENT_ACK_TIMEOUT_MS: "300" },
      },
    }),
  ],
  test: {
    include: ["src/**/*.test.ts"],
  },
});
