import { describe, expect, it } from "vitest";
import { PROVIDER_CATALOG, getProvider, getProviderName } from "./providerCatalog";

describe("PROVIDER_CATALOG", () => {
  it("has unique ids", () => {
    const ids = PROVIDER_CATALOG.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("resolves known ids and falls back for unknown ids", () => {
    expect(getProvider("deepseek")?.name).toBe("DeepSeek");
    expect(getProvider("not-a-provider")).toBeUndefined();
    expect(getProviderName("not-a-provider")).toBe("not-a-provider");
  });
});
