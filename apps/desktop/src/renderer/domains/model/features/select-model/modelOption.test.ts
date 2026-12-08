import { describe, expect, it } from "vitest";
import { splitModelId, toModelOption } from "./modelOption";

describe("splitModelId", () => {
  it("splits a provider-prefixed id into provider and model key", () => {
    expect(splitModelId("anthropic/claude-sonnet-4-5")).toEqual({
      provider: "anthropic",
      modelKey: "claude-sonnet-4-5",
    });
  });

  it("keeps slashed model keys intact for openrouter-style ids", () => {
    expect(splitModelId("openrouter/anthropic/claude-sonnet-4-5")).toEqual({
      provider: "openrouter",
      modelKey: "anthropic/claude-sonnet-4-5",
    });
  });

  it("returns an empty provider for a slash-less id", () => {
    expect(splitModelId("gpt-5.6-terra")).toEqual({ provider: "", modelKey: "gpt-5.6-terra" });
  });

  it("trims surrounding whitespace and lowercases the provider", () => {
    expect(splitModelId("  ANTHROPIC/claude-sonnet-4-5  ")).toEqual({
      provider: "anthropic",
      modelKey: "claude-sonnet-4-5",
    });
  });

  it("treats a leading slash as an empty provider", () => {
    expect(splitModelId("/claude-sonnet-4-5")).toEqual({ provider: "", modelKey: "claude-sonnet-4-5" });
  });

  it("keeps an empty model key for a trailing slash", () => {
    expect(splitModelId("anthropic/")).toEqual({ provider: "anthropic", modelKey: "" });
  });
});

describe("toModelOption", () => {
  it("takes the provider from the id and drops it from the name", () => {
    expect(toModelOption({ id: "anthropic/claude", name: "Anthropic/claude" })).toEqual({
      id: "anthropic/claude",
      name: "claude",
      providerId: "anthropic",
      providerName: "Anthropic",
    });
    expect(toModelOption({ id: "openrouter/anthropic/opus", name: "openrouter/anthropic/opus" })).toMatchObject({
      name: "anthropic/opus",
      providerName: "OpenRouter",
    });
  });

  it("prefers the model's own provider and keeps a readable name", () => {
    expect(toModelOption({ id: "anthropic/opus", name: "Claude Opus", provider: " OpenRouter " })).toMatchObject({
      name: "Claude Opus",
      providerId: "openrouter",
      providerName: "OpenRouter",
    });
  });

  it("groups a model without any provider under Other", () => {
    expect(toModelOption({ id: "gpt", name: "GPT" })).toMatchObject({ providerId: "other", providerName: "Other" });
  });

  it("names a custom endpoint's model after the endpoint and marks it custom", () => {
    expect(
      toModelOption({
        id: "acme-gw/team/gpt-x",
        name: "GPT X",
        provider: "acme-gw",
        providerName: "Acme GW",
        custom: true,
      }),
    ).toEqual({
      id: "acme-gw/team/gpt-x",
      name: "GPT X",
      providerId: "acme-gw",
      providerName: "Acme GW",
      isCustomProvider: true,
    });
  });
});
