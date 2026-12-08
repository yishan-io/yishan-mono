import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.toml" },
      miniflare: { bindings: { JWT_ACCESS_SECRET: "test-secret" } },
    }),
  ],
  test: {
    include: ["src/**/*.test.ts"],
  },
});
