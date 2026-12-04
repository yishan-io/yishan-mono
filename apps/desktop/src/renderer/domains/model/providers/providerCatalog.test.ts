import { PI_PROVIDER_VISUAL_BY_ID } from "@renderer/ui/agent/piProviderVisuals";
import { describe, expect, it } from "vitest";
import { PROVIDER_CATALOG, getProvider, getProviderName } from "./providerCatalog";

/**
 * Pinned provider-id snapshot generated from pi 0.83.0
 * (env-api-keys.js envMap + models.generated.js + docs provider table).
 * The Go daemon allowlist (apiKeyCapableProviders in
 * apps/cli/internal/agent/pi/home/store.go) must equal the api_key subset
 * of this list. Bump both when pi updates.
 */
const PINNED_PROVIDER_IDS = [
  "amazon-bedrock",
  "ant-ling",
  "anthropic",
  "azure-openai-responses",
  "cerebras",
  "cloudflare-ai-gateway",
  "cloudflare-workers-ai",
  "deepseek",
  "fireworks",
  "github-copilot",
  "google",
  "google-vertex",
  "groq",
  "huggingface",
  "kimi-coding",
  "minimax",
  "minimax-cn",
  "mistral",
  "moonshotai",
  "moonshotai-cn",
  "nvidia",
  "openai",
  "openai-codex",
  "opencode",
  "opencode-go",
  "openrouter",
  "qwen-token-plan",
  "qwen-token-plan-cn",
  "radius",
  "together",
  "vercel-ai-gateway",
  "xai",
  "xiaomi",
  "xiaomi-token-plan-ams",
  "xiaomi-token-plan-cn",
  "xiaomi-token-plan-sgp",
  "zai",
  "zai-coding-cn",
];

describe("PROVIDER_CATALOG", () => {
  it("matches the pinned pi 0.83.0 provider id snapshot", () => {
    // Compare as sorted sets: the snapshot guards against provider drift, not
    // catalog ordering.
    const catalogIds = PROVIDER_CATALOG.map((entry) => entry.id).sort();
    const pinnedIds = [...PINNED_PROVIDER_IDS].sort();
    expect(catalogIds).toEqual(pinnedIds);
  });

  it("sorts the catalog alphabetically by display name", () => {
    const names = PROVIDER_CATALOG.map((entry) => entry.name.toLowerCase());
    const sorted = [...names].sort();
    expect(names).toEqual(sorted);
    const openaiIndex = PROVIDER_CATALOG.findIndex((entry) => entry.id === "openai");
    const codexIndex = PROVIDER_CATALOG.findIndex((entry) => entry.id === "openai-codex");
    expect(codexIndex - openaiIndex).toBe(1);
  });

  it("has unique, well-formed ids and non-empty names", () => {
    const ids = new Set<string>();
    for (const entry of PROVIDER_CATALOG) {
      expect(entry.name.length).toBeGreaterThan(0);
      expect(entry.id).toMatch(/^[a-z0-9-]+$/);
      expect(ids.has(entry.id)).toBe(false);
      ids.add(entry.id);
    }
  });

  it("marks exactly one subscription-only provider as oauth and five as both", () => {
    const oauthOnly = PROVIDER_CATALOG.filter((entry) => entry.authMode === "oauth").map((entry) => entry.id);
    expect(oauthOnly).toEqual(["openai-codex"]);

    const both = PROVIDER_CATALOG.filter((entry) => entry.authMode === "both").map((entry) => entry.id);
    expect(both).toEqual(["anthropic", "github-copilot", "openrouter", "radius", "xai"]);

    const apiKey = PROVIDER_CATALOG.filter((entry) => entry.authMode === "api_key");
    expect(apiKey).toHaveLength(PINNED_PROVIDER_IDS.length - oauthOnly.length - both.length);
  });

  it("resolves known ids and falls back for unknown ids", () => {
    expect(getProvider("deepseek")?.name).toBe("DeepSeek");
    expect(getProvider("not-a-provider")).toBeUndefined();
    expect(getProviderName("not-a-provider")).toBe("not-a-provider");
  });

  it("marks paid subscriptions, not every account sign-in", () => {
    const subscriptions = PROVIDER_CATALOG.filter((entry) => entry.hasSubscription).map((entry) => entry.id);
    expect(subscriptions.sort()).toEqual(["anthropic", "github-copilot", "openai-codex", "xai"]);
  });

  it("has an icon for every provider", () => {
    for (const { id } of PROVIDER_CATALOG) {
      expect(PI_PROVIDER_VISUAL_BY_ID[id], `missing visual for ${id}`).toBeDefined();
    }
  });
});
